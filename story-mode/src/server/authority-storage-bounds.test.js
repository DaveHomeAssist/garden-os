import { describe, expect, it } from 'vitest';

import { createActionEnvelope } from '../engine/authoritative-engine.js';
import { Actions } from '../game/store.js';
import {
  createAuthorityService,
  createMemoryLedgerStore,
  createMemorySessionStore,
  createUpstashLedgerStore,
} from './authority-service.js';

const NOW = Date.parse('2026-07-06T20:00:00.000Z');

function createRedisFake() {
  const lists = new Map();
  const fetchFn = async (url, init) => {
    const command = JSON.parse(init.body);
    const [operation, key, value] = command;
    if (operation === 'RPUSH') {
      lists.set(key, [...(lists.get(key) ?? []), value]);
      return Response.json({ result: lists.get(key).length });
    }
    if (operation === 'LTRIM') {
      const [, , start, stop] = command;
      const list = lists.get(key) ?? [];
      lists.set(key, list.slice(Number(start) < 0 ? Number(start) : Number(start), Number(stop) === -1 ? undefined : Number(stop) + 1));
      return Response.json({ result: 'OK' });
    }
    if (operation === 'EXPIRE') return Response.json({ result: 1 });
    return Response.json({ error: `Unsupported command ${operation}` }, { status: 400 });
  };
  return { fetchFn, lists };
}

describe('authority storage stays bounded', () => {
  it('keeps each session ledger list to a fixed length', async () => {
    const { fetchFn, lists } = createRedisFake();
    const ledgerStore = createUpstashLedgerStore({
      fetchFn,
      keyPrefix: 'test:authority',
      maxEntries: 50,
      sessionMaxEntries: 25,
      token: 'redis-token',
      url: 'https://redis.example.test',
    });
    for (let i = 0; i < 200; i += 1) {
      await ledgerStore.append({ recordType: 'action', sessionId: 'session-bounded', seq: i });
    }
    expect(lists.get('test:authority:ledger')).toHaveLength(50);
    const sessionList = lists.get('test:authority:ledger:session-bounded');
    expect(sessionList).toHaveLength(25);
    expect(JSON.parse(sessionList.at(-1)).seq).toBe(199);
  });

  it('caps the stored acknowledgement history for one session', async () => {
    const sessionStore = createMemorySessionStore();
    const service = createAuthorityService({
      ledgerStore: createMemoryLedgerStore(),
      now: () => NOW,
      secret: 'test-hmac-secret',
      sessionIdFactory: () => 'session-acks',
      sessionStore,
    });
    await service.createSession({});
    const total = 150;
    for (let i = 0; i < total; i += 1) {
      const result = await service.applyAction(createActionEnvelope({
        clientSeq: i + 1,
        clientSentAt: '2026-07-06T20:00:00.000Z',
        expectedTick: i,
        id: `action-${i}`,
        idempotencyKey: `idem-${i}`,
        payload: { cropId: i % 2 ? 'basil' : 'lettuce' },
        sessionId: 'session-acks',
        type: Actions.SET_SELECTED_CROP,
      }));
      expect(result.ok).toBe(true);
    }
    const stored = sessionStore.sessions.get('session-acks');
    const ackKeys = Object.keys(stored.ledger.acks);
    expect(ackKeys.length).toBeLessThanOrEqual(64);
    expect(ackKeys).toContain(`idem-${total - 1}`);

    const replay = await service.applyAction(createActionEnvelope({
      clientSeq: total,
      clientSentAt: '2026-07-06T20:00:00.000Z',
      expectedTick: total - 1,
      id: `action-${total - 1}`,
      idempotencyKey: `idem-${total - 1}`,
      payload: { cropId: 'basil' },
      sessionId: 'session-acks',
      type: Actions.SET_SELECTED_CROP,
    }));
    expect(replay.duplicate).toBe(true);
  });
});
