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
//   3. Painting's Details tool (desktop card and phone sheet) must open on such a
//      cell instead of crashing the page (InspectBox read cr.family on undefined).
//   4. Stored cropIds stay exactly as seeded, and Painting keeps the saved
//      cropIcon/cropColor snapshot for IDs it does not list.
// Uses a synthetic fixture bed in a fresh browser context, never real user data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const specIds = Object.keys(JSON.parse(readFileSync(join(repoRoot, 'specs', 'CROP_SCORING_DATA.json'), 'utf8')).crops);
// Spec IDs that the Planner's FALLBACK_CROPS already lists on main; the online
// catalog keeps them in fallback position. Every other spec ID must keep the
// spec file's order (the fallback fix must not pull aliased IDs forward).
const FALLBACK_NATIVE_SPEC_IDS = new Set(['head_lettuce', 'red_lettuce', 'carrot', 'kale', 'peas', 'scallion', 'garlic']);
// Display names of the ten spec IDs LEGACY_CROP_IDS aliases; offline, each must
// appear at most once in the brush (resolving them must not add brush entries).
const ALIASED_FALLBACK_NAMES = ['Tomato', 'Basil', 'Radish', 'Pepper', 'Cucumber', 'Onion', 'Spinach', 'Chives', 'Marigold'];

async function brushLabels(page) {
  await page.getByRole('button', { name: /^Edit bed$/ }).first().click();
  await page.waitForTimeout(300);
  return (await page.locator('[role="toolbar"][aria-label="Bed edit tools"] button').allInnerTexts())
    .map((text) => text.split('\n').pop().trim());
}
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
    // Only the first cell is dated, so erase/undo can check plantedAt without
    // tripping Painting's pre-existing stamp on undated cells.
    ...(i === 0 ? { plantedAt: '2026-04-01T12:00:00.000Z', plantedWeek: 14 } : {}),
  })),
  events: [],
  lastEdited: '2026-12-01T00:00:00.000Z',
  ruleVersion: null,
  seasonStart: 'standard',
};

const CATALOG_PATTERN = '**/specs/CROP_SCORING_DATA.json';
const isCatalogUrl = (url) => /\/specs\/CROP_SCORING_DATA\.json(?:[?#]|$)/.test(url);
const isFontUrl = (url) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url);

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));

