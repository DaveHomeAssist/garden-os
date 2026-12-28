// File and folder names picked in the sprite viewer must show as text, never as markup.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';

const playwrightSpecifier = process.env.PLAYWRIGHT_IMPORT_PATH
  ? pathToFileURL(process.env.PLAYWRIGHT_IMPORT_PATH).href
  : 'playwright';
const { chromium } = await import(playwrightSpecifier);
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173';

const NAME = `"><img src=x onerror="window.__ran='name'"> & 'leaf'.png`;
const FOLDER = `art"><img src=x onerror="window.__ran='folder'"><b>bold<`;
const PLAIN = 'grow-tomato.png';

const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));
try {
  const page = await browser.newPage();
  await page.goto(`${BASE_URL}/garden-os-sprite-viewer.html`, { waitUntil: 'load' });
  await page.evaluate(async ({ name, folder, plain }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const files = [[folder, name], ['sprites', plain]].map(([dir, fileName]) => {
      const file = new File([blob], fileName, { type: 'image/png' });
      Object.defineProperty(file, 'webkitRelativePath', { value: `${dir}/${fileName}` });
      return file;
    });
    const input = document.getElementById('folder-input');
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { name: NAME, folder: FOLDER, plain: PLAIN });
  await page.waitForFunction(() => /Loaded 2 image files/.test(document.body.textContent));

  const read = () => page.evaluate(() => {
    const cards = [...document.querySelectorAll('.asset-card')];
    return {
      ran: window.__ran ?? null,
      injected: document.querySelectorAll('img[src="x"], .asset-card b, .asset-path img').length,
      names: cards.map((card) => card.querySelector('.asset-name')?.textContent),
      alts: cards.map((card) => card.querySelector('.asset-thumb img')?.alt),
      paths: cards.map((card) => card.querySelector('.asset-path')?.textContent),
      folders: [...document.querySelectorAll('#folder-select option')].map((option) => option.value),
      meta: [...document.querySelectorAll('#meta-list dd')].map((dd) => dd.textContent),
    };
  });

  const card = (index) => page.locator('.asset-card').nth(index);
  await page.waitForTimeout(300); // let any injected image fail to load
  let view = await read();
  assert.equal(view.ran, null, `a ${view.ran} name ran as script`);
  assert.equal(view.injected, 0, 'a name was parsed as HTML');
  const hostile = view.names.indexOf(NAME);
  assert.ok(hostile >= 0, 'the file name must show exactly as written');
  assert.equal(view.alts[hostile], NAME);
  assert.equal(view.paths[hostile], `${FOLDER}/${NAME}`);
  assert.ok(view.folders.includes(FOLDER), 'the folder filter must keep the exact folder name');

  // Selecting and filtering still work for both ordinary and unusual names.
  await card(view.names.indexOf(PLAIN)).click();
  assert.equal((await read()).meta[0], `sprites/${PLAIN}`);
  await card(hostile).click();
  view = await read();
  assert.equal(view.meta[0], `${FOLDER}/${NAME}`);
  assert.equal(view.meta[1], FOLDER);
  await page.locator('#folder-select').selectOption(FOLDER);
  view = await read();
  assert.deepEqual(view.names, [NAME]);
  assert.equal(view.ran, null);
  console.log('Sprite viewer metadata regression passed.');
} finally {
  await browser.close();
}
