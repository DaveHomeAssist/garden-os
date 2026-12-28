import { describe, expect, it } from 'vitest';

import { createAuthorityFetchHandler } from './authority-http.js';
import { createAuthorityService } from './authority-service.js';

const MAX_BODY_BYTES = 64 * 1024;

function post(handle, path, body, headers = {}) {
  return handle(new Request(`https://authority.example.test${path}`, {
    body,
    headers: { 'Content-Type': 'application/json', ...headers },
    method: 'POST',
  }));
}

/** JSON body of exactly `bytes` UTF-8 bytes, padded with `fill` (ASCII or 3-byte). */
function paddedSession(sessionId, bytes, fill) {
  const encoder = new TextEncoder();
  const empty = JSON.stringify({ sessionId, pad: '' });
  const room = bytes - encoder.encode(empty).length;
  const fillBytes = encoder.encode(fill).length;
  const pad = fill.repeat(Math.floor(room / fillBytes)) + 'x'.repeat(room % fillBytes);
  return JSON.stringify({ sessionId, pad });
}

describe('authority HTTP body cap', () => {
  const handle = () => createAuthorityFetchHandler(createAuthorityService({ secret: 'http-cap-secret' }));

  it('accepts an ASCII body of exactly 64 KB', async () => {
    const body = paddedSession('session-cap-ascii', MAX_BODY_BYTES, 'x');
    expect(new TextEncoder().encode(body).length).toBe(MAX_BODY_BYTES);
    const response = await post(handle(), '/api/session', body);
    expect(response.status).toBe(200);
  });

  it('rejects an ASCII body one byte over 64 KB', async () => {
    const body = paddedSession('session-cap-ascii-over', MAX_BODY_BYTES + 1, 'x');
    const response = await post(handle(), '/api/session', body);
    expect(response.status).toBe(413);
  });

  it('counts UTF-8 bytes, so a multi-byte body under 64 K characters but over 64 KB is rejected', async () => {
    // 30,000 euro signs: ~30 K UTF-16 code units, ~90 KB of UTF-8.
    const body = JSON.stringify({ sessionId: 'session-cap-euro', pad: '€'.repeat(30000) });
    expect(body.length).toBeLessThan(MAX_BODY_BYTES);
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(MAX_BODY_BYTES);
    const response = await post(handle(), '/api/session', body);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ ok: false, error: 'Request body too large.' });
  });

  it('accepts a multi-byte body of exactly 64 KB', async () => {
    const body = paddedSession('session-cap-euro-ok', MAX_BODY_BYTES, '€');
    expect(new TextEncoder().encode(body).length).toBe(MAX_BODY_BYTES);
    expect(body).toContain('€');
    const response = await post(handle(), '/api/session', body);
    expect(response.status).toBe(200);
  });

  it('still rejects a declared Content-Length over the cap before reading', async () => {
    const response = await post(handle(), '/api/session', JSON.stringify({ sessionId: 'session-cap-declared' }), {
      'Content-Length': String(MAX_BODY_BYTES + 1),
    });
    expect(response.status).toBe(413);
  });
});
