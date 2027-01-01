// Season fit rule regression (issue 076).
//
// specs/SCORING_RULES.md section 5c: seaFit = clamp(1 + sm * 4, 1, 5) from the
// crop's own multiplier, applied inside season fit only. The v4 season simulator
// and Fairness Tester used a fixed cool/warm table and then scaled the whole
// core by the multiplier again.
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const playwrightPath = process.env.PLAYWRIGHT_IMPORT_PATH
  || join(repoRoot, 'story-mode', 'node_modules', 'playwright', 'index.mjs');
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8765').replace(/\/$/, '');

const PAGES = ['garden-league-simulator-v4.html', 'fairness-tester.html'];
const SEASON_KEYS = { spring: 'spring', summer: 'summer', latesummer: 'summer', fall: 'fall', winter: null };
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, `${message}: got ${a}, expected ${b}`);

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));
try {
  for (const file of PAGES) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Both scripts run inside a closure, so the served copy gets one added line
    // that hands out the page's own scoring functions.
    await page.route(`**/${file}`, async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      const marker = 'function seaFit(';
      assert.equal(html.split(marker).length, 2, `${file}: expected one seaFit definition`);
      const hook = `window.__scoring=()=>({C,seaFit,scoreCell,solo:typeof scoreCellSolo==='function'?scoreCellSolo:null});\n`;
      await route.fulfill({ response, body: html.replace(marker, hook + marker) });
    });
    await page.goto(`${baseUrl}/${file}`, { waitUntil: 'load' });

    const rows = await page.evaluate((seasons) => {
      const { C, seaFit, scoreCell, solo } = window.__scoring();
      const out = [];
      for (const id of Object.keys(C)) {
        for (const season of seasons) {
          const grid = new Array(32).fill(null);
          grid[20] = { cropId: id };
          grid[21] = { cropId: 'basil' };
          const scored = scoreCell(20, grid, season);
          out.push({
            id, season, sm: C[id].sm, seaFit: seaFit(C[id], season), score: scored.finalScore, factors: scored.factors,
            solo: solo ? solo(20, id, season) : null,
          });
        }
      }
      return out;
    }, Object.keys(SEASON_KEYS));

    assert.ok(rows.length > 0, `${file}: no crops scored`);
    for (const row of rows) {
      const label = `${file} ${row.id} ${row.season}`;
      const key = SEASON_KEYS[row.season];
      const sm = key ? row.sm[key] : 0.5; // no multiplier for the season: neutral, as in Story Mode
      assert.equal(typeof sm, 'number', `${label}: missing multiplier`);
      const expectedFit = Math.min(5, Math.max(1, 1 + sm * 4));
      close(row.seaFit, expectedFit, `${label} season fit`);

      const f = row.factors;
      const core = (f.sun * 2 + f.support + f.shade + f.access + expectedFit) / 3;
      const clamp = (value) => Math.min(10, Math.max(0, value));
      close(row.score, clamp(core + f.adjacency - 2.5), `${label} cell score (multiplier must not scale the core)`);
      if (row.solo !== null) close(row.solo, clamp(core), `${label} solo score`);
    }
    if (file === 'fairness-tester.html') {
      // Issue 079: a season is viable within 0.5 points of the crop's own best.
      const flex = await page.locator('#panel-flex tbody tr').evaluateAll((trs) => Object.fromEntries(
        trs.map((tr) => [tr.cells[0].textContent.replace(/^\S+\s/, ''), tr.cells[4].textContent]),
      ));
      const expected = {
        1: ['Cherry Tomato', 'Cucumber', 'Basil', 'Pepper', 'Zucchini', 'Marigold', 'Nasturtium'],
        2: ['Peas', 'Radish', 'Lettuce', 'Arugula', 'Broccoli', 'Kale', 'Carrot', 'Beet', 'Spinach', 'Dill'],
        3: ['Pole Beans', 'Onion', 'Chard'],
      };
      const actual = { 1: [], 2: [], 3: [] };
      for (const [name, text] of Object.entries(flex)) actual[text[0]]?.push(name);
      for (const count of [1, 2, 3]) {
        assert.deepEqual(actual[count].sort(), expected[count].sort(), `crops viable in ${count} of 3 seasons`);
      }
      console.log(`PASS ${file}: season flexibility compares each crop to its own best season`);
    }
    assert.deepEqual(errors, [], `${file}: page errors`);
    console.log(`PASS ${file}: ${rows.length} crop and season scores follow section 5c`);
    await context.close();
  }
} finally {
  await browser.close();
}
