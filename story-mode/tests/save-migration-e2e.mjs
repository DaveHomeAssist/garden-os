// One browser check: a legacy story save and a legacy Free Play save both continue.
// Usage (from story-mode/):
//   npx vite --port 4319 --strictPort
//   GOS_URL=http://127.0.0.1:4319/garden-os/story-mode/ node tests/save-migration-e2e.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const URL = process.env.GOS_URL || 'http://localhost:4319/garden-os/story-mode/';

function cells(cropId, index) {
  const grid = Array.from({ length: 32 }, () => ({ cropId: null }));
  grid[index].cropId = cropId;
  return { cells: grid, cols: 8, rows: 4 };
}

const storyCampaign = {
  version: 11,
  currentChapter: 4,
  currentSeason: 'summer',
  sandbox: false,
  worldState: { currentZone: 'player_plot', visitedZones: ['player_plot'] },
};
const storySeason = {
  chapter: 4,
  season: 'summer',
  phase: 'PLANNING',
  grid: cells('basil', 0),
};
const freeplayCampaign = {
  version: 11,
  sandbox: true,
  currentChapter: 99,
  currentSeason: 'spring',
  worldState: { currentZone: 'player_plot', visitedZones: ['player_plot'] },
};
const freeplaySeason = {
  chapter: 99,
  season: 'spring',
  phase: 'PLANNING',
  grid: cells('lettuce', 2),
};

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const storyPage = await browser.newPage({ viewport: { width: 960, height: 700 } });
  await storyPage.addInitScript(({ campaign, season }) => {
    localStorage.clear();
    localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(campaign));
    localStorage.setItem('gos-story-slot-0-season', JSON.stringify(season));
  }, { campaign: storyCampaign, season: storySeason });
  await storyPage.goto(URL);
  await storyPage.locator('[data-slot="0"] [data-action="continue"]').click();
  await storyPage.waitForFunction(() => typeof window.render_game_to_text === 'function', null, { timeout: 90000 });
  const story = JSON.parse(await storyPage.evaluate(() => window.render_game_to_text()));
  assert.equal(story.chapter, 4);
  assert.equal(story.season, 'summer');
  assert.equal(story.plantedCells.some((cell) => cell.cropId === 'basil'), true);
  assert.match(await storyPage.locator('#hud-chapter').innerText(), /ch 4/i);
  console.log('ok - legacy story save continues at chapter 4 with basil');

  const sandboxPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await sandboxPage.addInitScript(({ campaign, season }) => {
    localStorage.clear();
    localStorage.setItem('gos-freeplay-campaign', JSON.stringify(campaign));
    localStorage.setItem('gos-freeplay-season', JSON.stringify(season));
  }, { campaign: freeplayCampaign, season: freeplaySeason });
  await sandboxPage.goto(URL);
  const mark = sandboxPage.locator('.title-mark');
  await mark.waitFor({ state: 'visible' });
  const box = await mark.boundingBox();
  assert.ok(box && box.width > 20 && box.height > 20, 'title logo is visible at phone width');
  await sandboxPage.locator('[data-slot="freeplay"] [data-action="continue"]').click();
  await sandboxPage.waitForFunction(() => typeof window.render_game_to_text === 'function', null, { timeout: 90000 });
  const sandbox = JSON.parse(await sandboxPage.evaluate(() => window.render_game_to_text()));
  assert.equal(sandbox.chapter, 99);
  assert.equal(sandbox.plantedCells.some((cell) => cell.cropId === 'lettuce'), true);
  assert.match(await sandboxPage.locator('#hud-chapter').innerText(), /free play/i);
  console.log('ok - legacy freeplay save continues as Sandbox with lettuce');
} finally {
  await browser.close();
}
