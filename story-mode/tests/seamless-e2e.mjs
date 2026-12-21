// Seamless walking browser test (Free Play, ?seamless=1; not part of `npm test`).
// Village east edge -> Meadow across the seam at x=41 with no fade, then back.
//   1. Locked: the rail gate stands across the corridor, the Meadow chunk is never built.
//   2. Unlock without a reload (Foraging 2 from two village forages): the gate opens and
//      the chunk streams in before the player reaches the seam; forage a Meadow spot
//      through the normal prompt.
//   3. Walk Village -> Meadow -> Village ROUNDS times: .gos-zone-fade never above 0,
//      one zone change per crossing, the chunk unloads past 40 m, and three.js
//      geometry/texture counts return to the baseline after each unload (leak check).
//   4. Reload while standing in the Meadow: the pose comes back, in the Meadow.
//   5. Frame-time trace across the crossing (headless software GL: spikes against the
//      median matter, absolute ms do not).
// Usage (from story-mode/): npx vite --port 4318 --strictPort
//   GOS_URL=http://localhost:4318/garden-os/story-mode/ node tests/seamless-e2e.mjs
// Env: GOS_OUT (screenshots, trace + results, default <tmpdir>/gos-seamless-e2e),
//      GOS_SEAMLESS_ROUNDS (default 3), GOS_SEAMLESS_SHOTS=0 to skip the phone screenshot pass.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scaledTimeout } from '../../tests/slow-gpu.mjs';
import { chromium } from 'playwright';
import { installDiagnostics, reportFailure, resetDiagnostics } from './failure-diagnostics.mjs';

