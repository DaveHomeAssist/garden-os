// Crop ID compatibility regression (2026-12 smoke-test follow-up).
//
// Beds can hold legacy short IDs (tom, let, oni: the Planner's FALLBACK_CROPS
// and mom-garden-data) and canonical spec IDs (cherry_tom, basil, pepper: what
// the Planner brush writes once the spec catalog loads). Every surface must
// keep showing both kinds as planted crops:
//   1. Planner with the spec catalog unreachable and no cached catalog must not
//      call the canonical IDs its own LEGACY_CROP_IDS map already aliases
//      "Unknown crop".
//   2. Painting must render a cell whose cropId it does not list as planted
//      (from the saved snapshot), never as an empty cell a brush could overwrite.
//   3. Saved cells are never rewritten: the stored cropIds stay exactly as seeded.
// Uses a synthetic fixture bed in a fresh browser context, never real user data.
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const playwrightPath = process.env.PLAYWRIGHT_IMPORT_PATH
  || join(repoRoot, 'story-mode', 'node_modules', 'playwright', 'index.mjs');
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8765').replace(/\/$/, '');

const CANONICAL_ALIASED = ['cherry_tom', 'basil', 'pepper', 'slicing_cucumber', 'onion'];
const LEGACY = ['tom', 'let', 'oni'];
const OTHER = ['carrot', 'kale'];
const ids = [...CANONICAL_ALIASED, ...LEGACY, ...OTHER];
const fixtureBed = {
  schemaVersion: 1,
  id: 'crop-id-compat-fixture',
  name: 'Crop ID Compat Fixture',
  shape: '4x3',
  sun: 'full',
  painted: ids.map((cropId, i) => ({
    cell: `r${Math.floor(i / 4)}c${i % 4}`,
    cropId,
    cropName: `Fixture ${cropId}`,
    cropIcon: cropId.slice(0, 2).toUpperCase(),
    cropColor: '#336699',
  })),
  events: [],
  lastEdited: '2026-12-01T00:00:00.000Z',
  ruleVersion: null,
  seasonStart: 'standard',
};

const isIgnorable = (text) => /fonts\.(googleapis|gstatic)\.com|ERR_FAILED|ERR_INTERNET_DISCONNECTED/.test(text);

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));

async function open(path, { blockCatalog = false } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  await context.addInitScript((bed) => {
    if (sessionStorage.getItem('crop-id-compat-seeded')) return;
    localStorage.clear();
    localStorage.setItem(`gos.bed.${bed.id}`, JSON.stringify(bed));
    localStorage.setItem('gos.activeBed', bed.id);
    sessionStorage.setItem('crop-id-compat-seeded', '1');
  }, fixtureBed);
  if (blockCatalog) await context.route('**/specs/CROP_SCORING_DATA.json', (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !isIgnorable(msg.text() + ' ' + (msg.location()?.url ?? ''))) errors.push(`console: ${msg.text()}`);
  });
  await page.goto(`${baseUrl}/${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  return { context, page, errors };
}

async function storedCropIds(page) {
  return page.evaluate((id) => {
    const bed = JSON.parse(localStorage.getItem(`gos.bed.${id}`) || 'null');
    return bed ? bed.painted.map((p) => p.cropId) : null;
  }, fixtureBed.id);
}

try {
  // 1. Planner, spec catalog unreachable, no cached catalog.
  {
    const { context, page, errors } = await open('garden-planner-v5.html', { blockCatalog: true });
    const text = await page.locator('body').innerText();
    assert.match(text, /fallback catalog/i, 'planner must be exercising the fallback catalog');
    assert.doesNotMatch(text, /Unknown crop \(/, `planner fallback must resolve every fixture crop ID, saw: ${(text.match(/Unknown crop[^\n]*/) || [''])[0]}`);
    assert.deepEqual(await storedCropIds(page), ids, 'planner must not rewrite stored crop IDs');
    assert.deepEqual(errors, [], 'planner fallback must load without page errors');
    await context.close();
  }

  // Planner with the catalog still resolves everything (no regression on the normal path).
  {
    const { context, page, errors } = await open('garden-planner-v5.html');
    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /fallback catalog/i);
    assert.doesNotMatch(text, /Unknown crop \(/);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 2. Painting renders every fixture cell as planted.
  {
    const { context, page, errors } = await open('garden-painting.html');
    const cells = await page.$$eval('[data-cell]', (els) => els.map((el) => ({
      cell: el.getAttribute('data-cell'),
      crop: el.getAttribute('data-crop'),
    })));
    const byCell = new Map(cells.map((c) => [c.cell, c.crop]));
    fixtureBed.painted.forEach((p, i) => {
      const key = `${Math.floor(i / 4)}-${i % 4}`;
      assert.ok(byCell.get(key), `painting must render ${p.cropId} at ${key} as planted, got empty`);
    });
    assert.deepEqual(await storedCropIds(page), ids, 'painting must not rewrite stored crop IDs');
    assert.deepEqual(errors, [], 'painting must load without page errors');
    await context.close();
  }

  console.log(JSON.stringify({ ok: true, cropIds: ids.length, surfaces: ['planner-fallback', 'planner-catalog', 'painting'] }));
} finally {
  await browser.close();
}
