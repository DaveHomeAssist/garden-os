// Stale-tab overwrite regression (2026-12 follow-up to the crop ID patch).
//
// Painting's autosave used to call GosBed.write without expectedRevision, so a
// tab holding an older copy overwrote newer saves once the session lock was
// released (other tab closed), had expired (> 2 h), or was never taken (Planner
// edits). Painting now sends the revision it last read or wrote, shows a
// "changed in another tab" banner on conflict, and saves nothing until the
// gardener picks "Reload saved bed" or "Keep my edits".
// Disposable fixture bed in fresh browser contexts only; never real data.
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const playwrightPath = process.env.PLAYWRIGHT_IMPORT_PATH
  || join(repoRoot, 'story-mode', 'node_modules', 'playwright', 'index.mjs');
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8765').replace(/\/$/, '');

const DATED = '2026-04-01T12:00:00.000Z';
const fixture = (withRevision = true) => ({
  schemaVersion: 1,
  ...(withRevision ? { revision: 0 } : {}),
  id: 'stale-tab-fixture',
  name: 'Stale Tab Fixture',
  shape: '4x3',
  sun: 'full',
  painted: [
    { cell: 'r0c0', cropId: 'cherry_tom', cropName: 'Sungold', cropIcon: 'CH', cropColor: '#336699', plantedAt: DATED, plantedWeek: 14 },
    { cell: 'r0c1', cropId: 'tom', cropName: 'Tomato', cropIcon: 'To', cropColor: '#c8412a', plantedAt: DATED, plantedWeek: 14 },
  ],
  events: [],
  lastEdited: '2026-12-01T00:00:00.000Z',
  ruleVersion: null,
  seasonStart: 'standard',
});

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));

async function newProfile(bed) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  // Seed once per profile, so later tabs share the same storage instead of re-seeding.
  await context.addInitScript((b) => {
    if (localStorage.getItem('stale-tab-seeded')) return;
    localStorage.setItem(`gos.bed.${b.id}`, JSON.stringify(b));
    localStorage.setItem('gos.activeBed', b.id);
    localStorage.setItem('stale-tab-seeded', '1');
  }, bed);
  return context;
}

