// Browser check (not part of `npm test`): clicking the minimap walks the gardener there in every
// outer zone (Meadow, Riverside, Forest Edge, Greenhouse, Market Square, Festival Grounds).
// The save is seeded so every zone gate is open; travel uses the game's own travelToZone, and each
// walk is a real click (or tap) on the minimap canvas. Fails when a click sets no walk target, the
// target is not the clicked spot, the gardener does not arrive, the zone changes, or the page errors.
// Usage (from story-mode/):
//   npm run build && npx vite preview --port 4317 --strictPort
//   GOS_URL=http://localhost:4317/garden-os/story-mode/ node tests/minimap-walk-e2e.mjs
// Env: GOS_OUT (screenshots + results.json), GOS_VIEWPORT (default 960x600), GOS_TOUCH=1 for taps,
//      GOS_ZONES (comma list, default all six).
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const WORLD_MAP = createRequire(import.meta.url)('../../specs/WORLD_MAP.json');
const URL = process.env.GOS_URL || 'http://localhost:4317/garden-os/story-mode/';
const OUT = process.env.GOS_OUT || join(tmpdir(), 'gos-minimap-walk-e2e');
const [vw, vh] = (process.env.GOS_VIEWPORT || '960x600').split('x').map(Number);
const TOUCH = process.env.GOS_TOUCH === '1';
const ALL = ['meadow', 'riverside', 'forest_edge', 'greenhouse', 'market_square', 'festival_grounds'];
const ZONES = process.env.GOS_ZONES ? process.env.GOS_ZONES.split(',') : ALL;
mkdirSync(OUT, { recursive: true });

// Mirrors src/ui/minimap.js: 152 px canvas, 9 px padding, zone bounds + 1 m, squared off.
const SIZE = 152; const PAD = 9;
function toCanvas(zoneId, { x, z }) {
  const b = WORLD_MAP.zones[zoneId].bounds;
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 2;
  const scale = (SIZE - PAD * 2) / span;
  return {
    x: PAD + (x - ((b.minX + b.maxX) / 2 - span / 2)) * scale,
    y: PAD + (z - ((b.minZ + b.maxZ) / 2 - span / 2)) * scale,
    metresPerPixel: 1 / scale,
  };
}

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
    worldState: { currentZone: 'player_plot', visitedZones: ['player_plot', 'village', ...ALL], lastSpawnPoint: null, forageState: { cooldowns: {}, history: {} } },
    currency: { balance: 100, ledger: [] },
    market: { seed: 'garden-os-market', priceHistory: [], transactions: [] },
    contentPacks: { loaded: [], rejected: [] }, contentProvenance: [],
    beds: {}, activeBedId: 'player_plot', biomeCropsUnlocked: [],
  };
}

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: TOUCH, isMobile: TOUCH });
await ctx.addInitScript((campaign) => {
  if (localStorage.getItem('gos-minimap-e2e-seeded')) return;
  localStorage.clear();
  localStorage.setItem('gos-story-active-slot', '0');
  localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(campaign));
  localStorage.setItem('gos-minimap-e2e-seeded', '1');
}, seededCampaign());
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const snap = () => p.evaluate(() => {
  const s = JSON.parse(window.render_game_to_text());
  return {
    zone: s.currentZone, position: s.player.position, dialogue: s.cutsceneActive,
    walking: window.gardenOS.town.hasWalkTarget(), target: window.gardenOS.town.getGuides().walkTarget,
    minimap: window.gardenOS.town.getMinimap(),
  };
});
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
async function closeDialogue() {
  for (let i = 0; i < 12; i++) {
    const open = await p.evaluate(() => document.querySelector('#dp-panel')?.classList.contains('dp-panel--visible'));
    if (!open) return;
    const skip = p.locator('#dp-skip-btn');
    if (await skip.isVisible().catch(() => false)) await skip.click(); else await p.keyboard.press('Space');
    await p.waitForTimeout(700);
  }
}

const results = [];
try {
  await p.goto(URL);
  await p.locator('[data-action="continue"][data-slot="0"]').click();
  await p.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 90000 });
  await p.waitForTimeout(2500);
  await closeDialogue();

  for (const zoneId of ZONES) {
    // travelToZone returns false while an earlier trip settles; retry a few times.
    let arrived = false;
    for (let i = 0; i < 5 && !arrived; i++) {
      arrived = await p.evaluate((z) => window.gardenOS.town.travelTo(z), zoneId);
      if (!arrived) await p.waitForTimeout(1500);
    }
    await p.waitForTimeout(1500);
    await closeDialogue();
    const start = await snap();
    if (!arrived || start.zone !== zoneId) { results.push({ zoneId, ok: false, why: `could not enter (in ${start.zone})` }); continue; }

    // Phones fold the minimap to a pill; open it the way a player would.
    if (start.minimap.collapsed) { await p.locator('#hud-minimap button[aria-expanded]').click(); await p.waitForTimeout(500); }

    const b = WORLD_MAP.zones[zoneId].bounds;
    const at = (fx, fz) => ({ x: b.minX + (b.maxX - b.minX) * fx, z: b.minZ + (b.maxZ - b.minZ) * fz });
    for (const wanted of [at(0.22, 0.3), at(0.75, 0.68), at(0.3, 0.72)]) {
      const before = await snap();
      const box = await p.locator('#hud-minimap canvas').boundingBox();
      const c = toCanvas(zoneId, wanted);
      if (!box) { results.push({ zoneId, wanted, ok: false, why: 'minimap not drawn' }); continue; }
      const x = box.x + (c.x / SIZE) * box.width; const y = box.y + (c.y / SIZE) * box.height;
      if (TOUCH) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y);
      const clicked = await snap();
      const target = clicked.target;
      let now = clicked;
      const t0 = Date.now();
      while (target && now.walking && Date.now() - t0 < 60000) { await p.waitForTimeout(250); now = await snap(); }
      // A marker under the pointer (14 px at most) wins over the exact spot.
      const targetOff = target ? dist(target, wanted) : null;
      const row = {
        zoneId, wanted, target, targetOff, walked: dist(before.position, now.position),
        left: target ? dist(now.position, target) : null, zone: now.zone, ms: Date.now() - t0,
      };
      row.ok = Boolean(target) && targetOff <= 14 * c.metresPerPixel && !now.walking
        && row.left <= 1 && row.walked > 0.5 && now.zone === zoneId;
      results.push(row);
      console.log(row.ok ? 'PASS' : 'FAIL', JSON.stringify(row));
    }
    await p.screenshot({ path: join(OUT, `${zoneId}.png`) });
  }
} catch (e) { results.push({ ok: false, why: e.message.split('\n')[0] }); await p.screenshot({ path: join(OUT, 'ERROR.png') }).catch(() => {}); }
finally { writeFileSync(join(OUT, 'results.json'), JSON.stringify({ results, errors }, null, 2)); await browser.close(); }

const failed = results.filter((r) => !r.ok);
if (failed.length || errors.length || results.length < ZONES.length * 3) {
  console.log(`FAIL\n${failed.map((r) => `- ${JSON.stringify(r)}`).join('\n')}\npage errors: ${errors.slice(0, 5).join(' | ') || 'none'}`);
  process.exit(1);
}
console.log(`PASS: ${results.length} minimap walks in ${ZONES.length} zones`);
