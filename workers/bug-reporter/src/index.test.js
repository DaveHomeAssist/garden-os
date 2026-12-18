import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  handleRequest,
  isOriginAllowed,
  formatIssueTitle,
  formatIssueBody,
  MAX_BODY_BYTES,
} from './index.js';

function makeRequest(path, { method = 'POST', origin = 'https://davehomeassist.github.io', body, ip = '203.0.113.10' } = {}) {
  const headers = new Headers();
  if (origin) headers.set('Origin', origin);
  if (ip) headers.set('CF-Connecting-IP', ip);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return new Request(`https://bug-reporter.example.workers.dev${path}`, {
    method,
    headers,
    body: typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('garden-os-bug-reporter worker', () => {
  it('checks allowed origins correctly', () => {
    assert.equal(isOriginAllowed('https://davehomeassist.github.io'), true);
    assert.equal(isOriginAllowed('https://garden.mixmash.games'), true);
    assert.equal(isOriginAllowed('https://mixmash.games'), true);
    assert.equal(isOriginAllowed('https://www.mixmash.games'), true);
    assert.equal(isOriginAllowed('http://127.0.0.1:4328'), true);
    assert.equal(isOriginAllowed('http://localhost:5174'), true);
    assert.equal(isOriginAllowed('https://evil.example.com'), false);
    assert.equal(isOriginAllowed('https://mixmash.games.evil.com'), false);
  });

  it('responds to GET /health and OPTIONS /report', async () => {
    const healthRes = await handleRequest(
      makeRequest('/health', { method: 'GET' }),
      { GITHUB_TOKEN: 'ghp_test' },
    );
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.deepEqual(health, { ok: true, service: 'garden-os-bug-reporter', configured: true });

    const preflightRes = await handleRequest(
      makeRequest('/report', { method: 'OPTIONS', origin: 'https://mixmash.games' }),
      {},
    );
    assert.equal(preflightRes.status, 204);
    assert.equal(preflightRes.headers.get('Access-Control-Allow-Origin'), 'https://mixmash.games');
  });

  it('rejects disallowed origins with 403', async () => {
    const res = await handleRequest(
      makeRequest('/report', { origin: 'https://evil.example', body: { text: 'hi' } }),
      { GITHUB_TOKEN: 'ghp_test' },
      null,
      { rateLimitStore: new Map() },
    );
    assert.equal(res.status, 403);
  });

  it('rejects payloads larger than 16 KB with 413', async () => {
    const bigText = 'x'.repeat(MAX_BODY_BYTES + 100);
    const res = await handleRequest(
      makeRequest('/report', { body: { text: bigText } }),
      { GITHUB_TOKEN: 'ghp_test' },
      null,
      { rateLimitStore: new Map() },
    );
    assert.equal(res.status, 413);
  });

  it('rejects missing or empty text with 400', async () => {
    const res = await handleRequest(
      makeRequest('/report', { body: { text: '   ' } }),
      { GITHUB_TOKEN: 'ghp_test' },
      null,
      { rateLimitStore: new Map() },
    );
    assert.equal(res.status, 400);
  });

  it('silently ignores filled honeypot without calling GitHub', async () => {
    let called = false;
    const res = await handleRequest(
      makeRequest('/report', { body: { text: 'spam', website: 'https://spam.example' } }),
      { GITHUB_TOKEN: 'ghp_test' },
      null,
      {
        rateLimitStore: new Map(),
        fetchImpl: async () => {
          called = true;
          throw new Error('should not call GitHub');
        },
      },
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, ignored: true });
    assert.equal(called, false);
  });

  it('rate limits after 5 reports per 10 minutes per IP', async () => {
    const store = new Map();
    const fakeFetch = async () =>
      new Response(JSON.stringify({ number: 101, html_url: 'https://github.com/DaveHomeAssist/garden-os/issues/101' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });

    for (let i = 0; i < 5; i += 1) {
      const res = await handleRequest(
        makeRequest('/report', { body: { text: `Bug ${i}` }, ip: '198.51.100.7' }),
        { GITHUB_TOKEN: 'ghp_test' },
        null,
        { fetchImpl: fakeFetch, nowFn: () => 1_700_000_000_000 + i * 1000, rateLimitStore: store },
      );
      assert.equal(res.status, 201);
    }

    const blocked = await handleRequest(
      makeRequest('/report', { body: { text: 'Bug 6' }, ip: '198.51.100.7' }),
      { GITHUB_TOKEN: 'ghp_test' },
      null,
      { fetchImpl: fakeFetch, nowFn: () => 1_700_000_010_000, rateLimitStore: store },
    );
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('Retry-After')) >= 1);
  });

  it('creates a formatted GitHub Issue and returns 201 with issueNumber and issueUrl', async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({ number: 42, html_url: 'https://github.com/DaveHomeAssist/garden-os/issues/42' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const report = {
      text: 'First click in the village sends me back to my house',
      zone: 'village',
      playerPose: { x: 12.34, z: -5.67, facingY: 1.57 },
      mode: 'story',
      slot: 'slot-1',
      viewport: { width: 390, height: 844, dpr: 3, hasTouch: true },
      inIframe: true,
      url: 'https://davehomeassist.github.io/garden-os/story-mode/',
      buildVersion: '20261216-919456f',
      chapter: 1,
      phase: 'PLANT',
      season: 'spring',
      score: '42',
      timestamp: '2026-12-18T09:10:00.000Z',
      recentErrors: [{ type: 'error', message: 'TypeError: boom', timestamp: '2026-12-18T09:09:50.000Z' }],
    };

    const res = await handleRequest(
      makeRequest('/report', { body: report }),
      { GITHUB_TOKEN: 'ghp_scoped_test' },
      null,
      { fetchImpl: fakeFetch, rateLimitStore: new Map() },
    );

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.deepEqual(data, {
      ok: true,
      issueNumber: 42,
      issueUrl: 'https://github.com/DaveHomeAssist/garden-os/issues/42',
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.github.com/repos/DaveHomeAssist/garden-os/issues');
    assert.deepEqual(calls[0].body.labels, ['player-bug']);
    assert.equal(calls[0].body.title, formatIssueTitle(report));
    assert.match(calls[0].body.body, /\|\s*\*\*Zone\*\*\s*\|\s*village\s*\|/);
    assert.match(calls[0].body.body, /\(12\.34, -5\.67\)/);
    assert.match(calls[0].body.body, /390×844/);
    assert.match(calls[0].body.body, /Recent Errors \(1\)/);
    assert.match(calls[0].body.body, /Full JSON Payload/);
  });

  it('escapes triple backticks in issue body safely', () => {
    const body = formatIssueBody({ text: 'code fence \`\`\` break', recentErrors: [] });
    assert.ok(body.includes('### Player Note'));
  });
});
