// "Why this placement" factor rows (issue 082).
//
// The panel printed a fixed "Protection fit 3.0/5" the scoring never returns,
// and showed the one positionFit value twice, as Support fit and Access fit.
// Disposable fixture bed in a fresh browser context only; never real data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const playwrightPath = process.env.PLAYWRIGHT_IMPORT_PATH
  || join(repoRoot, 'story-mode', 'node_modules', 'playwright', 'index.mjs');
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const core = createRequire(import.meta.url)('../gos-suitability-core.js');
const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8765').replace(/\/$/, '');

// Tall tomatoes on the wall row and at the front, covering every neighbour case:
// r0c0 touches basil (bonus), r2c1 touches another tomato (penalty), r0c4 none.
const planting = (cell, cropId = 'tom') => ({
  cell, cropId, cropName: cropId, cropIcon: 'Cr', cropColor: '#c8412a',
  plantedAt: '2026-04-01T12:00:00.000Z', plantedWeek: 14,
});
const fixture = {
  schemaVersion: 1, revision: 0, id: 'factors-fixture', name: 'Factors Fixture', shape: '5x3',
  sun: 'full', wallSide: 'back', 
  painted: [planting('r0c0'), planting('r0c1', 'bas'), planting('r0c4'), planting('r2c1'), planting('r2c2')],
  events: [], lastEdited: '2026-12-01T00:00:00.000Z', ruleVersion: null, seasonStart: 'standard',
};

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));
try {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  await context.addInitScript((bed) => {
    localStorage.setItem(`gos.bed.${bed.id}`, JSON.stringify(bed));
    localStorage.setItem('gos.activeBed', bed.id);
  }, fixture);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(`${baseUrl}/garden-painting.html`, { waitUntil: 'networkidle' });

  const positions = [];
  for (const [r, c, neighbors, adjacency] of [
    [0, 0, ['bas'], '+0.6 pts · bonus'],
    [2, 1, ['tom'], '-0.25 pts · penalty'],
    [0, 4, [], '0 pts · no effect'],
  ]) {
    await page.getByRole('button', { name: /^Details$/i }).first().click();
    await page.locator(`[data-cell="${r}-${c}"]`).first().click();
    const sheet = page.getByRole('dialog').filter({ hasText: 'WHY THIS PLACEMENT' });
    await sheet.waitFor();
    const text = await sheet.innerText();
    const rows = [...text.matchAll(/^(.+ fit)\s*\n\s*([\d.]+)\/5/gm)].map((m) => [m[1], Number(m[2])]);
    assert.deepEqual(rows.map(([label]) => label), ['Sun fit', 'Position fit', 'Season fit'],
      `r${r}c${c}: the panel must list each factor the scoring returns once, and no others`);
    const shown = Object.fromEntries(rows);
    const position = core.positionFit('tom', r, c, { rows: 3, cols: 5 }, fixture);
    assert.equal(shown['Position fit'], Number(position.toFixed(1)));
    positions.push(position);

    assert.equal(text.match(/^Neighbors\s*\n\s*(.+)$/m)?.[1], adjacency, `r${r}c${c}: neighbor row`);
    const delta = core.adjacencyDelta('tom', neighbors);
    assert.equal(parseFloat(adjacency), delta);

    // The rows must account for the score in the header. Only the core's fixed
    // neutral 3, the same for every cell, is not a row.
    const total = Number(text.match(/SCORE · ([\d.]+)\/10/)[1]);
    const expected = ((shown['Sun fit'] * 2 + shown['Position fit'] + shown['Season fit'] + 3) / 5) * 2 + delta;
    assert.ok(Math.abs(total - expected) <= 0.11, `r${r}c${c}: score ${total} does not follow from the rows (${expected})`);

    await sheet.getByRole('button', { name: 'Close', exact: true }).last().click();
    await sheet.waitFor({ state: 'detached' });
  }
  assert.notEqual(positions[0], positions[1], 'the fixture must exercise two different position values');
  assert.deepEqual(errors, []);
  console.log('Painting placement panel lists only real scoring factors: passed');
} finally {
  await browser.close();
}
