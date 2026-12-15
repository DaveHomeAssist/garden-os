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
  const entry = { size: size.name, viewport: `${size.width}x${size.height}`, zone, persistent: result.persistent, contextual: result.contextual, overlaps: result.overlaps, labelOverlaps: result.labelOverlaps, toastOverlaps: result.toastOverlaps ?? [], items: result.items };
  report.push(entry);
  const tag = `${size.name} ${zone}`;
  if (result.overlaps.length) failures.push(`${tag}: HUD boxes overlap ${JSON.stringify(result.overlaps)}`);
  if (result.labelOverlaps.length) failures.push(`${tag}: name tag under the HUD ${JSON.stringify(result.labelOverlaps)}`);
  if ((result.toastOverlaps ?? []).length) failures.push(`${tag}: toast covers a control ${JSON.stringify(result.toastOverlaps)}`);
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

    assert.ok(await page.locator('#village-back').isVisible(), `${size.name}: Back to village must show in the yard`);

    await page.evaluate(() => window.gardenOS.town.travelTo('village'));
    await waitZone(page, 'village');
    await page.waitForFunction(() => window.gardenOS?.village?.getDebugState?.()?.bound, null, { timeout: 90000 }).catch(() => {});
    // Catch the enter toast while it is still up (hub notes last 3.6s) so we
    // can assert it does not cover the minimap + or another control.
    await page.waitForSelector('#toast-container .toast-notification.is-visible', { timeout: 4000 }).catch(() => {});
    const toastPresent = await page.locator('#toast-container .toast-notification.is-visible').count();
    if (!toastPresent) {
      await page.evaluate(() => {
        const box = document.getElementById('toast-container');
        if (!box) return;
        const t = document.createElement('div');
        t.className = 'toast-notification toast--success is-visible';
        t.textContent = 'Entered The Village. Seed stand, seed box, tool shed, compost bin, the neighbor plots, and Gus\'s and Maya\'s houses, Lila\'s stall and the Corner Bed. Roads lead to the Meadow, Forest Edge, Market and Festival Grounds.';
        box.appendChild(t);
      });
    }
    await page.waitForTimeout(200);
    if (SHOTS) await page.screenshot({ path: join(OUT, `${size.name}-village-toast.png`) });
    const title = await page.locator('.hud-minimap.is-collapsed .hud-minimap__title').textContent().catch(() => '');
    if (size.phone && title && title.includes('…')) {
      failures.push(`${size.name}: collapsed minimap title truncated to ${JSON.stringify(title)}`);
    }
    if (size.phone && title) {
      const shown = await page.evaluate(() => {
        const el = document.querySelector('.hud-minimap.is-collapsed .hud-minimap__title');
        if (!el) return null;
        return { text: el.textContent, client: el.clientWidth, scroll: el.scrollWidth };
      });
      if (shown && shown.scroll > shown.client + 1) {
        failures.push(`${size.name}: collapsed minimap title overflows (${shown.text}: scroll ${shown.scroll} > client ${shown.client})`);
      }
    }
    await audit(page, size, 'village-toast');
    await page.waitForTimeout(1500);
    await settle(page);
    await audit(page, size, 'village');
    assert.equal(await page.locator('#village-back').count(), 0, `${size.name}: Back to village must not show in the Village`);
    assert.ok(await page.locator('.village-credits__link:visible').count(), `${size.name}: © OpenStreetMap credit visible in the Village`);

    // Prefer the cottage so we can assert the cottage → yard button path
    // (Grow Light phone playtest, Dec 6). Fall back to the meadow if locked.
    let third = null;
    for (const zone of ['cottage_interior', 'meadow']) {
      const ok = await page.evaluate((z) => window.gardenOS.town.travelTo(z), zone).catch(() => false);
      if (ok) {
        try { await waitZone(page, zone, 30000); third = zone; break; } catch { /* locked */ }
      }
    }
    if (third) {
      await page.waitForTimeout(1500);
      await settle(page);
      await audit(page, size, third);
      assert.equal(await page.locator('#village-back').count(), 0, `${size.name}: Back to village must not show in ${third}`);
    } else {
      failures.push(`${size.name}: could not reach a third zone (cottage or meadow)`);
    }
    if (third === 'cottage_interior' || third === 'meadow') {
      const back = await page.evaluate(() => window.gardenOS.town.travelTo('player_plot')).catch(() => false);
      if (!back) failures.push(`${size.name}: travelTo(player_plot) after ${third} failed`);
      else {
        await waitZone(page, 'player_plot', 60000);
        await settle(page);
        await audit(page, size, 'yard-return');
        const visible = await page.locator('#village-back').isVisible().catch(() => false);
        if (!visible) failures.push(`${size.name}: Back to village missing after ${third} → yard`);
        if (SHOTS) await page.screenshot({ path: join(OUT, `${size.name}-yard-return.png`) });
      }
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
