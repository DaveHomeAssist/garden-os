// Erase-then-undo regression (issue 075).
//
// Painting's autosave rebuilt planting details (id, sourcePlantingId,
// bedLocation, ...) from the record already in storage. Once an erase had been
// autosaved that record was gone, so Undo brought the crop back without them.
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
const detailed = (cell, cropId, index) => ({
  id: `planting-7__${cell}`, cell, cropId, cropName: 'Mom Basil', cropIcon: 'Ba', cropColor: '#4e8c3c',
  displayName: 'Mom Basil', varietyName: 'Genovese', status: 'Growing',
  bedLocation: 'Back left corner', sourceBedName: 'Bed 2', placementConfidence: 'high',
  placementNote: 'Beside the trellis', label: 'Row A', sourcePlantingId: 'planting-7',
  sourcePlantingCellIndex: index, notes: 'Pinch the flowers', plantedAt: DATED, plantedWeek: 14,
});
const fixture = {
  schemaVersion: 1, revision: 0, id: 'undo-fixture', name: 'Undo Fixture', shape: '4x3', sun: 'full',
  painted: [
    detailed('r0c0', 'bas', 0),
    detailed('r0c1', 'bas', 1),
    // No id, label or location: undo must not invent any.
    { cell: 'r1c0', cropId: 'tom', cropName: 'Tomato', cropIcon: 'To', cropColor: '#c8412a', plantedAt: DATED, plantedWeek: 14 },
  ],
  events: [], lastEdited: '2026-12-01T00:00:00.000Z', ruleVersion: null, seasonStart: 'standard',
};

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));

async function openPainting() {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  await context.addInitScript((bed) => {
    if (localStorage.getItem(`gos.bed.${bed.id}`)) return;
    localStorage.setItem(`gos.bed.${bed.id}`, JSON.stringify(bed));
    localStorage.setItem('gos.activeBed', bed.id);
  }, fixture);
  const page = await context.newPage();
  page.errors = [];
  page.on('dialog', (dialog) => { page.errors.push(`dialog: ${dialog.message()}`); dialog.dismiss(); });
  page.on('pageerror', (err) => page.errors.push(err.message));
  await page.goto(`${baseUrl}/garden-painting.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  return { context, page };
}

const cells = (page) => page.evaluate(() => Object.fromEntries(
  JSON.parse(localStorage.getItem('gos.bed.undo-fixture')).painted.map((p) => [p.cell, p]),
));
const tool = (page, name) => page.getByRole('button', { name }).first().click();
// Longer than the 500 ms autosave debounce, so every step reaches storage.
const settle = (page) => page.waitForTimeout(900);

try {
  // 1. Erase, autosave, undo: every saved detail comes back unchanged.
  {
    const { context, page } = await openPainting();
    const before = await cells(page);
    assert.equal(before.r0c0.sourceBedName, 'Bed 2');
    for (const [dataCell, cell] of [['0-0', 'r0c0'], ['1-0', 'r1c0']]) {
      await tool(page, /^Erase$/i);
      await page.locator(`[data-cell="${dataCell}"]`).first().click();
      await settle(page);
      assert.equal((await cells(page))[cell], undefined, `${cell}: the erase must be saved first`);
      await tool(page, /Undo/i);
      await settle(page);
      assert.deepEqual((await cells(page))[cell], before[cell], `${cell}: undo must restore every planting detail`);
    }
    assert.deepEqual((await cells(page)).r0c1, before.r0c1, 'the untouched neighbour must not change');
    assert.deepEqual(page.errors, []);
    await context.close();
  }

  // 2. Erase, repaint the same crop, undo twice: the old planting returns, and
  //    the repaint in between is a new planting, not a copy of the old one.
  {
    const { context, page } = await openPainting();
    const before = await cells(page);
    await tool(page, /^Erase$/i);
    await page.locator('[data-cell="0-0"]').first().click();
    await settle(page);
    await tool(page, /^Paint$/i);
    await page.locator('[data-cell="0-0"]').first().click();
    await settle(page);
    const repainted = (await cells(page)).r0c0;
    assert.equal(repainted.cropId, 'bas');
    assert.equal(repainted.sourcePlantingId, undefined, 'a new planting must not inherit the erased one');
    await tool(page, /Undo/i);
    await settle(page);
    await tool(page, /Undo/i);
    await settle(page);
    assert.deepEqual((await cells(page)).r0c0, before.r0c0, 'undoing both steps must restore the first planting');
    assert.deepEqual(page.errors, []);
    await context.close();
  }

  console.log('Painting erase and undo keeps planting details: passed');
} finally {
  await browser.close();
}