async function openTab(context, path = 'garden-painting.html') {
  const page = await context.newPage();
  page.alerts = [];
  page.errors = [];
  page.on('dialog', (dialog) => { page.alerts.push(dialog.message()); dialog.dismiss(); });
  page.on('pageerror', (err) => page.errors.push(err.message));
  await page.goto(`${baseUrl}/${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  return page;
}

const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('gos.bed.stale-tab-fixture')));
const cellIds = async (page) => (await stored(page)).painted.map((p) => `${p.cell}:${p.cropId}`).sort();
const banner = (page) => page.locator('[data-testid="painting-stale-conflict"]');

async function tap(page, tool, cell) {
  await page.bringToFront();
  await page.getByRole('button', { name: tool }).first().click();
  if (cell) await page.locator(`[data-cell="${cell}"]`).first().click();
  await page.waitForTimeout(900);
}

try {
  // 1. One tab: consecutive autosaves never conflict and revisions keep rising.
  for (const withRevision of [true, false]) {
    const context = await newProfile(fixture(withRevision));
    const page = await openTab(context);
    const r0 = (await stored(page)).revision;
    await tap(page, /^Erase$/i, '0-0');
    await tap(page, /Undo/i);
    await tap(page, /^Erase$/i, '0-1');
    const after = await stored(page);
    assert.ok(after.revision > r0, `single tab must keep saving (revision ${r0} -> ${after.revision}, legacy=${!withRevision})`);
    assert.deepEqual(await cellIds(page), ['r0c0:cherry_tom'], 'single tab edits must all be saved');
    assert.equal(await banner(page).count(), 0, 'single tab must never show the stale banner');
    assert.deepEqual(page.alerts, []);
    assert.deepEqual(page.errors, []);
    await context.close();
  }

  // 2. T1: B edits and closes (lock released); stale A must not overwrite B.
  {
    const context = await newProfile(fixture());
    const a = await openTab(context);
    const b = await openTab(context);
    await tap(b, /^Erase$/i, '0-0');
    await b.close({ runBeforeUnload: true });
    await a.waitForTimeout(300);
    await tap(a, /^Erase$/i, '0-1');
    assert.deepEqual(await cellIds(a), ['r0c1:tom'], "stale tab must not bring back B's erased cell or save its own edit");
    await banner(a).waitFor({ state: 'visible', timeout: 5000 });

    // Reload adopts the saved bed; the next edit then saves normally.
    await a.getByRole('button', { name: 'Reload saved bed' }).click();
    await a.waitForTimeout(900);
    assert.equal(await banner(a).count(), 0, 'reload must clear the banner');
    assert.equal(await a.locator('[data-cell="0-0"]').first().getAttribute('data-crop'), '', 'reload must show the saved (erased) cell');
    await tap(a, /^Erase$/i, '0-1');
    assert.deepEqual(await cellIds(a), [], 'after reload, the tab saves on top of the latest revision');
    assert.deepEqual(a.errors, []);
    await context.close();
  }

  // 3. T2: the lock is older than 2 hours.
  {
    const context = await newProfile(fixture());
    const a = await openTab(context);
    const b = await openTab(context);
    await tap(b, /^Erase$/i, '0-0');
    await a.evaluate(() => {
      const lock = JSON.parse(localStorage.getItem('gos.session.lock'));
      lock.timestamp = new Date(Date.now() - 3 * 3600e3).toISOString();
      localStorage.setItem('gos.session.lock', JSON.stringify(lock));
    });
    await tap(a, /^Erase$/i, '0-1');
    assert.deepEqual(await cellIds(a), ['r0c1:tom'], 'expired lock must not let a stale tab overwrite');
    await banner(a).waitFor({ state: 'visible', timeout: 5000 });
    await context.close();
  }

  // 4. T1b: Planner adds a cell after the other Painting tab closes.
  {
    const context = await newProfile(fixture());
    const a = await openTab(context);
    const b = await openTab(context);
    await b.close({ runBeforeUnload: true });
    const planner = await openTab(context, 'garden-planner-v5.html');
    await planner.getByRole('button', { name: /^Edit bed$/ }).first().click();
    await planner.locator('button[aria-label^="Fill empty cell"]').first().click();
    await planner.waitForTimeout(800);
    const afterPlanner = await cellIds(planner);
    assert.equal(afterPlanner.length, 3, 'planner edit must have been saved');
    await tap(a, /^Erase$/i, '0-1');
    assert.deepEqual(await cellIds(a), afterPlanner, "stale Painting tab must not wipe the Planner's new cell");
    await banner(a).waitFor({ state: 'visible', timeout: 5000 });

    // 5. Keep my edits overwrites exactly once, on purpose.
    const before = (await stored(a)).revision;
    await a.getByRole('button', { name: 'Keep my edits' }).click();
    await a.waitForTimeout(900);
    const kept = await stored(a);
    assert.equal(kept.revision, before + 1, 'Keep my edits must write exactly once');
    assert.deepEqual(kept.painted.map((p) => `${p.cell}:${p.cropId}`).sort(), ['r0c0:cherry_tom'], "Keep my edits saves this tab's version");
    const snap = kept.painted.find((p) => p.cell === 'r0c0');
    assert.equal(snap.cropIcon, 'CH');
    assert.equal(snap.cropColor, '#336699');
    assert.equal(snap.plantedAt, DATED);
    assert.equal(await banner(a).count(), 0);
    await context.close();
  }

  console.log(JSON.stringify({ ok: true, cases: ['single-tab', 'single-tab-legacy-revision', 'closed-tab', 'expired-lock', 'planner-then-stale-tab', 'keep-my-edits'] }));
} finally {
  await browser.close();
}
