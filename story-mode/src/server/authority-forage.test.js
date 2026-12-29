import { afterEach, describe, expect, it, vi } from 'vitest';

import authorityWorker from '../../../gos-authority-worker.js';
import { createActionEnvelope } from '../engine/authoritative-engine.js';
import { ForagingSystem } from '../game/foraging.js';
import { Inventory } from '../game/inventory.js';
import { SkillSystem } from '../game/skills.js';
import { Actions, Store } from '../game/store.js';
import { createGameState } from '../game/state.js';
import { createAuthorityFetchHandler } from './authority-http.js';
import {
  createAuthorityService,
  createMemoryLedgerStore,
} from './authority-service.js';

// Server-checked foraging: the authority decides forage outcomes, and the
// public add-item path no longer grants items a client names.

const SECRET = 'forage-test-secret';
const DAY = Date.parse('2026-10-13T12:00:00.000Z');

function nodeHarness() {
  const service = createAuthorityService({
    ledgerStore: createMemoryLedgerStore(),
    now: () => Date.now(),
    secret: SECRET,
    sessionIdFactory: () => 'session-forage',
  });
  const handle = createAuthorityFetchHandler(service);
  return {
    async create() {
      await handle(new Request('https://authority.example.test/session', {
        body: JSON.stringify({ sessionId: 'session-forage' }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      }));
    },
    read: () => service.sessions.get('session-forage'),
    async send(type, payload, seq = 1) {
      const response = await handle(new Request('https://authority.example.test/action', {
        body: JSON.stringify(createActionEnvelope({
          clientSeq: seq,
          id: `forage-${seq}-${type}-${Math.random().toString(36).slice(2, 8)}`,
          idempotencyKey: `forage-idem-${seq}-${type}-${Math.random().toString(36).slice(2, 8)}`,
          payload,
          sessionId: 'session-forage',
          type,
        })),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      }));
      return (await response.json()).ack;
    },
    async travel(zoneId, seq) {
      // Skill and reputation gates are client-checked today; mark the zone
      // visited through the zone action where allowed, else place the session.
      const ack = await this.send(Actions.ZONE_CHANGED, { toZone: zoneId }, seq);
      if (!ack.accepted) {
        const state = service.sessions.get('session-forage');
        state.data.currentZone = zoneId;
        service.sessions.set('session-forage', state);
      }
    },
  };
}

class MemoryKv {
  constructor() { this.store = new Map(); }
  async get(key) { return this.store.has(key) ? this.store.get(key) : null; }
  async put(key, value) { this.store.set(key, value); }
}

function workerHarness() {
  const kv = new MemoryKv();
  const env = { GOS_AUTHORITY: kv, GOS_AUTHORITY_SECRET: 'worker-forage-secret-minimum-24-chars' };
  const post = (path, body) => authorityWorker.fetch(new Request(`https://worker.example.test${path}`, {
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  }), env);
  return {
    async create() { await post('/session', { sessionId: 'worker-forage-01' }); },
    read: () => JSON.parse(kv.store.get('session:worker-forage-01')),
    async send(type, payload, seq = 1) {
      const response = await post('/action', {
        clientSeq: seq,
        gameId: 'garden',
        id: `wf-${seq}-${type}-${Math.random().toString(36).slice(2, 8)}`,
        idempotencyKey: `wf-idem-${seq}-${type}-${Math.random().toString(36).slice(2, 8)}`,
        payload,
        playerId: 'local',
        sessionId: 'worker-forage-01',
        type,
      });
      return (await response.json()).ack;
    },
    async travel(zoneId) {
      const state = JSON.parse(kv.store.get('session:worker-forage-01'));
      state.data.currentZone = zoneId;
      kv.store.set('session:worker-forage-01', JSON.stringify(state));
    },
  };
}

function itemCounts(inventory) {
  const counts = {};
  for (const slot of inventory?.slots ?? []) {
    if (slot?.itemId) counts[slot.itemId] = (counts[slot.itemId] ?? 0) + Number(slot.count ?? 0);
  }
  return counts;
}

afterEach(() => {
  vi.useRealTimers();
});

for (const [name, make] of [['Node authority service', nodeHarness], ['fetch authority worker', workerHarness]]) {
  describe(`${name}: server-checked foraging`, () => {
    it('rejects an add-item request that names its own item and leaves inventory unchanged', async () => {
      const h = make();
      await h.create();
      const before = itemCounts(h.read().data.inventory);
      const ack = await h.send('ADD_ITEM', { itemId: 'legendary_trowel', count: 1 });
      expect(ack.accepted).toBe(false);
      expect(ack.rejection.code).toBe('ADD_ITEM_NOT_ALLOWED');
      expect(itemCounts(h.read().data.inventory)).toEqual(before);
      const forged = await h.send('ADD_ITEM', { itemId: 'rare_earth', count: 25 }, 2);
      expect(forged.accepted).toBe(false);
      expect(itemCounts(h.read().data.inventory)).toEqual(before);
    });

    it('grants a legit forage from the loot tables and starts the spot cooldown', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(DAY);
      const h = make();
      await h.create();
      await h.travel('meadow', 1);
      const before = itemCounts(h.read().data.inventory);

      const ack = await h.send('FORAGE', { spotId: 'meadow_herbs', zoneId: 'meadow', season: 'spring' }, 2);
      expect(ack.accepted).toBe(true);
      const data = h.read().data;
      const forage = data.lastForage;
      expect(forage.spotId).toBe('meadow_herbs');
      expect(forage.zoneId).toBe('meadow');
      expect(forage.items.length).toBeGreaterThan(0);
      const after = itemCounts(data.inventory);
      for (const item of forage.items) {
        if (!item.dropped) expect(after[item.itemId] ?? 0).toBe((before[item.itemId] ?? 0) + item.count);
      }
      expect(data.forageState.cooldowns.meadow_herbs).toBe(DAY + 5 * 60_000);
      expect(data.forageState.foragingXp).toBe(forage.xpGained);

      const again = await h.send('FORAGE', { spotId: 'meadow_herbs', zoneId: 'meadow', season: 'spring' }, 3);
      expect(again.accepted).toBe(false);
      expect(again.rejection.code).toBe('FORAGE_COOLDOWN');
      expect(itemCounts(h.read().data.inventory)).toEqual(after);

      vi.setSystemTime(DAY + 5 * 60_000 + 1);
      const later = await h.send('FORAGE', { spotId: 'meadow_herbs', zoneId: 'meadow', season: 'spring' }, 4);
      expect(later.accepted).toBe(true);
    });

    it('ignores client-described loot and uses its own roll', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(DAY);
      const honest = make();
      await honest.create();
      await honest.travel('meadow', 1);
      await honest.send('FORAGE', { spotId: 'meadow_rocks', zoneId: 'meadow', season: 'spring' }, 2);
      const honestForage = honest.read().data.lastForage;

      const claimed = make();
      await claimed.create();
      await claimed.travel('meadow', 1);
      const ack = await claimed.send('FORAGE', {
        cooldownUntil: 0,
        items: [{ itemId: 'legendary_trowel', count: 99 }],
        level: 10,
        spotId: 'meadow_rocks',
        xpGained: 5000,
        zoneId: 'meadow',
        season: 'spring',
      }, 2);
      expect(ack.accepted).toBe(true);
      const data = claimed.read().data;
      expect(data.lastForage.items).toEqual(honestForage.items);
      expect(data.lastForage.xpGained).toBe(honestForage.xpGained);
      expect(itemCounts(data.inventory).legendary_trowel ?? 0).toBe(0);
      expect(data.forageState.foragingXp).toBe(honestForage.xpGained);
    });

    it('rejects spots outside the current zone and unknown spots', async () => {
      const h = make();
      await h.create();
      const before = itemCounts(h.read().data.inventory);
      const wrongZone = await h.send('FORAGE', { spotId: 'meadow_herbs', zoneId: 'meadow' }, 1);
      expect(wrongZone.accepted).toBe(false);
      expect(['FORAGE_WRONG_ZONE', 'BAD_FORAGE_SPOT']).toContain(wrongZone.rejection.code);

      await h.travel('meadow', 2);
      const foreign = await h.send('FORAGE', { spotId: 'riverside_berries', zoneId: 'meadow' }, 3);
      expect(foreign.accepted).toBe(false);
      expect(foreign.rejection.code).toBe('BAD_FORAGE_SPOT');
      const claimedZone = await h.send('FORAGE', { spotId: 'riverside_berries', zoneId: 'riverside' }, 4);
      expect(claimedZone.accepted).toBe(false);
      expect(claimedZone.rejection.code).toBe('FORAGE_WRONG_ZONE');
      const badSeason = await h.send('FORAGE', { spotId: 'meadow_herbs', season: 'monsoon' }, 5);
      expect(badSeason.accepted).toBe(false);
      expect(badSeason.rejection.code).toBe('BAD_SEASON');
      expect(itemCounts(h.read().data.inventory)).toEqual(before);
    });
  });
}

