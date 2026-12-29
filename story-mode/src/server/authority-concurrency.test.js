import { describe, expect, it } from 'vitest';

import { createActionEnvelope } from '../engine/authoritative-engine.js';
import { Actions } from '../game/store.js';
import {
  createAuthorityService,
  createMemoryLedgerStore,
  createMemorySessionStore,
  verifyAuthorityAckSignature,
} from './authority-service.js';
import { createVercelAuthorityFetchHandler } from './vercel-authority.js';

const NOW = Date.parse('2026-07-06T20:00:00.000Z');
const SECRET = 'test-hmac-secret';
const SESSION_ID = 'session-concurrent';

function action(index, cropId) {
  return createActionEnvelope({
    clientSeq: index,
    clientSentAt: '2026-07-06T20:00:00.000Z',
    expectedTick: 0,
    id: `action-${index}`,
    idempotencyKey: `idem-${index}`,
    payload: { cropId },
    sessionId: SESSION_ID,
    type: Actions.SET_SELECTED_CROP,
  });
}

function expectNoLostAcceptedUpdate(acks, stored) {
  const accepted = acks.filter((ack) => ack.accepted && verifyAuthorityAckSignature(ack, SECRET));
  expect(accepted.length).toBeGreaterThanOrEqual(1);
  // Every accepted, validly signed ack must be part of the state that was saved.
  expect(stored.tick).toBe(accepted.length);
  for (const ack of accepted) {
    expect(Object.keys(stored.ledger.acks)).toContain(`idem-${ack.actionId.split('-')[1]}`);
  }
  for (const ack of acks.filter((entry) => !entry.accepted)) {
    expect(ack.rejection?.code).toBe('SESSION_CHANGED');
  }
}

describe('authority actions sent at the same time', () => {
  it('never signs two accepted updates when only one is saved (memory store)', async () => {
    const sessionStore = createMemorySessionStore();
    const service = createAuthorityService({
      ledgerStore: createMemoryLedgerStore(),
      now: () => NOW,
      secret: SECRET,
      sessionIdFactory: () => SESSION_ID,
      sessionStore,
    });
    await service.createSession({});

    const results = await Promise.all([
      service.applyAction(action(1, 'basil')),
      service.applyAction(action(2, 'lettuce')),
    ]);

    expectNoLostAcceptedUpdate(results.map((result) => result.ack), sessionStore.sessions.get(SESSION_ID));
  });

  it('never signs two accepted updates when only one is saved (Redis store)', async () => {
    const records = new Map();
    const fetchFn = async (url, init) => {
      const command = JSON.parse(init.body);
      const [operation, key, value] = command;
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (operation === 'GET') return Response.json({ result: records.get(key) ?? null });
      if (operation === 'SET') {
        records.set(key, value);
        return Response.json({ result: 'OK' });
      }
      if (operation === 'EVAL') {
        // Mirrors the compare-and-set script: write only if the saved tick and
        // checksum still match what the action was applied to.
        const [, , , sessionKey, nextValue, expectedTick, expectedChecksum] = command;
        const current = records.get(sessionKey);
        if (current) {
          const parsed = JSON.parse(current);
          if (String(parsed.tick) !== expectedTick || parsed.checksum !== expectedChecksum) {
            return Response.json({ result: 0 });
          }
        }
        records.set(sessionKey, nextValue);
        return Response.json({ result: 1 });
      }
      if (operation === 'RPUSH') {
        records.set(key, [...(records.get(key) ?? []), value]);
        return Response.json({ result: records.get(key).length });
      }
      if (operation === 'INCR') {
        const next = (Number(records.get(key)) || 0) + 1;
        records.set(key, next);
        return Response.json({ result: next });
      }
      if (operation === 'LTRIM' || operation === 'EXPIRE') return Response.json({ result: operation === 'LTRIM' ? 'OK' : 1 });
      return Response.json({ error: `Unsupported command ${operation}` }, { status: 400 });
    };
    const handle = createVercelAuthorityFetchHandler({
      env: {
        GOS_AUTHORITY_HMAC_SECRET: SECRET,
        GOS_AUTHORITY_REDIS_PREFIX: 'test:concurrent',
        GOS_AUTHORITY_REDIS_REST_TOKEN: 'redis-token',
        GOS_AUTHORITY_REDIS_REST_URL: 'https://redis.example.test',
      },
      fetchFn,
      now: () => NOW,
    });
    const post = async (path, body) => {
      const response = await handle(new Request(`https://authority.example.test${path}`, {
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      }));
      return response.json();
    };

    await post('/api/session', { sessionId: SESSION_ID });
    const results = await Promise.all([
      post('/api/action', action(1, 'basil')),
      post('/api/action', action(2, 'lettuce')),
    ]);

    const stored = JSON.parse(records.get(`test:concurrent:session:${SESSION_ID}`));
    expectNoLostAcceptedUpdate(results.map((result) => result.ack), stored);
  });
});
