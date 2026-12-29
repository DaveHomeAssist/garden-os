// Browser check (not part of `npm test`): camera input in the garden, Village and outer zones.
// Covers the PR 145 review findings with real mouse, keyboard and touch input:
//   1. drag and wheel in an outer zone leave the hidden garden camera alone
//   2. a phone swipe does not turn the Village camera while talking to someone
//   3. Cmd+Z with no keyup (what macOS sends) or losing focus does not leave the view spinning
//   4. rolling from D to W in an outer zone walks up the screen
//   5. a phone tap that drifts a few pixels does not turn the view, and still walks
// plus: dragging, swiping and heading follow still turn the camera.
// The macOS key sequence is simulated; a real Mac and a real phone still need a hand check.
// Usage (from story-mode/):
//   npm run build && npx vite preview --port 4317 --strictPort
//   GOS_URL=http://localhost:4317/garden-os/story-mode/ node tests/camera-input-e2e.mjs
import { chromium } from 'playwright';

const URL = process.env.GOS_URL || 'http://localhost:4317/garden-os/story-mode/';
const ZONES = ['meadow', 'riverside', 'forest_edge', 'greenhouse', 'market_square', 'festival_grounds'];
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function seededCampaign() {
  const skill = (level, xp) => ({ level, xp });
  return {
    version: 8, sandbox: false, gameMode: 'story', currentChapter: 5, currentSeason: 'spring',
    updatedAt: new Date().toISOString(),
    questLog: { gus_river_path: { state: 'COMPLETED' } }, choiceLog: {}, storyLog: [],
    reputation: { old_gus: 80, maya: 0, lila: 0 }, zoneReputation: {}, activeFestival: null,
    skills: {
      gardening: skill(1, 0), soil_science: skill(1, 0), crafting: skill(5, 1000),
      foraging: skill(5, 1000), tool_use: skill(1, 0), social: skill(5, 1000),
    },
    worldState: { currentZone: 'player_plot', visitedZones: ['player_plot', 'village', ...ZONES], lastSpawnPoint: null, forageState: { cooldowns: {}, history: {} } },
    currency: { balance: 100, ledger: [] },
    market: { seed: 'garden-os-market', priceHistory: [], transactions: [] },
    contentPacks: { loaded: [], rejected: [] }, contentProvenance: [],
    beds: {}, activeBedId: 'player_plot', biomeCropsUnlocked: [],
  };
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail));
}

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function session({ touch, viewport }) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript((campaign) => {
    if (localStorage.getItem('gos-camera-e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('gos-story-active-slot', '0');
    localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(campaign));
    localStorage.setItem('gos-camera-e2e-seeded', '1');
  }, seededCampaign());
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  const closeDialogue = async () => {
    for (let i = 0; i < 12; i += 1) {
      if (!await p.evaluate(() => document.querySelector('#dp-panel')?.classList.contains('dp-panel--visible'))) return;
      const skip = p.locator('#dp-skip-btn');
      if (await skip.isVisible().catch(() => false)) await skip.click(); else await p.keyboard.press('Space');
      await wait(600);
    }
  };
  await p.goto(URL);
  await p.locator('[data-action="continue"][data-slot="0"]').click();
  await p.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 90000 });
  await wait(2500);
  await closeDialogue();

  // Which way the visible camera faces, in degrees, read off how ground lines
  // through the gardener are drawn: about 0 at the default view.
  await p.evaluate(() => { window.__gosView = () => {
    const { x, z } = JSON.parse(window.render_game_to_text()).player.position;
    const town = window.gardenOS.town;
    const h = 0.05;
    const e = town.project(x + h, z); const w = town.project(x - h, z);
    const s = town.project(x, z + h); const n = town.project(x, z - h);
    // Foreshortening scales both columns' y alike, so compare x parts only.
    return Math.atan2(-(s.x - n.x), e.x - w.x) * 180 / Math.PI;
  }; });

  return {
    ctx, p, errors, closeDialogue,
    async travel(zone) {
      for (let i = 0; i < 6; i += 1) {
        if (await p.evaluate((z) => window.gardenOS.town.travelTo(z), zone)) break;
        await wait(1000);
      }
      await wait(1200);
      await closeDialogue();
      const at = (await this.player()).zone;
      if (at !== zone) throw new Error(`could not enter ${zone} (in ${at})`);
    },
    player: () => p.evaluate(() => {
      const s = JSON.parse(window.render_game_to_text());
      return { zone: s.currentZone, ...s.player.position };
    }),
    view: () => p.evaluate(() => window.__gosView()),
    garden: () => p.evaluate(() => {
      const scene = window.gardenOS._sceneDebug;
      const a = scene.projectWorldPosition({ x: 2, y: 0, z: 0 });
      const b = scene.projectWorldPosition({ x: -2, y: 0, z: 0 });
      return { azimuth: scene.getCameraAzimuth() * 180 / Math.PI, bedPx: Math.hypot(a.x - b.x, a.y - b.y) };
    }),
  };
}

