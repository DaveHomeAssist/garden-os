// Browser check for the Nov 30 town update (not part of `npm test`):
// new Story game -> click ground in the yard (player walks, ring shows) ->
// tap the exit toward the Neighborhood -> NPC figures present with markers ->
// tap an NPC (walks up, talk opens) -> accept a town errand.
// Usage (from story-mode/):
//   GOS_URL=http://127.0.0.1:4175/garden-os/story-mode/ GOS_VIEWPORT=1280x800 node tests/town-walk-check.mjs
// Phone: GOS_VIEWPORT=390x844 GOS_TOUCH=1. Screenshots go to $GOS_SHOTS.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const URL = process.env.GOS_URL || 'http://127.0.0.1:4175/garden-os/story-mode/';
const SHOTS = process.env.GOS_SHOTS || join(tmpdir(), 'gos-town-walk');
const [vw, vh] = (process.env.GOS_VIEWPORT || '1280x800').split('x').map(Number);
const TOUCH = process.env.GOS_TOUCH === '1';
const TAG = process.env.GOS_TAG || `${vw}x${vh}`;
mkdirSync(SHOTS, { recursive: true });

const results = [];
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: TOUCH, isMobile: TOUCH, deviceScaleFactor: TOUCH ? 2 : 1 });
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const st = () => p.evaluate(() => JSON.parse(window.render_game_to_text()));
const town = (fn, arg) => p.evaluate(fn, arg);
async function step(name, fn) {
  let detail = null; let ok = false;
  try { detail = await fn(); ok = detail?.ok !== false; } catch (e) { detail = { error: e.message.split('\n')[0] }; }
  results.push({ step: name, pass: ok, detail });
  console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail)?.slice(0, 400));
  return ok;
}
async function tapAt(x, y) {
  if (TOUCH) await p.touchscreen.tap(x, y);
  else await p.mouse.click(x, y);
}
async function waitStill(ms = 6000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    await p.waitForTimeout(400);
    const s = await st();
    const pos = s.player.position;
    if (last && Math.hypot(pos.x - last.x, pos.z - last.z) < 0.01 && !(await town(() => window.gardenOS.town.hasWalkTarget()))) return pos;
    last = pos;
  }
  return (await st()).player.position;
}

