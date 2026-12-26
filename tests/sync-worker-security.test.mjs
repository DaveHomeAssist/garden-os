import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../gos-sync-worker.js';

const {
  constantTimeEqual,
  CREATE_RATE_LIMIT,
  logCollisionTelemetry,
  MAX_DATA_BYTES,
  TTL_SECONDS,
} = worker.__test;

class MemoryKv {
  constructor(seed = {}) {
    this.store = new Map(Object.entries(seed));
    this.puts = [];
    this.deletes = [];
  }

  async get(key) {
    return this.store.has(key) ? this.store.get(key) : null;
  }

  async put(key, value, options) {
    this.store.set(key, value);
    this.puts.push({ key, value, options });
  }

  async delete(key) {
    this.store.delete(key);
    this.deletes.push(key);
  }
}

function envWithKv(kv = new MemoryKv()) {
  return { GOS_SYNC: kv };
}

function jsonRequest(path, body, headers = {}) {
  return new Request('https://sync.example.test' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function requestBed(kv, code, method, body) {
  return worker.fetch(new Request('https://sync.example.test/beds/' + code, {
    method, body: JSON.stringify(body),
  }), envWithKv(kv));
}

test('ownership lasts through read refresh and update, without exposing the verifier', async () => {
  const kv = new MemoryKv();
  const data = { crop: 'peas' };
  const created = await worker.fetch(jsonRequest('/beds', { data }), envWithKv(kv));
  const { code, secret } = await created.json();
  const key = 'bed:' + code;
  const record = await kv.get(key);
  assert.ok(JSON.parse(record).ownerHash);
  assert.ok(!record.includes(secret));
  assert.equal(TTL_SECONDS, 90 * 86400);
  assert.equal((await requestBed(kv, code, 'PUT', { secret: 'wrong', data })).status, 403);
  assert.equal((await requestBed(kv, code, 'DELETE', { secret: 'wrong' })).status, 403);
  const read = await (await requestBed(kv, code, 'GET')).json();
  assert.deepEqual(Object.keys(read).sort(), ['data', 'ok', 'updatedAt']);
  assert.deepEqual(read.data, data);
  assert.equal((await requestBed(kv, code, 'PUT', { secret, data })).status, 200);
  const writes = kv.puts.filter(entry => entry.key === key);
  assert.equal(writes.length, 3);
  for (const write of writes) {
    assert.equal(write.options.expirationTtl, TTL_SECONDS);
    assert.equal(JSON.parse(write.value).ownerHash, JSON.parse(record).ownerHash);
  }
  assert.equal((await requestBed(kv, code, 'DELETE', { secret })).status, 200);
  assert.equal(await kv.get(key), null);
  await kv.put(key, record); // Simulate a delayed GET refresh.
  assert.equal((await requestBed(kv, code, 'GET')).status, 404);
});

test('legacy records cannot be extended or claimed without their original verifier', async () => {
  const kv = new MemoryKv({ 'bed:TEST': JSON.stringify({ data: {} }) });
  assert.equal((await requestBed(kv, 'TEST', 'GET')).status, 200);
  assert.equal(kv.puts.length, 0);
  for (const method of ['PUT', 'DELETE']) {
    const response = await requestBed(kv, 'TEST', method, { secret: 'old', data: {} });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'owner_unavailable');
  }
  await kv.put('secret:TEST', 'old');
  assert.equal((await requestBed(kv, 'TEST', 'DELETE', { secret: 'old' })).status, 200);
  assert.equal(await kv.get('bed:TEST'), null);
});

test('test_body_over_64kb_returns_413', async () => {
  const response = await worker.fetch(
    jsonRequest('/beds', { data: 'x'.repeat(MAX_DATA_BYTES + 1) }),
    envWithKv(),
  );
  const body = await response.json();

  assert.equal(response.status, 413);
  assert.equal(body.error, 'payload_too_large');
  assert.equal(body.limit, MAX_DATA_BYTES);
});

test('test_rate_limit_kicks_at_31st_request', async () => {
  const kv = new MemoryKv();
  let response = null;
  for (let i = 0; i < CREATE_RATE_LIMIT + 1; i++) {
    response = await worker.fetch(
      jsonRequest('/beds', { data: { index: i } }, { 'CF-Connecting-IP': '203.0.113.9' }),
      envWithKv(kv),
    );
  }

  const body = await response.json();
  assert.equal(response.status, 429);
  assert.equal(body.error, 'rate_limited');
  assert.equal(body.retry_after, 60);
});

test('test_secret_compare_is_constant_time', () => {
  const secret = '0123456789abcdef0123456789abcdef';

  assert.equal(constantTimeEqual(secret, secret), true);
  assert.equal(constantTimeEqual(secret, 'x123456789abcdef0123456789abcdef'), false);
  assert.equal(constantTimeEqual(secret, '0123456789abcdef0123456789abcdee'), false);
  assert.equal(constantTimeEqual(secret, 'short'), false);
});

test('test_collision_retry_logs_telemetry_without_leaking_secret', () => {
  const leakedSecret = '0123456789abcdef0123456789abcdef';
  const calls = [];
  const originalWarn = console.warn;
  try {
    console.warn = (...args) => calls.push(args);
    logCollisionTelemetry('success', leakedSecret, 2);
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(calls.length, 1);
  const serialized = JSON.stringify(calls);
  assert.match(serialized, /collision_retry success/);
  assert.match(serialized, /collisions/);
  assert.doesNotMatch(serialized, new RegExp(leakedSecret));
});