const turn = (a, b) => Math.abs((((b - a) + 540) % 360) - 180);

async function desktop() {
  const s = await session({ touch: false, viewport: { width: 900, height: 600 } });
  const { p } = s;
  const key = (type, k, metaKey) => p.evaluate(([t, kk, m]) => {
    document.body.dispatchEvent(new KeyboardEvent(t, { key: kk, metaKey: m, bubbles: true }));
  }, [type, k, metaKey]);
  const drag = async (dx) => {
    await p.mouse.move(450, 320); await p.mouse.down();
    for (let i = 1; i <= 8; i += 1) await p.mouse.move(450 + (dx * i) / 8, 320 + i * 4);
    await p.mouse.up(); await wait(300);
  };

  let before = (await s.garden()).azimuth;
  await key('keydown', 'z', true); await wait(900); await key('keyup', 'Meta', false); await wait(500);
  let after = (await s.garden()).azimuth;
  check('garden: Cmd+Z with no keyup does not spin the view', turn(before, after) < 0.5, { before, after });
  await key('keyup', 'z', false);
  before = (await s.garden()).azimuth;
  await p.keyboard.down('z'); await wait(600);
  after = (await s.garden()).azimuth;
  await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await wait(200);
  const settled = (await s.garden()).azimuth; await wait(700);
  const later = (await s.garden()).azimuth;
  check('garden: Z still turns the view', turn(before, after) > 5, { before, after });
  check('garden: losing focus with Z down stops the turn', turn(settled, later) < 0.5, { settled, later });
  await p.keyboard.up('z');
  before = (await s.garden()).azimuth; await drag(120); after = (await s.garden()).azimuth;
  check('garden: a drag still orbits', turn(before, after) > 20, { before, after });

  await s.travel('meadow');
  const g0 = await s.garden(); const v0 = await s.view();
  await drag(240); await p.mouse.wheel(0, 300); await wait(300);
  const g1 = await s.garden(); const v1 = await s.view();
  check('meadow: a drag orbits the meadow', turn(v0, v1) > 20, { v0, v1 });
  check('meadow: drag and wheel leave the garden camera alone', turn(g0.azimuth, g1.azimuth) < 0.1 && Math.abs(g0.bedPx - g1.bedPx) < 2, { g0, g1 });

  await s.travel('village'); await s.travel('meadow');
  await p.keyboard.down('d'); await wait(2800);
  const behind = await s.view();
  check('meadow: the camera still turns behind a walking gardener', turn(0, behind) > 75, { behind });
  await p.keyboard.down('w'); await p.keyboard.up('d'); await wait(150);
  const from = await s.player(); await wait(450);
  const step = await s.player();
  const screen = await p.evaluate(([a, b]) => {
    const p0 = window.gardenOS.town.project(a.x, a.z); const p1 = window.gardenOS.town.project(b.x, b.z);
    return { right: p1.x - p0.x, up: p0.y - p1.y };
  }, [from, step]);
  await p.keyboard.up('w');
  check('meadow: rolling from D to W walks up the screen', screen.up > 5 && Math.abs(screen.right) < screen.up, screen);
  check('desktop: no page errors', s.errors.length === 0, s.errors.slice(0, 3));
  await s.ctx.close();
}

