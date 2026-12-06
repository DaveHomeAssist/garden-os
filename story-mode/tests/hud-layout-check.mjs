// HUD layout check (HUD declutter, Dec 2026).
//
// Dave, Dec 6: "we've totally lost control of how much clutter is in the HUD".
// Starts a Story game against the dev server, then at 390x844 and 1280x720
// audits the HUD in the yard, the Village and the Meadow (or the cottage when
// the Meadow is locked) with src/ui/hud-layout-audit.js:
//   - fails if any two HUD boxes overlap;
//   - fails if a world name tag is left under a HUD box (not faded);
//   - fails on a phone if more than PHONE_PERSISTENT_LIMIT (5) persistent items
//     show (menu, backpack and tool bar excluded; contextual items such as
//     Back to village or the travel prompt listed, not counted).
// Run from story-mode/ with the dev server up (village-e2e-ci.sh does this
// inside the shared browser lock):
//   GOS_URL=http://localhost:4318/garden-os/story-mode/ node tests/hud-layout-check.mjs
// Env: GOS_OUT (screenshots + JSON report), GOS_HUD_SHOTS=1 to save screenshots.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const URL = process.env.GOS_URL || 'http://localhost:4318/garden-os/story-mode/';
const OUT = process.env.GOS_OUT ? join(process.env.GOS_OUT, 'hud-layout') : null;
const SHOTS = process.env.GOS_HUD_SHOTS === '1' && OUT;
const SIZES = [
  { name: 'phone', width: 390, height: 844, phone: true },
  { name: 'desktop', width: 1280, height: 720, phone: false },
];
const PHONE_LIMIT = 5;

if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
const failures = [];

async function waitZone(page, zone, timeout = 60000) {
  await page.waitForFunction((z) => {
    try { return JSON.parse(window.render_game_to_text()).currentZone === z; } catch { return false; }
  }, zone, { timeout });
}

async function settle(page) {
  // Let one-time hints fade the way a player's first input does, then give
  // the HUD stack a tick to re-measure.
  await page.mouse.move(5, 5);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(1600);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(800);
}

async function audit(page, size, zone) {
  const result = await page.evaluate(() => window.gardenOS.town.getHudAudit());
  const entry = { size: size.name, viewport: `${size.width}x${size.height}`, zone, persistent: result.persistent, contextual: result.contextual, overlaps: result.overlaps, labelOverlaps: result.labelOverlaps, items: result.items };
  report.push(entry);
  const tag = `${size.name} ${zone}`;
  if (result.overlaps.length) failures.push(`${tag}: HUD boxes overlap ${JSON.stringify(result.overlaps)}`);
  if (result.labelOverlaps.length) failures.push(`${tag}: name tag under the HUD ${JSON.stringify(result.labelOverlaps)}`);
  if (size.phone && result.persistent.length > PHONE_LIMIT) failures.push(`${tag}: ${result.persistent.length} persistent HUD items (limit ${PHONE_LIMIT}): ${result.persistent.join(', ')}`);
  console.log(`${failures.length ? '…' : 'ok'} ${tag}: ${result.persistent.length} persistent [${result.persistent.join(', ')}] + contextual [${result.contextual.join(', ')}], ${result.overlaps.length} overlaps`);
  if (SHOTS) await page.screenshot({ path: join(OUT, `${size.name}-${zone}.png`) });
}

try {
  for (const size of SIZES) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, hasTouch: size.phone, isMobile: false });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL);
    await page.locator('button:has-text("New Game")').first().click();
    await page.locator('button:has-text("Start Story")').click();
    await page.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 60000 });
    await page.waitForFunction(() => typeof window.gardenOS?.town?.getHudAudit === 'function', null, { timeout: 60000 });
    for (let i = 0; i < 6; i += 1) {
      const skip = page.locator('#dp-skip-btn');
      if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => {});
      await page.waitForTimeout(500);
    }
    await waitZone(page, 'player_plot');
    await settle(page);
    await audit(page, size, 'yard');

    await page.evaluate(() => window.gardenOS.town.travelTo('village'));
    await waitZone(page, 'village');
    await page.waitForFunction(() => window.gardenOS?.village?.getDebugState?.()?.bound, null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await settle(page);
    await audit(page, size, 'village');
    assert.equal(await page.locator('#village-back').count(), 0, `${size.name}: Back to village must not show in the Village`);
    assert.ok(await page.locator('.village-credits__link:visible').count(), `${size.name}: © OpenStreetMap credit visible in the Village`);

    let third = null;
    for (const zone of ['meadow', 'cottage_interior']) {
      const ok = await page.evaluate((z) => window.gardenOS.town.travelTo(z), zone).catch(() => false);
      if (ok) {
        try { await waitZone(page, zone, 30000); third = zone; break; } catch { /* locked */ }
      }
    }
    if (third) {
      await page.waitForTimeout(1500);
      await settle(page);
      await audit(page, size, third);
    } else {
      failures.push(`${size.name}: could not reach a third zone (meadow or cottage)`);
    }
    if (errors.length) failures.push(`${size.name}: page errors ${JSON.stringify(errors.slice(0, 3))}`);
    await context.close();
  }
} finally {
  await browser.close();
  if (OUT) writeFileSync(join(OUT, 'report.json'), JSON.stringify({ report, failures }, null, 2));
}

if (failures.length) {
  console.error(`HUD layout check failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`HUD layout check passed (${report.length} screens).`);