const BASE = process.env.GOS_URL || 'http://localhost:4318/garden-os/story-mode/';
const URL = `${BASE}${BASE.includes('?') ? '&' : '?'}seamless=1`;
const OUT = process.env.GOS_OUT || join(tmpdir(), 'gos-seamless-e2e');
const ROUNDS = Math.max(1, Number(process.env.GOS_SEAMLESS_ROUNDS ?? 3));
const SHOTS = process.env.GOS_SEAMLESS_SHOTS !== '0';
mkdirSync(OUT, { recursive: true });
const SEAM_X = 41;
const LEAK_SLACK = 4;
const checks = [];
const traces = {};
/** Frame-time summary: whole walk vs the frames within 0.5 s of the zone flip. */
function summarize(trace) {
  const dts = trace.frames.slice(1).map((f) => f.dt).sort((a, b) => a - b);
  const q = (p) => +(dts[Math.min(dts.length - 1, Math.floor(p * dts.length))] ?? 0).toFixed(1);
  const flip = trace.frames.findIndex((f, i) => i > 0 && f.zone !== trace.frames[i - 1].zone);
  const t = flip >= 0 ? trace.frames[flip].t : null;
  const near = t === null ? [] : trace.frames.filter((f) => Math.abs(f.t - t) <= 500).map((f) => f.dt);
  return {
    frames: dts.length, median: q(0.5), p95: q(0.95), max: q(1),
    crossingWindowMax: near.length ? +Math.max(...near).toFixed(1) : null,
    longTasks: trace.longTasks.length,
  };
}
const pass = (name, detail = {}) => { checks.push({ name, ...detail }); console.log(`ok - ${name}`, Object.keys(detail).length ? JSON.stringify(detail) : ''); };

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  const dbg = () => page.evaluate(() => window.gardenOS?.village?.getDebugState?.() ?? null);
  const world = () => page.evaluate(() => window.gardenOS?.village?.getWorld?.() ?? null);
  const info = () => page.evaluate(() => window.gardenOS?.village?.getRenderInfo?.() ?? null);
  const chunkState = async (zoneId = 'meadow') => (await world())?.chunks?.find((c) => c.zoneId === zoneId) ?? null;
  const waitFor = (fn, arg, timeout = scaledTimeout(90000)) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
  const waitZone = (zone) => waitFor((z) => {
    const d = window.gardenOS?.village?.getDebugState?.();
    return d && d.zone === z && !d.travelling && (z === 'player_plot' || d.bound);
  }, zone);
  const pose = async () => (await dbg()).pose;
  /** Village tap-to-move path to (x, z); resolves on arrival (within 0.6 m). */
  const walk = async (x, z, timeout = scaledTimeout(120000)) => {
    assert.ok(await page.evaluate(([tx, tz]) => window.gardenOS.village.walkTo(tx, tz), [x, z]), `path to ${x},${z}`);
    await waitFor(([tx, tz]) => {
      const p = window.gardenOS.village.getDebugState().pose;
      return p && Math.hypot(p.x - tx, p.z - tz) < 0.6;
    }, [x, z], timeout);
    return pose();
  };
  // Fade overlay watcher: max opacity of .gos-zone-fade seen since the last reset.
  const armFadeWatch = () => page.evaluate(() => {
    window.__fadeMax = 0;
    if (window.__fadeWatch) return;
    window.__fadeWatch = true;
    const tick = () => {
      const el = document.querySelector('.gos-zone-fade');
      const o = el ? Number(getComputedStyle(el).opacity) : 0;
      if (o > window.__fadeMax) window.__fadeMax = o;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const fadeMax = () => page.evaluate(() => window.__fadeMax ?? 0);
  // Per-frame trace: rAF delta, player x, zone, long tasks.
  const startTrace = () => page.evaluate(() => {
    window.__trace = { frames: [], longTasks: [], t0: performance.now(), on: true };
    let last = performance.now();
    const tick = (now) => {
      if (!window.__trace.on) return;
      const d = window.gardenOS.village.getDebugState();
      window.__trace.frames.push({ t: now - window.__trace.t0, dt: now - last, x: d?.pose?.x ?? null, z: d?.pose?.z ?? null, zone: d?.zone });
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    try {
      const po = new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__trace.longTasks.push({ t: e.startTime - window.__trace.t0, ms: e.duration })));
      po.observe({ type: 'longtask', buffered: false });
      window.__tracePo = po;
    } catch { /* no longtask API */ }
  });
  const stopTrace = () => page.evaluate(() => { window.__trace.on = false; window.__tracePo?.disconnect(); return window.__trace; });
  const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) });

  await page.goto(URL);
  await installDiagnostics(page);
  await page.locator('[data-slot="freeplay"] [data-action="new"]').click();
  await page.waitForFunction(() => typeof window.render_game_to_text === 'function');
  await waitZone('player_plot');
  await page.locator('#village-back').waitFor({ state: 'visible' });
  await resetDiagnostics(page);
  // Inside the plot the live pose is null, so keep the saved village position too.
  const beforeBack = await dbg();
  const poseBeforeBack = { pose: beforeBack?.pose ?? null, savedVillagePose: beforeBack?.village?.position ?? null };
  await page.locator('#village-back').click({ noWaitAfter: true });
  try {
    await waitZone('village');
  } catch (err) {
    // Diagnostics only: same wait and timeout, plus the game state at failure.
    await reportFailure(page, 'seamless start: waitZone(village) after Back to village', err, {
      poseBeforeBack,
      poseAfter: (await dbg().catch(() => null))?.pose ?? null,
      pageErrors: errors,
    });
    throw err;
  }
  await page.waitForTimeout(500);
  await armFadeWatch();

  // ---- 1. locked
  let w = await world();
  assert.ok(w, 'seamless world is on with ?seamless=1');
  let meadow = w.chunks.find((c) => c.zoneId === 'meadow');
  assert.equal(meadow.allowed, false, `meadow starts locked ${JSON.stringify(w)}`);
  await walk(SEAM_X - 2.2, -1);
  await page.waitForTimeout(600);
  let d = await dbg();
  meadow = await chunkState();
  assert.equal(meadow.state, 'unloaded', 'a locked chunk is never built');
  assert.equal(meadow.loads, 0, 'a locked chunk is never built');
  const zd = await page.evaluate(() => window.gardenOS.village.getZoneDebug());
  assert.equal(zd.seamGates.meadow, true, 'the rail gate stands across the corridor');
  // Push into the gate: the walk bound holds at the seam.
  assert.ok(await page.evaluate(() => window.gardenOS.village.walkTo(46, -1)));
  await page.waitForTimeout(3500);
  d = await dbg();
  assert.ok(d.pose.x <= SEAM_X + 1e-3, `held at the seam while locked ${JSON.stringify(d.pose)}`);
  const promptText = await page.evaluate(() => [...document.querySelectorAll('.interaction-prompt, [class*="interaction-prompt"]')].map((el) => el.textContent).join(' | '));
  await shot('d-locked-gate-desktop');
  pass('locked: gate up, chunk never built, walk held at the seam', { pose: d.pose, prompt: promptText.slice(0, 120) });

  // ---- 2. unlock without reload
  await page.evaluate(() => { window.gardenOS.activateForageForSmoke('neighborhood_mailbox_mint'); window.gardenOS.activateForageForSmoke('neighborhood_corner_bed'); });
  await waitFor(() => window.gardenOS.village.getWorld()?.chunks?.find((c) => c.zoneId === 'meadow')?.state === 'ready', null, 30000);
  const zd2 = await page.evaluate(() => window.gardenOS.village.getZoneDebug());
  assert.equal(zd2.seamGates.meadow, false, 'gate opens once Foraging 2 is reached');
  pass('unlock without reload: gate opens, chunk streams in', { world: await world() });

  // Forage once in the streamed Meadow through the ordinary prompt path, before the
  // leak baseline: the first forage builds a one-time cache in the host scene.
  // Meadow herb patch, local (-2.2, 1.1) = world (48.8, 0.1).
  await walk(48.6, 0.5);
  assert.equal((await dbg()).zone, 'meadow');
  const prompt = page.locator('.interaction-prompt.is-visible');
  await waitFor(() => /Forage herb patch/.test(document.querySelector('.interaction-prompt.is-visible')?.textContent ?? ''), null, 15000);
  // On touch-capable machines (duncan reports touch, but with a fine pointer) the
  // orbit overlay covers the right 60% of the screen and sits over this prompt, so
  // locator.click() refuses it ("touch-orbit-zone intercepts pointer events").
  // A real mouse click or finger tap there is forwarded by the overlay to the
  // prompt, so click the prompt's centre with the mouse, the way a player does.
  const promptBox = await prompt.boundingBox();
  assert.ok(promptBox, 'forage prompt has a box');
  await page.mouse.click(promptBox.x + promptBox.width / 2, promptBox.y + promptBox.height / 2);
  await waitFor(() => /Recovering/.test(document.querySelector('.interaction-prompt.is-visible')?.textContent ?? ''), null, 15000);
  pass('forage in the streamed Meadow through the normal prompt');
  await walk(SEAM_X - 6, -1.2);

  // Baseline for the leak check: walk away so the chunk unloads, then read memory.
  await walk(-2, 0.4);
  await waitFor(() => window.gardenOS.village.getWorld()?.chunks?.find((c) => c.zoneId === 'meadow')?.state === 'unloaded', null, 30000);
  await page.waitForTimeout(1500);
  const base = await info();
  pass('baseline with the chunk unloaded', base);

  // ---- 3. round trips
  const crossings0 = (await world()).crossings;
  let traceSaved = false;
  for (let round = 1; round <= ROUNDS; round += 1) {
    await walk(28, 0.6); // Clover Street, ~13 m short of the seam: chunk should be loading or ready
    await waitFor(() => window.gardenOS.village.getWorld()?.chunks?.find((c) => c.zoneId === 'meadow')?.state === 'ready', null, 30000);
    if (round === 1 && SHOTS) {
      await walk(SEAM_X - 10, -1);
      await shot('a-village-10m-before-seam-desktop');
    }
    if (!traceSaved) await startTrace();
    await walk(SEAM_X + 10, -1);
    if (!traceSaved) {
      const trace = await stopTrace();
      writeFileSync(join(OUT, 'frame-trace-desktop.json'), JSON.stringify(trace));
      traces.desktop = summarize(trace);
      traceSaved = true;
    }
    d = await dbg();
    assert.equal(d.zone, 'meadow', `zone is meadow after crossing (round ${round}) ${JSON.stringify(d)}`);
    if (round === 1 && SHOTS) await shot('c-meadow-10m-inside-desktop');
    if (round === 1) {
      // Forage in the streamed Meadow through the ordinary prompt path.
      const text = JSON.parse(await page.evaluate(() => window.render_game_to_text()));
      pass('inside the Meadow', { zone: text.zone ?? text.currentZone ?? d.zone, pose: d.pose });
    }
    await walk(SEAM_X - 6, -1.2);
    d = await dbg();
    assert.equal(d.zone, 'village', `zone back to village (round ${round})`);
    await walk(-2, 0.4);
    await waitFor(() => window.gardenOS.village.getWorld()?.chunks?.find((c) => c.zoneId === 'meadow')?.state === 'unloaded', null, 30000);
    await page.waitForTimeout(400);
    const now = await info();
    // Village-side state (NPC props, name tags) moves the count by about 2 either way; the
    // Meadow chunk alone holds ~40 geometries, so a missed dispose shows far above the slack.
    assert.ok(Math.abs(now.geometries - base.geometries) <= LEAK_SLACK, `geometries back to baseline after round ${round}: ${JSON.stringify({ base, now })}`);
    assert.equal(now.textures, base.textures, `textures back to baseline after round ${round}: ${JSON.stringify({ base, now })}`);
    pass(`round ${round}: Village -> Meadow -> Village, chunk freed, memory flat`, { geometries: now.geometries, textures: now.textures });
  }
  const crossings = (await world()).crossings - crossings0;
  assert.equal(crossings, ROUNDS * 2, `one zone change per crossing (${crossings} for ${ROUNDS * 2})`);
  assert.equal(await fadeMax(), 0, 'the zone fade never showed during seamless walking');
  const ws = await world();
  const chunkStats = ws.chunks.find((c) => c.zoneId === 'meadow');
  assert.ok(ws.lastCrossingMs !== null && ws.lastCrossingMs < 100, `zone change cost on the crossing frame: ${ws.lastCrossingMs} ms`);
  pass('no fade, one ZONE_CHANGED per crossing', { crossings, lastCrossingMs: ws.lastCrossingMs, buildMs: chunkStats.buildMs, prepareMs: chunkStats.prepareMs });
  if (SHOTS) await shot('e-village-after-unload-desktop');

  // ---- 4. reload inside the Meadow
  await walk(28, 0.6);
  await waitFor(() => window.gardenOS.village.getWorld()?.chunks?.find((c) => c.zoneId === 'meadow')?.state === 'ready', null, 30000);
  await walk(SEAM_X + 7, 1.5);
  const before = await pose();
  await page.evaluate(() => window.gardenOS.village.savePosition());
  await page.locator('#hud-pause').click();
  await page.locator('#pause-main-menu').click();
  await page.locator('[data-slot="freeplay"] [data-action="continue"]').waitFor();
  await page.reload();
  await page.locator('[data-slot="freeplay"] [data-action="continue"]').click();
  await page.waitForFunction(() => typeof window.render_game_to_text === 'function');
  await waitZone('meadow');
  await page.waitForTimeout(800);
  const after = await pose();
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.6, `restored in the Meadow ${JSON.stringify({ before, after })}`);
  assert.equal((await chunkState()).state, 'ready');
  pass('reload inside the Meadow restores the pose', { before, after });

  // ---- 5. phone pass: screenshots both sides + trace
  if (SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);
    await walk(SEAM_X - 10, -1);
    await shot('a-village-10m-before-seam-phone');
    await startTrace();
    await walk(SEAM_X, -1);
    await shot('b-on-seam-phone');
    await walk(SEAM_X + 10, -1);
    const trace = await stopTrace();
    writeFileSync(join(OUT, 'frame-trace-phone.json'), JSON.stringify(trace));
    traces.phone = summarize(trace);
    await shot('c-meadow-10m-inside-phone');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(800);
    await walk(SEAM_X, -1);
    await shot('b-on-seam-desktop');
    pass('phone + desktop screenshots at the seam');
  }

  const real = errors.filter((e) => !/favicon|Failed to load resource/i.test(e));
  assert.deepEqual(real, [], `no page errors: ${real.join(' / ')}`);
  pass('no page errors');
} finally {
  writeFileSync(join(OUT, 'seamless-e2e-results.json'), JSON.stringify({ checks, traces, errors }, null, 2));
  console.log('frame traces', JSON.stringify(traces));
  await browser.close();
}
console.log(`\nseamless e2e: ${checks.length} checks passed`);