async function phone() {
  const s = await session({ touch: true, viewport: { width: 390, height: 844 } });
  const { p } = s;
  const cdp = await s.ctx.newCDPSession(p);
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  // Queued together, so a slow renderer does not stretch a tap into a long press.
  const swipe = (x, y, dx, steps) => {
    const sent = [send('touchStart', [{ x, y, id: 1 }])];
    for (let i = 1; i <= steps; i += 1) sent.push(send('touchMove', [{ x: x + (dx * i) / steps, y, id: 1 }]));
    sent.push(send('touchEnd', []));
    return Promise.all(sent);
  };
  // A spot on the right side with nothing but the orbit overlay on top.
  const open = () => p.evaluate(() => {
    for (let y = 430; y > 100; y -= 15) for (let x = 330; x > 230; x -= 15) {
      if ([0, 6, -60].every((d) => document.elementFromPoint(x + d, y)?.classList.contains('touch-orbit-zone'))) return { x, y };
    }
    return null;
  });

  for (const zone of ['meadow', 'village']) {
    await s.travel(zone);
    const spot = await open();
    let before = await s.view(); await swipe(spot.x, spot.y, -60, 6); await wait(300);
    let after = await s.view();
    check(`${zone}: a swipe still orbits`, turn(before, after) > 10, { before, after });
    // Read the view as the finger lifts: heading follow turns it once the walk starts.
    await p.evaluate(() => {
      const overlay = document.querySelector('.touch-orbit-zone');
      let t = 0;
      overlay.addEventListener('pointerdown', () => { t = performance.now(); }, { capture: true, once: true });
      overlay.addEventListener('pointerup', () => {
        window.__gosPressMs = Math.round(performance.now() - t);
        window.__gosLift = window.__gosView();
      }, { capture: true, once: true });
    });
    before = await s.view(); const at = await s.player();
    await swipe(spot.x, spot.y, 6, 2);
    after = await p.evaluate(() => window.__gosLift); await wait(1500);
    const now = await s.player();
    const pressMs = await p.evaluate(() => window.__gosPressMs);
    check(`${zone}: a tap that drifts 6 px does not turn the view`, turn(before, after) < 0.1, { before, after });
    check(`${zone}: that tap still walks`, Math.hypot(now.x - at.x, now.z - at.z) > 0.5, { from: at, to: now, pressMs });
  }

  // The tap above can walk out through the Village gate.
  if ((await s.player()).zone !== 'village') await s.travel('village');
  await p.evaluate(() => window.gardenOS.quests.talkTo('old_gus'));
  await p.waitForFunction(() => document.querySelector('#dp-panel')?.classList.contains('dp-panel--visible'), null, { timeout: 15000 });
  await wait(500);
  const spot = await open();
  const before = await s.view(); if (spot) await swipe(spot.x, spot.y, -60, 6); await wait(200);
  const after = await s.view();
  check('village: a swipe does not turn the view while talking', Boolean(spot) && turn(before, after) < 0.5 && (await s.player()).zone === 'village', { spot, before, after });
  check('phone: no page errors', s.errors.length === 0, s.errors.slice(0, 3));
  await s.ctx.close();
}

const EXPECTED = 17;
// One at a time: two software-rendered sessions at once are slow enough to break tap timing.
for (const run of [desktop, phone]) {
  try { await run(); } catch (error) { check('run finished', false, error.message.split('\n')[0]); }
}
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(failed.length || results.length !== EXPECTED ? `FAIL: ${failed.length} failed, ${results.length} of ${EXPECTED} checks ran` : `PASS: ${results.length} checks`);
process.exit(failed.length || results.length !== EXPECTED ? 1 : 0);