try {
  await step('new game', async () => {
    await p.goto(URL);
    await p.waitForTimeout(1500);
    await p.locator('button:has-text("New Game")').first().click();
    await p.waitForTimeout(800);
    await p.locator('button:has-text("Start Story")').click();
    await p.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 30000 });
    await p.waitForTimeout(2500);
    if (await p.locator('#dp-skip-btn').isVisible().catch(() => false)) await p.locator('#dp-skip-btn').click();
    await p.waitForTimeout(1200);
    const s = await st();
    return { ok: s.currentZone === 'player_plot', zone: s.currentZone, phase: s.phase };
  });

  await step('click ground in the yard walks there', async () => {
    const before = (await st()).player.position;
    // The yard camera frames the bed, so pick a ground spot that is on screen.
    let target = null; let scr = null;
    // Fixed picks first, then a scan of open ground off the bed (phones frame
    // the yard much tighter than desktop).
    const candidates = [{ x: 2.9, z: 0.4 }, { x: -2.9, z: 0.4 }, { x: 1.2, z: -2.2 }, { x: 2.8, z: 1.9 }, { x: -2.6, z: 2.0 }];
    for (let z = -5; z <= 4; z += 0.75) for (const x of [-3.2, -2.8, 2.8, 3.2, 0, 1.2, -1.2]) if (Math.abs(x) > 2.6 || z < -2) candidates.push({ x, z });
    for (const candidate of candidates) {
      const projected = await town(({ x, z }) => window.gardenOS.town.project(x, z), candidate);
      if (!(projected?.visible && projected.y < vh - Math.min(200, vh * 0.3) && projected.y > Math.min(200, vh * 0.3) && projected.x > 60 && projected.x < vw - 60)) continue;
      const free = await p.evaluate(({ x, y }) => ['CANVAS', 'DIV'].includes(document.elementFromPoint(x, y)?.tagName) && !document.elementFromPoint(x, y)?.closest('button, [role=button], .hud, .quest-tracker'), projected);
      const dist = Math.hypot(candidate.x - before.x, candidate.z - before.z);
      if (free && dist > 1.5) { target = candidate; scr = projected; break; }
    }
    if (!target) return { ok: false, reason: 'no on-screen ground target' };
    await tapAt(scr.x, scr.y);
    await p.waitForTimeout(500);
    const guides = await town(() => window.gardenOS.town.getGuides());
    await p.screenshot({ path: `${SHOTS}/${TAG}-01-yard-walk-ring.png` });
    if (process.env.GOS_TRACE) {
      for (let i = 0; i < 20; i++) {
        const s1 = await st();
        console.log('ytrace', JSON.stringify(s1.player.position), JSON.stringify((await town(() => window.gardenOS.town.getGuides())).walkTarget), await town(() => window.gardenOS.town.hasWalkTarget()));
        await p.waitForTimeout(250);
      }
    }
    const after = await waitStill();
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    const goal = guides.walkTarget ?? target;
    // Headless swiftshader runs at ~2-3 fps on desktop sizes, so a stop can
    // land up to ~1 m past the ring; real devices stop on it.
    const offTarget = Math.hypot(after.x - goal.x, after.z - goal.z);
    const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else r(n / 1.5); }; requestAnimationFrame(f); }));
    // The walker keeps moving between slow frames: allow ~one frame of travel.
    const tolerance = Math.max(1.0, 6 / Math.max(fps, 0.5));
    return { ok: moved > 1 && offTarget < tolerance && guides.ringVisible, fps, tolerance, target, before, after, ringVisible: guides.ringVisible, ringAt: guides.walkTarget, offTarget };
  });

  await step('next-objective pointer in the yard', async () => {
    const guides = await town(() => window.gardenOS.town.getGuides());
    const next = await town(() => window.gardenOS.town.getNextObjective());
    const trackerNext = await p.evaluate(() => document.querySelector('.quest-tracker__next')?.textContent?.trim() ?? null);
    return { ok: Boolean(next) && guides.beaconVisible, next, beacon: guides.objectiveTarget, trackerNext };
  });

  await step('walk to the Neighborhood by tapping toward the gate', async () => {
    // Walk around the rowhouse: east side, then up to the gate.
    for (const target of [{ x: 3.0, z: -4.5 }, { x: 0.8, z: -7.6 }, { x: 0.6, z: -8.8 }]) {
      const scr = await town(({ x, z }) => window.gardenOS.town.project(x, z), target);
      await tapAt(scr.x, scr.y);
      await waitStill(8000);
      if ((await st()).currentZone === 'neighborhood') break;
    }
    await p.waitForTimeout(1500);
    const s = await st();
    return { ok: s.currentZone === 'neighborhood', zone: s.currentZone, at: s.player.position };
  });

  await step('NPCs present in the Neighborhood with markers', async () => {
    await p.waitForTimeout(800);
    const npcs = await town(() => window.gardenOS.town.getNpcs());
    await p.screenshot({ path: `${SHOTS}/${TAG}-02-neighborhood-npcs.png` });
    return { ok: npcs.length >= 6 && npcs.some((n) => n.marker), count: npcs.length, npcs };
  });

  await step('tap an NPC with a request: walk up and talk', async () => {
    const npcs = await town(() => window.gardenOS.town.getNpcs());
    const next = await town(() => window.gardenOS.town.getNextObjective());
    const pick = npcs.find((n) => n.npcId === next?.npcId) ?? npcs.find((n) => n.marker === 'offer');
    const scr = await town(({ x, z }) => window.gardenOS.town.project(x, z), pick.position);
    // Tap the figure's body; skip offsets covered by HUD/prompt chrome.
    let tapY = scr.y - 20;
    let hitInfo = null;
    for (const dy of [-20, -10, -30, 0, -40]) {
      hitInfo = await p.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return { tag: el?.tagName, cls: String(el?.className ?? '').slice(0, 60) };
      }, { x: scr.x, y: scr.y + dy });
      if (hitInfo.tag === 'CANVAS') { tapY = scr.y + dy; break; }
    }
    console.log('npc tap', JSON.stringify({ pick: pick.npcId, scr, tapY, hitInfo }));
    await tapAt(scr.x, tapY);
    if (process.env.GOS_TRACE) {
      for (let i = 0; i < 12; i++) {
        const s = await st();
        console.log('trace', JSON.stringify(await town(() => window.gardenOS.town.getLastTap?.())), s.currentZone, JSON.stringify(s.player.position), JSON.stringify(await town(() => window.gardenOS.town.getGuides())));
        await p.waitForTimeout(250);
      }
    }
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${SHOTS}/${TAG}-03-walking-to-npc.png` });
    const t0 = Date.now();
    let visible = false;
    while (Date.now() - t0 < 15000) {
      visible = await p.evaluate(() => document.querySelector('#dp-panel')?.classList.contains('dp-panel--visible'));
      const n = await p.locator('#dp-choice-row .dp-choice-btn').count();
      if (visible && n) break;
      await p.waitForTimeout(400);
    }
    const choices = await p.evaluate(() => [...document.querySelectorAll('#dp-choice-row .dp-choice-btn')].map((b) => b.textContent.trim()));
    await p.screenshot({ path: `${SHOTS}/${TAG}-04-talk.png` });
    return { ok: visible, npc: pick.npcId, choices };
  });

  await step('accept a town errand', async () => {
    const req = p.locator('#dp-choice-row .dp-choice-btn').filter({ hasText: /New request/ });
    if (!(await req.count())) return { ok: false, reason: 'no New request choice' };
    const label = (await req.first().textContent()).trim();
    await req.first().click();
    await p.waitForTimeout(900);
    const yes = p.locator('#dp-choice-row .dp-choice-btn').filter({ hasText: /I'll do it/ });
    const t0 = Date.now();
    let nudges = 0;
    while (!(await yes.count()) && Date.now() - t0 < 30000) {
      await p.waitForTimeout(400);
      // Slow headless frames: tap the text box to finish the typewriter line.
      if (Date.now() - t0 > 4000 * (nudges + 1) && nudges < 4) { nudges++; await p.locator('#dp-text').click({ timeout: 2000 }).catch(() => {}); }
    }
    if (!(await yes.count())) {
      await p.screenshot({ path: `${SHOTS}/${TAG}-FAIL-offer.png` });
      return { ok: false, reason: 'no accept choice', text: await p.evaluate(() => document.querySelector('#dp-text')?.textContent?.slice(0, 120)) };
    }
    await yes.first().click();
    await p.waitForTimeout(1200);
    for (let i = 0; i < 6; i++) {
      const vis = await p.evaluate(() => document.querySelector('#dp-panel')?.classList.contains('dp-panel--visible'));
      if (!vis) break;
      const btn = p.locator('#dp-choice-row .dp-choice-btn');
      if (await btn.count()) await btn.last().click(); else await p.keyboard.press('Space');
      await p.waitForTimeout(700);
    }
    const snap = await p.evaluate(() => window.gardenOS.quests.getSnapshot());
    const trackerNext = await p.evaluate(() => document.querySelector('.quest-tracker__next')?.textContent?.trim() ?? null);
    await p.screenshot({ path: `${SHOTS}/${TAG}-05-errand-accepted.png` });
    return { ok: snap.active.length > 0, picked: label, active: snap.active.map((q) => q.id), trackerNext };
  });

  await step('WASD / stick input cancels a click walk', async () => {
    if (TOUCH) return { ok: true, skipped: 'touch run' };
    const target = { x: -5, z: 5.5 };
    const scr = await town(({ x, z }) => window.gardenOS.town.project(x, z), target);
    await tapAt(scr.x, scr.y);
    await p.waitForTimeout(300);
    await p.keyboard.down('d'); await p.waitForTimeout(250); await p.keyboard.up('d');
    const has = await town(() => window.gardenOS.town.hasWalkTarget());
    return { ok: !has, walkTargetAfterKey: has };
  });
} finally {
  writeFileSync(`${SHOTS}/${TAG}-results.json`, JSON.stringify({ results, errors: errors.slice(0, 20) }, null, 2));
  console.log('page errors:', errors.slice(0, 5));
  await browser.close();
  if (results.some((r) => !r.pass)) process.exitCode = 1;
}