describe('server forage roll matches the local game roll', () => {
  it('gives the same items as client foraging at the same level, season, and day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(DAY);
    for (const [zoneId, spotId, season] of [
      ['meadow', 'meadow_herbs', 'spring'],
      ['meadow', 'meadow_flowers', 'winter'],
      ['riverside', 'riverside_driftwood', 'fall'],
      ['forest_edge', 'forest_mushrooms', 'summer'],
      ['village', 'neighborhood_mailbox_mint', 'spring'],
    ]) {
      const state = createGameState();
      state.campaign.worldState = { ...(state.campaign.worldState ?? {}), currentZone: zoneId };
      state.season.season = season;
      const store = new Store(state);
      const local = new ForagingSystem(store, new Inventory(store), new SkillSystem(store));
      const localResult = local.forage(spotId);
      expect(localResult.success).toBe(true);

      const h = nodeHarness();
      await h.create();
      await h.travel(zoneId, 1);
      const ack = await h.send('FORAGE', { spotId, zoneId, season }, 2);
      expect(ack.accepted).toBe(true);
      const serverItems = h.read().data.lastForage.items.map(({ itemId, count }) => ({ itemId, count }));
      const localItems = localResult.items.map(({ itemId, count }) => ({ itemId, count }));
      expect(serverItems).toEqual(localItems);
    }
  });
});