async function open(path, { blockCatalog = false, viewport = { width: 1280, height: 900 } } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport });
  await context.addInitScript((bed) => {
    if (sessionStorage.getItem('crop-id-compat-seeded')) return;
    localStorage.clear();
    localStorage.setItem(`gos.bed.${bed.id}`, JSON.stringify(bed));
    localStorage.setItem('gos.activeBed', bed.id);
    sessionStorage.setItem('crop-id-compat-seeded', '1');
  }, fixtureBed);
  if (blockCatalog) await context.route(CATALOG_PATTERN, (route) => route.abort('failed'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const url = msg.location()?.url ?? '';
    // Only the request this test aborts on purpose, and offline Google Fonts,
    // may log a failed load. Any other failed resource stays a failure.
    if (blockCatalog && isCatalogUrl(url) && /ERR_FAILED/.test(msg.text())) return;
    if (isFontUrl(url)) return;
    errors.push(`console: ${msg.text()} ${url}`);
  });
  await page.goto(`${baseUrl}/${path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  return { context, page, errors };
}

async function storedPainted(page) {
  return page.evaluate((id) => {
    const bed = JSON.parse(localStorage.getItem(`gos.bed.${id}`) || 'null');
    return bed ? bed.painted : null;
  }, fixtureBed.id);
}

async function storedCropIds(page) {
  const painted = await storedPainted(page);
  return painted ? painted.map((p) => p.cropId) : null;
}

try {
  // 1. Planner, spec catalog unreachable, no cached catalog.
  {
    const { context, page, errors } = await open('garden-planner-v5.html', { blockCatalog: true });
    const text = await page.locator('body').innerText();
    assert.match(text, /fallback catalog/i, 'planner must be exercising the fallback catalog');
    assert.doesNotMatch(text, /Unknown crop \(/, `planner fallback must resolve every fixture crop ID, saw: ${(text.match(/Unknown crop[^\n]*/) || [''])[0]}`);
    assert.deepEqual(await storedCropIds(page), ids, 'planner must not rewrite stored crop IDs');
    // Fixture bed[0] is cherry_tom, so Edit bed starts with a spec-ID brush; main
    // threw "Cannot read properties of null (reading 'name')" here.
    const labels = await brushLabels(page);
    for (const name of ALIASED_FALLBACK_NAMES) {
      assert.ok(labels.filter((label) => label === name).length <= 1, `offline brush must not list ${name} twice, got ${JSON.stringify(labels)}`);
    }
    assert.equal(labels.filter((label) => label === 'Lettuce').length, 3, 'offline brush keeps main\'s three Lettuce entries (held duplicate cleanup) and adds none');
    assert.deepEqual(errors, [], 'planner fallback must load and open Edit bed without page errors');
    await context.close();
  }

  // Planner with the catalog still resolves everything (no regression on the normal path).
  {
    const { context, page, errors } = await open('garden-planner-v5.html');
    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /fallback catalog/i);
    assert.doesNotMatch(text, /Unknown crop \(/);
    const cachedOrder = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('gos.cropCatalog.v1')).crops));
    const specOrder = (list) => list.filter((id) => specIds.includes(id) && !FALLBACK_NATIVE_SPEC_IDS.has(id));
    assert.deepEqual(specOrder(cachedOrder), specOrder(specIds), 'online catalog must keep spec IDs in spec-file order');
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
    const snapshot = (await storedPainted(page)).find((p) => p.cropId === 'cherry_tom');
    assert.equal(snapshot.cropIcon, 'CH', 'painting must keep the saved icon for a crop ID it does not list');
    assert.equal(snapshot.cropColor, '#336699', 'painting must keep the saved color for a crop ID it does not list');
    assert.deepEqual(errors, [], 'painting must load without page errors');

    // 3a. Desktop Details card on a listed crop and on a crop ID Painting does not list.
    await page.getByRole('button', { name: /^Details$/ }).first().click();
    const card = page.locator('.v5-inspect-card');
    await page.locator(`[data-cell="1-1"]`).first().click(); // ids[5] = tom (listed)
    await page.waitForTimeout(300);
    assert.match(await card.innerText(), /Tomato - Nightshade - full sun - 75d to maturity/, 'listed crops keep their full Details line');
    await page.keyboard.press('Escape');
    await page.locator('[data-cell="0-0"]').first().click();
    await page.waitForTimeout(300);
    assert.deepEqual(errors, [], 'Details on an unlisted crop must not throw');
    const cardText = await card.innerText({ timeout: 5000 });
    assert.match(cardText, /Fixture cherry_tom/, 'Details card must name the unlisted crop from its snapshot');
    assert.doesNotMatch(cardText, /undefined/, 'Details card must not print undefined fields');
    assert.ok(await page.locator('[data-cell]').count() > 0, 'painting must stay mounted after Details on an unlisted crop');
    assert.deepEqual(errors, [], 'Details on an unlisted crop must not throw');
    assert.deepEqual(await storedCropIds(page), ids, 'Details must not rewrite stored crop IDs');
    await context.close();
  }

  // 3c. Erase then Undo on a crop ID Painting does not list restores the cell
  //     with its ID and saved snapshot fields intact.
  {
    const { context, page, errors } = await open('garden-painting.html');
    const original = (await storedPainted(page)).find((p) => p.cell === 'r0c0');
    await page.getByRole('button', { name: /^Erase$/i }).first().click();
    await page.locator('[data-cell="0-0"]').first().click();
    await page.waitForTimeout(1000);
    assert.ok(!(await storedPainted(page)).some((p) => p.cell === 'r0c0'), 'erase must remove the unlisted crop cell');
    await page.getByRole('button', { name: /Undo/i }).first().click();
    await page.waitForTimeout(1000);
    const restored = (await storedPainted(page)).find((p) => p.cell === 'r0c0');
    for (const key of ['cropId', 'cropName', 'cropIcon', 'cropColor', 'plantedAt']) {
      assert.equal(restored?.[key], original[key], `undo must restore ${key} of the unlisted crop`);
    }
    assert.deepEqual(errors, [], 'erase and undo must not throw');
    await context.close();
  }

  // 3b. Phone Details sheet on a crop ID Painting does not list.
  {
    const { context, page, errors } = await open('garden-painting.html', { viewport: { width: 390, height: 844 } });
    await page.getByRole('button', { name: /^Details$/ }).first().click();
    await page.locator('[data-cell="0-0"]').first().click();
    await page.waitForTimeout(500);
    const sheets = await page.locator('[role="dialog"]').allInnerTexts();
    assert.ok(sheets.some((text) => /Fixture cherry_tom/.test(text)), 'phone Details sheet must open on the unlisted crop');
    assert.ok(await page.locator('[data-cell]').count() > 0, 'painting must stay mounted after the phone Details sheet');
    assert.deepEqual(errors, [], 'phone Details on an unlisted crop must not throw');
    assert.deepEqual(await storedCropIds(page), ids);
    await context.close();
  }

  console.log(JSON.stringify({ ok: true, cropIds: ids.length, surfaces: ['planner-fallback', 'planner-catalog', 'painting', 'painting-details-desktop', 'painting-erase-undo', 'painting-details-phone'] }));
} finally {
  await browser.close();
}
