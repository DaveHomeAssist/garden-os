import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';
import { defaultScreenshotLanes, scaledTimeout, slowGpu, waitForRenderedFrames, waitScale } from './slow-gpu.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const storyModeDir = join(repoRoot, 'story-mode');
const localPlaywrightPath = join(storyModeDir, 'node_modules', 'playwright', 'index.mjs');
const localVitePath = join(storyModeDir, 'node_modules', 'vite', 'dist', 'node', 'index.js');
const playwrightSpecifier = process.env.PLAYWRIGHT_IMPORT_PATH
  ? pathToFileURL(process.env.PLAYWRIGHT_IMPORT_PATH).href
  : pathToFileURL(localPlaywrightPath).href;
const { chromium } = await import(playwrightSpecifier);

const outputDir = process.env.GOS_SCREENSHOT_OUTPUT_DIR
  || join(tmpdir(), `garden-os-story-screens-${Date.now()}`);
const timeoutMs = Number(process.env.GOS_SCREENSHOT_TIMEOUT_MS ?? scaledTimeout(600000));
const hardTimeout = setTimeout(() => {
  console.error(`Story Mode screenshot regression timed out after ${timeoutMs}ms.`);
  process.exit(124);
}, timeoutMs);
hardTimeout.unref?.();

// Per-section wall-clock laps, so a slow CI run shows where the time went.
const runStartedAt = Date.now();
let lapStartedAt = runStartedAt;
function lap(label) {
  const now = Date.now();
  console.log(`[screens] ${label}: ${((now - lapStartedAt) / 1000).toFixed(1)}s (total ${((now - runStartedAt) / 1000).toFixed(1)}s)`);
  lapStartedAt = now;
}

// Chrome can answer Page.captureScreenshot with "Unable to capture screenshot"
// when the GPU process is too busy to hand back a frame (seen once on the
// shared runner). That is a capture hiccup, not a visual failure: try again.
// A page.screenshot() also fails with "Timeout 30000ms exceeded" when the
// software-rendered WebGL scene on a busy shared runner cannot hand back a
// frame within Playwright's default 30 s (the season fall check on Windows,
// Tests run 49531096034 attempt 1; desktop play + event on PR #134). Same
// capture hiccup, so give each capture more time and retry a timed-out one
// once. CSS animations are pinned to a fixed state so a retry matches.
const captureTimeoutMs = Number(process.env.GOS_SCREENSHOT_CAPTURE_TIMEOUT_MS ?? scaledTimeout(90000));
async function capture(page, options) {
  const shotOptions = { animations: 'disabled', timeout: captureTimeoutMs, ...options };
  let timedOutRetries = 0;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await page.screenshot(shotOptions);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const busy = /Unable to capture screenshot/.test(message);
      const timedOut = error?.name === 'TimeoutError' && /page\.screenshot: Timeout/.test(message);
      if (timedOut) timedOutRetries += 1;
      if (attempt >= 3 || !(busy || timedOut) || (timedOut && timedOutRetries > 1)) throw error;
      console.warn(`[screens] screenshot retry ${attempt} (${options?.path ?? ''}): ${message}`);
      await page.waitForTimeout(500 * attempt);
    }
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function getOpenPort() {
  const server = createServer();
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  await new Promise((resolveClose) => server.close(resolveClose));
  assert(address && typeof address !== 'string', 'Could not allocate a local Vite port.');
  return address.port;
}

async function startDevServer(port) {
  const { createServer: createViteServer } = await import(pathToFileURL(localVitePath).href);
  const vite = await createViteServer({
    root: storyModeDir,
    configFile: join(storyModeDir, 'vite.config.js'),
    logLevel: 'error',
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
    },
  });
  await vite.listen();
  return {
    stop: () => vite.close(),
  };
}

async function waitForServer(url) {
  const startedAt = Date.now();
  let lastError = '';
  while (Date.now() - startedAt < 45000) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 350));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

async function waitForCanvasPaint(page) {
  await page.waitForSelector('#viewport canvas', { timeout: scaledTimeout(180000) });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#viewport canvas');
    if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
    const probe = document.createElement('canvas');
    probe.width = 64;
    probe.height = 64;
    const context = probe.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    context.drawImage(canvas, 0, 0, probe.width, probe.height);
    const pixels = context.getImageData(0, 0, probe.width, probe.height).data;
    let lit = 0;
    let varied = 0;
    for (let index = 0; index < pixels.length; index += 16) {
      const r = pixels[index];
      const g = pixels[index + 1];
      const b = pixels[index + 2];
      if (r + g + b > 30) lit += 1;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 8) varied += 1;
    }
    return lit > 120 && varied > 40;
  }, null, { timeout: scaledTimeout(180000) });
}

async function waitForReadableCanvas(page, { minAverage = 28, minLit = 220 } = {}) {
  await page.waitForFunction(({ minAverage: minAvg, minLit: litFloor }) => {
    const canvas = document.querySelector('#viewport canvas');
    if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
    const probe = document.createElement('canvas');
    probe.width = 64;
    probe.height = 64;
    const context = probe.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    context.drawImage(canvas, 0, 0, probe.width, probe.height);
    const pixels = context.getImageData(0, 0, probe.width, probe.height).data;
    let lit = 0;
    let varied = 0;
    let total = 0;
    let samples = 0;
    for (let index = 0; index < pixels.length; index += 16) {
      const r = pixels[index];
      const g = pixels[index + 1];
      const b = pixels[index + 2];
      const brightness = (r + g + b) / 3;
      total += brightness;
      samples += 1;
      if (brightness > 22) lit += 1;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 8) varied += 1;
    }
    return (total / Math.max(samples, 1)) >= minAvg && lit >= litFloor && varied > 60;
  }, { minAverage, minLit }, { timeout: scaledTimeout(60000) });
}

async function readDialogueIdentity(page) {
  try {
    return await page.evaluate(() => {
      const panel = document.querySelector('.dp-panel.dp-panel--visible');
      const portrait = document.querySelector('.dp-portrait');
      const strip = document.querySelector('.dp-cast-strip');
      const tokens = [...document.querySelectorAll('.dp-cast-token')].map((token) => ({
        speaker: token.getAttribute('data-speaker'),
        portrait: token.getAttribute('data-portrait'),
        emotion: token.getAttribute('data-emotion'),
        active: token.getAttribute('data-active') === 'true',
      }));
      const active = tokens.filter((token) => token.active);
      const stripRect = strip?.getBoundingClientRect();
      return {
        visible: Boolean(panel),
        speaker: panel?.getAttribute('data-speaker') ?? '',
        portrait: portrait?.getAttribute('data-portrait') ?? '',
        portraitEmotion: portrait?.getAttribute('data-emotion') ?? '',
        portraitAssetState: portrait?.getAttribute('data-asset-state') ?? '',
        castCount: tokens.length,
        castSpeakers: tokens.map((token) => token.speaker),
        activeCount: active.length,
        activeSpeaker: active[0]?.speaker ?? '',
        activeEmotion: active[0]?.emotion ?? '',
        stripWidth: stripRect?.width ?? 0,
        stripBottom: stripRect?.bottom ?? 0,
        viewportHeight: window.innerHeight,
      };
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/Execution context was destroyed|Cannot find context/.test(message)) {
      throw error;
    }
    return {
      visible: false,
      speaker: '',
      portrait: '',
      portraitEmotion: '',
      portraitAssetState: '',
      castCount: 0,
      castSpeakers: [],
      activeCount: 0,
      activeSpeaker: '',
      activeEmotion: '',
      stripWidth: 0,
      stripBottom: 0,
      viewportHeight: 0,
    };
  }
}

async function waitForCharacterDialogue(page) {
  const coreCast = new Set(['garden_gurl', 'onion_man', 'vegeman', 'critters']);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const identity = await readDialogueIdentity(page);
    if (identity.visible && coreCast.has(identity.activeSpeaker)) return identity;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(scaledTimeout(250));
  }
  const identity = await readDialogueIdentity(page);
  throw new Error(`Timed out waiting for active cast portrait. Last identity: ${JSON.stringify(identity)}`);
}

async function assertDialogueIdentity(page) {
  const identity = await waitForCharacterDialogue(page);
  assert(identity.castCount === 4, `Expected 4 core cast tokens, got ${identity.castCount}.`);
  assert(
    ['garden_gurl', 'onion_man', 'vegeman', 'critters'].every((speaker) => identity.castSpeakers.includes(speaker)),
    `Core cast strip missing expected speakers: ${identity.castSpeakers.join(', ')}.`,
  );
  assert(identity.activeCount === 1, `Expected one active cast token, got ${identity.activeCount}.`);
  assert(identity.activeSpeaker === identity.speaker, `Active strip speaker ${identity.activeSpeaker} does not match panel speaker ${identity.speaker}.`);
  assert(identity.portrait === identity.activeSpeaker, `Portrait ${identity.portrait} does not match active speaker ${identity.activeSpeaker}.`);
  assert(identity.portraitEmotion === identity.activeEmotion, `Portrait emotion ${identity.portraitEmotion} does not match strip emotion ${identity.activeEmotion}.`);
  assert(['css-fallback', 'asset'].includes(identity.portraitAssetState), `Unexpected portrait asset state ${identity.portraitAssetState}.`);
  assert(identity.stripWidth > 40, `Cast strip width too small: ${identity.stripWidth}.`);
  assert(identity.stripBottom <= identity.viewportHeight + 2, 'Cast strip extends beyond the viewport.');
}

function makeCell(cropId = null) {
  return {
    cropId,
    protected: false,
    mulched: false,
    damageState: null,
    carryForwardType: null,
    eventModifier: 0,
    interventionBonus: 0,
    soilFatigue: 0,
    lastWateredAt: null,
  };
}

function makeSeededAccentSave() {
  const cropIds = [
    'lettuce',
    'spinach',
    'arugula',
    'radish',
    'basil',
    'marigold',
    'cherry_tom',
    'carrot',
    'onion',
    'bush_beans',
    'peas',
  ];
  const cells = Array.from({ length: 32 }, (_, index) => makeCell(cropIds[index] ?? null));
  const timestamp = '2026-07-03T12:00:00.000Z';
  return {
    campaign: {
      version: 8,
      createdAt: timestamp,
      updatedAt: timestamp,
      currentChapter: 1,
      currentSeason: 'spring',
      cropsUnlocked: cropIds,
      worldState: {
        currentZone: 'player_plot',
        visitedZones: ['player_plot'],
        lastSpawnPoint: null,
        forageState: { cooldowns: {}, history: {} },
      },
      gameMode: 'story',
    },
    season: {
      chapter: 1,
      season: 'spring',
      month: 1,
      phase: 'MID_SEASON',
      beatIndex: 1,
      gridCols: 8,
      gridRows: 4,
      grid: { cells, cols: 8, rows: 4 },
      interventionTokens: 3,
      eventsDrawn: [],
      eventTitles: [],
      eventActive: null,
      interventionChosen: null,
      harvestResult: null,
      winterReviewSeen: true,
    },
  };
}

function makeSeasonalPlaceSave(season) {
  const timestamp = '2026-07-03T12:00:00.000Z';
  const cells = Array.from({ length: 32 }, () => makeCell(null));
  const phase = {
    spring: 'EARLY_SEASON',
    summer: 'MID_SEASON',
    fall: 'MID_SEASON',
    winter: 'MID_SEASON',
  }[season] ?? 'EARLY_SEASON';
  return {
    campaign: {
      version: 8,
      createdAt: timestamp,
      updatedAt: timestamp,
      currentChapter: 2,
      currentSeason: season,
      cropsUnlocked: ['lettuce', 'spinach', 'arugula', 'radish', 'basil', 'marigold'],
      worldState: {
        currentZone: 'player_plot',
        visitedZones: ['player_plot'],
        lastSpawnPoint: null,
        forageState: { cooldowns: {}, history: {} },
      },
      gameMode: 'story',
    },
    season: {
      chapter: 2,
      season,
      month: { spring: 3, summer: 7, fall: 10, winter: 1 }[season] ?? 3,
      phase,
      beatIndex: phase === 'EARLY_SEASON' ? 0 : 1,
      gridCols: 8,
      gridRows: 4,
      grid: { cells, cols: 8, rows: 4 },
      interventionTokens: 3,
      eventsDrawn: [],
      eventTitles: [],
      eventActive: null,
      interventionChosen: null,
      harvestResult: null,
      winterReviewSeen: true,
    },
  };
}

function makeCritterEventSave() {
  const timestamp = '2026-07-03T12:00:00.000Z';
  const cells = Array.from({ length: 32 }, () => makeCell(null));
  const eventActive = {
    id: 'critter-alley-cat-patrol',
    title: 'Alley Cat Patrol',
    category: 'critter',
    valence: 'neutral',
    description: 'The alley cat threads the fence line and tests the edge of the bed.',
    mechanicalEffect: {
      modifier: -0.2,
      target: { type: 'random_cells', maxCells: 2, filter: 'planted' },
      duration: 'current_beat',
    },
  };
  return {
    campaign: {
      version: 8,
      createdAt: timestamp,
      updatedAt: timestamp,
      currentChapter: 2,
      currentSeason: 'summer',
      cropsUnlocked: ['lettuce', 'spinach', 'arugula', 'radish', 'basil', 'marigold'],
      seenCutsceneIds: ['ch2-intro'],
      worldState: {
        currentZone: 'player_plot',
        visitedZones: ['player_plot'],
        lastSpawnPoint: null,
        forageState: { cooldowns: {}, history: {} },
      },
      gameMode: 'story',
    },
    season: {
      chapter: 2,
      season: 'summer',
      month: 7,
      phase: 'MID_SEASON',
      beatIndex: 1,
      gridCols: 8,
      gridRows: 4,
      grid: { cells, cols: 8, rows: 4 },
      interventionTokens: 3,
      eventsDrawn: [eventActive.id],
      eventTitles: [eventActive.title],
      eventActive,
      interventionChosen: 'observe',
      harvestResult: null,
      winterReviewSeen: true,
    },
  };
}

function makeBirdCritterEventSave() {
  const timestamp = '2026-07-03T12:00:00.000Z';
  const cells = Array.from({ length: 32 }, () => makeCell(null));
  const eventActive = {
    id: 'critter-fence-sparrow-watch',
    title: 'Fence Sparrow Watch',
    category: 'critter',
    valence: 'neutral',
    description: 'A sparrow keeps watch from the yard edge over the July bed.',
    mechanicalEffect: {
      modifier: 0.1,
      target: { type: 'all_cells', filter: 'planted' },
      duration: 'current_beat',
    },
  };
  return {
    campaign: {
      version: 8,
      createdAt: timestamp,
      updatedAt: timestamp,
      currentChapter: 2,
      currentSeason: 'summer',
      cropsUnlocked: ['lettuce', 'spinach', 'arugula', 'radish', 'basil', 'marigold'],
      seenCutsceneIds: ['ch2-intro'],
      worldState: {
        currentZone: 'player_plot',
        visitedZones: ['player_plot'],
        lastSpawnPoint: null,
        forageState: { cooldowns: {}, history: {} },
      },
      gameMode: 'story',
    },
    season: {
      chapter: 2,
      season: 'summer',
      month: 7,
      phase: 'MID_SEASON',
      beatIndex: 1,
      gridCols: 8,
      gridRows: 4,
      grid: { cells, cols: 8, rows: 4 },
      interventionTokens: 3,
      eventsDrawn: [eventActive.id],
      eventTitles: [eventActive.title],
      eventActive,
      interventionChosen: 'observe',
      harvestResult: null,
      winterReviewSeen: true,
    },
  };
}

function makeHarvestRewardResult() {
  const factors = {
    sunFit: 4.7,
    supportFit: 4.1,
    shadeFit: 4.4,
    accessFit: 4.8,
    seasonFit: 5,
    adjacency: 1.2,
  };
  const cropIds = ['cherry_tom', 'basil', 'pepper', 'onion', 'carrot', 'lettuce', 'radish', 'chives'];
  return {
    score: 92,
    grade: 'A+',
    occupiedCount: cropIds.length,
    yieldList: cropIds,
    recipeMatches: ['moms_sauce', 'garden_salad'],
    details: {
      cellAvg: 8.9,
      fillRatio: cropIds.length / 32,
      fillPenalty: 0.75,
      diversityBonus: 0.7,
      recipeBonus: 0.4,
      tallPenalty: 0,
      trellisPenalty: 0,
      uniqueCrops: cropIds.length,
    },
    cellScores: cropIds.map((cropId, cellIndex) => ({
      cellIndex,
      cropId,
      total: 8.9,
      factors,
    })),
  };
}

async function readVisualDebug(page) {
  return page.evaluate(() => window.gardenOS?.getVisualDebug?.() ?? null);
}

async function seedAndStartAccentRun(page, baseUrl) {
  const seed = makeSeededAccentSave();
  await page.addInitScript((save) => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
    localStorage.setItem('gos-story-active-slot', '0');
    localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(save.campaign));
    localStorage.setItem('gos-story-slot-0-season', JSON.stringify(save.season));
  }, seed);
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: scaledTimeout(60000) });
  await page.locator('[data-action="continue"][data-slot="0"]').click();
  await page.waitForFunction(() => window.gardenOS?.render_game_to_text, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await page.waitForFunction(() => {
    const debug = window.gardenOS?.getVisualDebug?.();
    return debug?.cropAccents?.spriteAssetsReady && debug.cropAccents.count >= 8;
  }, null, { timeout: scaledTimeout(60000) });
}

async function seedAndStartSeasonalPlaceRun(page, baseUrl, season) {
  const seed = makeSeasonalPlaceSave(season);
  await page.addInitScript((save) => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
    localStorage.setItem('gos-story-active-slot', '0');
    localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(save.campaign));
    localStorage.setItem('gos-story-slot-0-season', JSON.stringify(save.season));
  }, seed);
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: scaledTimeout(60000) });
  await page.locator('[data-action="continue"][data-slot="0"]').click();
  await page.waitForFunction(() => window.gardenOS?.render_game_to_text, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await page.waitForFunction((expectedSeason) => {
    const debug = window.gardenOS?.getVisualDebug?.();
    return debug?.seasonalAtmosphere?.season === expectedSeason;
  }, season, { timeout: scaledTimeout(60000) });
  await captureDialogueThenDismiss(page);
  await waitForCanvasPaint(page);
  if (season === 'summer') {
    await waitForReadableCanvas(page);
  }
  await waitForRenderedFrames(page, 4);
}

async function seedAndStartCritterRun(page, baseUrl) {
  const seed = makeCritterEventSave();
  await page.addInitScript((save) => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
    localStorage.setItem('gos-story-active-slot', '0');
    localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(save.campaign));
    localStorage.setItem('gos-story-slot-0-season', JSON.stringify(save.season));
  }, seed);
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: scaledTimeout(60000) });
  await page.locator('[data-action="continue"][data-slot="0"]').click();
  await page.waitForFunction(() => window.gardenOS?.render_game_to_text, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await captureDialogueThenDismiss(page);
  await page.waitForFunction(() => {
    const debug = window.gardenOS?.getVisualDebug?.();
    return debug?.creatureCompanions?.companions?.alleyCat?.visible === true;
  }, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await waitForRenderedFrames(page, 2);
}

async function seedAndStartBirdCritterRun(page, baseUrl) {
  const seed = makeBirdCritterEventSave();
  await page.addInitScript((save) => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
    localStorage.setItem('gos-story-active-slot', '0');
    localStorage.setItem('gos-story-slot-0-campaign', JSON.stringify(save.campaign));
    localStorage.setItem('gos-story-slot-0-season', JSON.stringify(save.season));
  }, seed);
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: scaledTimeout(60000) });
  await page.locator('[data-action="continue"][data-slot="0"]').click();
  await page.waitForFunction(() => window.gardenOS?.render_game_to_text, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await captureDialogueThenDismiss(page);
  await page.waitForFunction(() => {
    const debug = window.gardenOS?.getVisualDebug?.();
    return debug?.creatureCompanions?.activeEvent?.title === 'Fence Sparrow Watch';
  }, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await waitForRenderedFrames(page, 2);
}

async function assertCropAccentLayer(page) {
  const debug = await readVisualDebug(page);
  const priorityCropIds = ['cherry_tom', 'carrot', 'onion', 'bush_beans', 'peas'];
  assert(debug, 'Expected visual debug state.');
  assert(debug.cropMeshCount >= 11, `Expected procedural crop meshes, got ${debug.cropMeshCount}.`);
  assert(debug.cropAccents.spriteAssetsReady, 'Expected crop sprite assets to be ready.');
  assert(debug.cropAccents.lastSync.phase === 'MID_SEASON', `Expected MID_SEASON accent sync, got ${debug.cropAccents.lastSync.phase}.`);
  assert(debug.cropAccents.lastSync.stage === 2, `Expected growing stage index 2, got ${debug.cropAccents.lastSync.stage}.`);
  assert(!debug.cropAccents.lastSync.suppressedByPlanner, 'Story crop accents should not be planner-suppressed.');
  assert(debug.cropAccents.count >= 11, `Expected at least 11 crop accents, got ${debug.cropAccents.count}.`);
  priorityCropIds.forEach((cropId) => {
    assert(
      debug.cropAccents.accents.some((accent) => accent.cropId === cropId),
      `Expected a loaded crop accent for ${cropId}.`,
    );
  });
  assert(
    debug.cropAccents.accents.every((accent) => accent.accentType === 'growth-billboard' && accent.opacity > 0.3 && accent.scale >= 0.3),
    `Unexpected crop accent tuning: ${JSON.stringify(debug.cropAccents.accents.slice(0, 3))}`,
  );
}

async function assertCritterCompanionLayer(page) {
  const debug = await readVisualDebug(page);
  assert(debug, 'Expected visual debug state.');
  const critters = debug.creatureCompanions;
  assert(critters?.activeEvent?.category === 'critter', `Expected critter active event, got ${critters?.activeEvent?.category}.`);
  assert(critters.activeEvent.title === 'Alley Cat Patrol', `Expected alley cat event title, got ${critters.activeEvent.title}.`);
  assert(critters.companions.alleyCat.visible, 'Expected alley cat companion to be visible.');
  assert(critters.companions.alleyCat.count >= 6, `Expected detailed alley cat mesh, got ${critters.companions.alleyCat.count} parts.`);
  assert(critters.visibleCompanionNames.includes('alleyCat'), `Expected alleyCat in visible companions, got ${critters.visibleCompanionNames.join(', ')}.`);
  assert(!critters.companions.neighborGift.visible, 'Neighbor gift should not show for a critter event.');
}

async function assertBirdCritterCompanionLayer(page) {
  const debug = await readVisualDebug(page);
  assert(debug, 'Expected visual debug state.');
  const critters = debug.creatureCompanions;
  assert(critters?.activeEvent?.category === 'critter', `Expected critter active event, got ${critters?.activeEvent?.category}.`);
  assert(critters.activeEvent.title === 'Fence Sparrow Watch', `Expected sparrow event title, got ${critters.activeEvent.title}.`);
  assert(!critters.companions.trellisBird.visible, 'Removed bed trellis bird companion should stay hidden.');
  assert(critters.companions.trellisBird.count === 0, `Expected no trellis bird mesh, got ${critters.companions.trellisBird.count} parts.`);
  assert(!critters.visibleCompanionNames.includes('trellisBird'), `Unexpected trellisBird in visible companions: ${critters.visibleCompanionNames.join(', ')}.`);
  assert(!critters.companions.alleyCat.visible, 'Alley cat should not show for a sparrow event.');
}

function assertLayerVisible(debug, layerName) {
  const layer = debug.seasonalAtmosphere.layers[layerName];
  assert(layer, `Missing seasonal layer ${layerName}.`);
  assert(layer.visible, `Expected ${layerName} to be visible.`);
  assert(layer.count > 0, `Expected ${layerName} to have visible objects.`);
}

async function assertSeasonalPlaceLayer(page, season) {
  const debug = await readVisualDebug(page);
  assert(debug, 'Expected visual debug state.');
  assert(debug.seasonalAtmosphere?.season === season, `Expected ${season} atmosphere, got ${debug.seasonalAtmosphere?.season}.`);
  assert(debug.seasonalAtmosphere.placeCueCount >= 2, `Expected at least 2 Philly place cues, got ${debug.seasonalAtmosphere.placeCueCount}.`);
  ['phillies-pennant', 'rowhouse-siding'].forEach((cue) => {
    assert(debug.seasonalAtmosphere.placeCues.includes(cue), `Missing Philly place cue ${cue}.`);
  });
  [
    'back-alley-strip',
    'blue-milk-crate-alley',
    'july-weed-cracks',
    'philly-alley-utility-tag',
    'philly-party-wall-brick',
    'rain-barrel',
    'rowhome-mortar-repair',
    'window-ac-unit',
  ].forEach((cue) => {
    assert(!debug.seasonalAtmosphere.placeCues.includes(cue), `Fence-read house-edge cue should stay removed: ${cue}.`);
  });
  const appOverlay = await page.evaluate(() => {
    const app = document.querySelector('#app');
    if (!app) return { display: '', backgroundImage: '' };
    const after = getComputedStyle(app, '::after');
    return {
      display: after.display,
      backgroundImage: after.backgroundImage,
    };
  });
  assert(
    appOverlay.display === 'none'
      || appOverlay.backgroundImage === 'none'
      || !appOverlay.backgroundImage.includes('repeating-linear-gradient'),
    `Bottom-right app overlay should not render fence-like stripes: ${JSON.stringify(appOverlay)}`,
  );
  assert(debug.seasonalAtmosphere.skyDome?.seamless === true, 'Sky dome should be marked as seam-free.');
  assert(debug.seasonalAtmosphere.skyDome?.usesTextureMap === false, 'Sky dome should not use a texture map that can create a vertical seam.');
  assert(debug.seasonalAtmosphere.skyDome?.vertexColors === true, 'Sky dome should use vertex colors for the gradient.');

  const expectations = {
    spring: ['springPuddles', 'scenerySpringFlowers', 'sceneryPuddles'],
    summer: ['summerButterflies', 'summerStringLights', 'sceneryFireflies', 'scenerySummerGrit', 'sceneryHeatHaze'],
    fall: ['fallLeaves', 'sceneryFallLeaves'],
    winter: ['winterSnow', 'sceneryWinterSnow', 'sceneryWinterSmoke'],
  }[season] ?? [];
  expectations.forEach((layerName) => assertLayerVisible(debug, layerName));

  if (season === 'summer') {
    const lighting = debug.seasonalAtmosphere.lighting;
    assert(lighting.sunColor === '#e8c84a', `Expected July sun token #e8c84a, got ${lighting.sunColor}.`);
    assert(lighting.sunIntensity >= 1.9, `Expected stronger July sun intensity, got ${lighting.sunIntensity}.`);
    assert(lighting.ambientIntensity >= 0.16, `Expected soft July ambient light, got ${lighting.ambientIntensity}.`);
    ['july-ground-stain'].forEach((cue) => {
      assert(debug.seasonalAtmosphere.placeCues.includes(cue), `Missing July Philly place cue ${cue}.`);
    });
    assert(
      debug.seasonalAtmosphere.scenery.layers.summerHeatHaze.verticalPanelCount === 0,
      'July heat haze should not render vertical fence-like panels through the garden.',
    );
  }

  if (season !== 'fall') {
    assert(!debug.seasonalAtmosphere.layers.fallLeaves.visible, `${season} should not show main fall leaves.`);
  }
  if (season !== 'winter') {
    assert(!debug.seasonalAtmosphere.layers.winterSnow.visible, `${season} should not show winter snow.`);
  }
  if (season !== 'summer') {
    assert(!debug.seasonalAtmosphere.layers.summerButterflies.visible, `${season} should not show summer butterflies.`);
  }
}

async function openHarvestRewardOverlay(page) {
  const harvestResult = makeHarvestRewardResult();
  await page.evaluate((result) => {
    window.gardenOS.showHarvestRevealDebug(
      result,
      {
        recipeRewards: [
          {
            id: 'moms_sauce',
            name: "Mom's Sauce",
            crops: [
              { id: 'cherry_tom', name: 'Cherry Tomato', short: 'CTOM' },
              { id: 'basil', name: 'Basil', short: 'BAS' },
              { id: 'pepper', name: 'Pepper', short: 'PEP' },
              { id: 'onion', name: 'Onion', short: 'ONI' },
              { id: 'carrot', name: 'Carrot', short: 'CAR' },
            ],
          },
          {
            id: 'garden_salad',
            name: 'Garden Salad',
            crops: [
              { id: 'lettuce', name: 'Leaf Lettuce', short: 'LET' },
              { id: 'radish', name: 'Radish', short: 'RAD' },
              { id: 'carrot', name: 'Carrot', short: 'CAR' },
              { id: 'chives', name: 'Chives', short: 'CHIV' },
            ],
          },
        ],
        keepsakes: [
          { id: 'block_party_plate', name: 'Block Party Plate', shortLabel: 'Plate' },
          { id: 'handwritten_sauce_card', name: 'Handwritten Sauce Card', shortLabel: 'Sauce' },
        ],
        unlockedCount: 5,
        totalKeepsakes: 7,
        onViewBackpack: () => {},
      },
    );
  }, harvestResult);
  await page.waitForSelector('.harvest-reveal__recipe-card[data-recipe-id="moms_sauce"]', { timeout: scaledTimeout(60000) });
  await page.waitForSelector('.harvest-reveal__keepsake[data-keepsake-id="block_party_plate"]', { timeout: scaledTimeout(60000) });
  await page.waitForFunction(() => document.querySelector('#score-counter')?.textContent === '92', null, { timeout: scaledTimeout(60000) });
  await page.waitForSelector('#grade-badge.is-visible', { timeout: scaledTimeout(60000) });
}

async function assertHarvestRewardOverlay(page) {
  const state = await page.evaluate(() => {
    const sheet = document.querySelector('.harvest-reveal__sheet');
    const rect = sheet?.getBoundingClientRect();
    return {
      grade: sheet?.getAttribute('data-grade'),
      recipeCount: Number(sheet?.getAttribute('data-recipe-count') ?? 0),
      keepsakeCount: Number(sheet?.getAttribute('data-keepsake-count') ?? 0),
      recipeIds: [...document.querySelectorAll('.harvest-reveal__recipe-card')].map((card) => card.getAttribute('data-recipe-id')),
      ingredientIds: [...document.querySelectorAll('.harvest-reveal__ingredient[data-crop-id]')].map((chip) => chip.getAttribute('data-crop-id')),
      keepsakeIds: [...document.querySelectorAll('.harvest-reveal__keepsake')].map((card) => card.getAttribute('data-keepsake-id')),
      rewardBurstVisible: Boolean(document.querySelector('[data-reward-burst="true"]')),
      rewardFleckCount: document.querySelectorAll('[data-reward-fleck]').length,
      rewardCardTypes: [...document.querySelectorAll('[data-reward-card]')].map((card) => card.getAttribute('data-reward-card')),
      scoreText: document.querySelector('#score-counter')?.textContent,
      gradeVisible: document.querySelector('#grade-badge')?.classList.contains('is-visible') ?? false,
      backpackButtonVisible: Boolean(document.querySelector('#harvest-backpack')),
      sheetWidth: rect?.width ?? 0,
      sheetRight: rect?.right ?? 0,
      viewportWidth: window.innerWidth,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  assert(state.grade === 'A+', `Expected A+ reward overlay, got ${state.grade}.`);
  assert(state.scoreText === '92', `Expected score 92, got ${state.scoreText}.`);
  assert(state.gradeVisible, 'Expected grade badge to settle visible.');
  assert(state.recipeCount === 2, `Expected 2 recipe rewards, got ${state.recipeCount}.`);
  assert(state.keepsakeCount === 2, `Expected 2 keepsake rewards, got ${state.keepsakeCount}.`);
  ['moms_sauce', 'garden_salad'].forEach((recipeId) => {
    assert(state.recipeIds.includes(recipeId), `Missing recipe reward ${recipeId}.`);
  });
  ['cherry_tom', 'basil', 'pepper', 'onion', 'carrot', 'lettuce', 'radish', 'chives'].forEach((cropId) => {
    assert(state.ingredientIds.includes(cropId), `Missing ingredient chip ${cropId}.`);
  });
  ['block_party_plate', 'handwritten_sauce_card'].forEach((keepsakeId) => {
    assert(state.keepsakeIds.includes(keepsakeId), `Missing keepsake card ${keepsakeId}.`);
  });
  assert(state.rewardBurstVisible, 'Expected reward burst layer when recipes or keepsakes unlock.');
  assert(state.rewardFleckCount >= 18, `Expected reward flecks, got ${state.rewardFleckCount}.`);
  assert(state.rewardCardTypes.filter((type) => type === 'recipe').length === 2, `Expected 2 recipe reward cards, got ${state.rewardCardTypes.join(', ')}.`);
  assert(state.rewardCardTypes.filter((type) => type === 'keepsake').length === 2, `Expected 2 keepsake reward cards, got ${state.rewardCardTypes.join(', ')}.`);
  assert(state.backpackButtonVisible, 'Reward overlay should offer backpack when rewards exist.');
  assert(state.sheetWidth > 0 && state.sheetRight <= state.viewportWidth + 2, 'Reward overlay extends beyond viewport width.');
  assert(!state.overflowX, 'Reward overlay creates horizontal overflow.');
}

async function scrollHarvestRewardOverlayToRewards(page) {
  await page.evaluate(() => {
    const body = document.querySelector('.harvest-reveal__body');
    const recipePanel = document.querySelector('.harvest-reveal__panel--recipes');
    if (!body || !recipePanel) return;
    const bodyRect = body.getBoundingClientRect();
    const panelRect = recipePanel.getBoundingClientRect();
    body.scrollTop += panelRect.top - bodyRect.top - 12;
  });
  await page.waitForTimeout(150);
}

async function startPlannerAndPlant(page, baseUrl) {
  await page.addInitScript(() => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: scaledTimeout(60000) });
  await page.locator('[data-mode="planner"]').click();
  await page.locator('.planner-start-btn').click();
  await page.waitForSelector('[data-planner-crop-palette] [data-crop-id="lettuce"]', { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await page.locator('[data-planner-crop-palette] [data-crop-id="lettuce"]').click();
  const canvas = page.locator('#viewport canvas');
  const box = await canvas.boundingBox();
  assert(box, 'Expected planner canvas bounds.');
  const targetCell = await page.waitForFunction(() => {
    const debug = window.gardenOS?.getVisualDebug?.();
    return debug?.gridCells?.find((cell) => (
      cell.visible
      && cell.screenX > 80
      && cell.screenY > 80
      && cell.screenX < window.innerWidth - 80
      && cell.screenY < window.innerHeight - 120
    )) ?? null;
  }, null, { timeout: scaledTimeout(60000) });
  const cell = await targetCell.jsonValue();
  assert(cell, 'Expected projected planner cell target.');
  await page.mouse.click(box.x + cell.screenX, box.y + cell.screenY);
  await page.waitForFunction(() => {
    const debug = window.gardenOS?.getVisualDebug?.();
    return debug?.cropMeshCount >= 1;
  }, null, { timeout: scaledTimeout(60000) });
}

async function assertPlannerSuppressesAccents(page) {
  const debug = await readVisualDebug(page);
  assert(debug, 'Expected planner visual debug state.');
  assert(debug.sceneStyle === 'planner', `Expected planner scene style, got ${debug.sceneStyle}.`);
  assert(debug.cropMeshCount >= 1, `Expected Planner procedural crop mesh, got ${debug.cropMeshCount}.`);
  assert(debug.cropAccents.count === 0, `Planner should not show sprite accents, got ${debug.cropAccents.count}.`);
  assert(debug.cropAccents.lastSync.suppressedByPlanner, 'Planner crop accents should be explicitly suppressed.');
}

async function captureDialogueThenDismiss(page, screenshotName) {
  const panel = page.locator('.dp-panel.dp-panel--visible').first();
  const visible = await panel.isVisible().catch(() => false);
  if (!visible) return;

  if (screenshotName) {
    await assertDialogueIdentity(page);
    await capture(page, { path: join(outputDir, screenshotName), fullPage: true });
  }
  const skip = page.locator('#dp-skip-btn');
  if (await skip.isVisible().catch(() => false)) {
    await skip.click({ force: true });
  } else {
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => !document.querySelector('.dp-panel')?.classList.contains('dp-panel--visible'), null, {
    timeout: scaledTimeout(20000),
  });
}

async function seedAndStart(page, baseUrl, options = {}) {
  await page.addInitScript(() => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: scaledTimeout(60000) });
  if (options.captureTitle) {
    await capture(page, { path: join(outputDir, 'desktop-title.png'), fullPage: true });
  }
  await page.locator('[data-action="new"][data-slot="0"]').click();
  await page.waitForSelector('.title-profile-setup', { state: 'visible', timeout: scaledTimeout(60000) });
  await page.locator('.title-profile-setup button[type="submit"]').click();
  await page.waitForFunction(() => window.gardenOS?.render_game_to_text, null, { timeout: scaledTimeout(60000) });
  await waitForCanvasPaint(page);
  await captureDialogueThenDismiss(page, options.dialogueScreenshot);
}

async function openSyntheticEventCard(page) {
  await page.evaluate(() => {
    const container = document.getElementById('panel-container');
    document.querySelectorAll('.tool-hud, #fab-plant, #fab-backpack, #fab-advance').forEach((element) => {
      element.style.setProperty('display', 'none', 'important');
    });
    const sheet = document.createElement('div');
    sheet.className = 'panel-sheet is-open event-card-sheet';
    sheet.id = 'event-card-panel';
    sheet.dataset.valence = 'negative';
    sheet.dataset.category = 'weather';
    sheet.style.borderTop = '3px solid #d44a2a';
    sheet.style.setProperty('--event-accent', '#d44a2a');
    sheet.innerHTML = `
      <div class="panel-handle"></div>
      <div class="event-card__header">
        <div>
          <div class="event-card__eyebrow">
            <span class="event-card__category">Weather</span>
            <span>Season Event</span>
          </div>
          <div class="event-card__title">Late Frost Advisory</div>
        </div>
        <span class="event-card__valence">−</span>
      </div>
      <p class="event-card__body">
        Cold air pools near the bed overnight. Protect the tender cells before morning.
      </p>
      <div class="event-card__effect">
        <div class="event-card__effect-label">Effect</div>
        -1 · this beat
      </div>
      <div class="event-card__response">Response · 2 tokens left</div>
      <div class="targeting-hint" style="margin-bottom:10px;">
        Choose an intervention type first. If it targets the bed, you will pick the exact cell next.
      </div>
      <div class="intervention-grid" id="intervention-grid">
        <button data-intervention="protect" class="intervention-btn" aria-label="Protect: Shield one cell from this event">
          <div class="event-card__intervention-icon">🛡️</div>
          <div class="event-card__intervention-title">Protect</div>
          <div class="event-card__intervention-copy">Shield one cell from this event</div>
        </button>
        <button data-intervention="mulch" class="intervention-btn" aria-label="Mulch: +0.5 now, +0.25 next season">
          <div class="event-card__intervention-icon">🍂</div>
          <div class="event-card__intervention-title">Mulch</div>
          <div class="event-card__intervention-copy">+0.5 now, +0.25 next season</div>
        </button>
        <button data-intervention="accept_loss" class="intervention-btn" aria-label="Accept: Take the hit, save your token">
          <div class="event-card__intervention-icon">🤷</div>
          <div class="event-card__intervention-title">Accept</div>
          <div class="event-card__intervention-copy">Take the hit, save your token</div>
        </button>
      </div>
    `;
    container.innerHTML = '';
    container.appendChild(sheet);
  });
  await page.waitForSelector('.event-card-sheet[data-category="weather"]', { state: 'visible', timeout: scaledTimeout(15000) });
}

async function assertLayout(page) {
  const result = await page.evaluate(() => {
    const helper = document.querySelector('#phase-helper');
    const hud = document.querySelector('#hud');
    const card = document.querySelector('.event-card-sheet');
    return {
      zone: document.body.dataset.zone,
      season: document.body.dataset.season,
      helperZone: helper?.getAttribute('data-zone'),
      helperLabel: helper?.getAttribute('data-zone-label'),
      hudHeight: hud?.getBoundingClientRect().height ?? 0,
      cardBottom: card?.getBoundingClientRect().bottom ?? 0,
      viewportHeight: window.innerHeight,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  assert(result.zone === 'player_plot', `Expected player plot zone, got ${result.zone}.`);
  assert(result.season === 'spring', `Expected spring season, got ${result.season}.`);
  assert(result.helperZone === 'player_plot', `Expected helper zone data, got ${result.helperZone}.`);
  assert(result.helperLabel === 'Your Garden', `Expected helper label, got ${result.helperLabel}.`);
  assert(result.hudHeight > 0 && result.hudHeight < 150, `HUD height out of range: ${result.hudHeight}.`);
  assert(
    result.cardBottom <= result.viewportHeight + 2,
    `Event card extends beyond the viewport (${result.cardBottom}px > ${result.viewportHeight}px).`,
  );
  assert(!result.overflowX, 'Page has horizontal overflow.');
}

async function assertMobileTitleFlow(page, baseUrl, width) {
  const failures = [];
  page.on('pageerror', (error) => failures.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('.save-slot-card', { state: 'visible', timeout: scaledTimeout(15000) });
  const top = await page.evaluate(() => {
    const screen = document.querySelector('#title-screen');
    const visibleTargets = [...document.querySelectorAll('.save-slot-btn, .title-link-btn, .mode-card')]
      .filter((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          label: element.textContent.trim().replace(/\s+/g, ' '),
          width: rect.width,
          height: rect.height,
        };
      });
    return {
      mainCount: document.querySelectorAll('main').length,
      h1Count: document.querySelectorAll('h1').length,
      hasSkipLink: Boolean(document.querySelector('.skip-link')),
      overflowX: screen.scrollWidth > screen.clientWidth + 1,
      scrollHeight: screen.scrollHeight,
      clientHeight: screen.clientHeight,
      visibleTargets,
    };
  });
  assert(top.mainCount === 1 && top.h1Count === 1 && top.hasSkipLink, `${width}px title semantics are incomplete.`);
  assert(!top.overflowX, `${width}px title screen has horizontal overflow.`);
  assert(top.visibleTargets.filter((target) => target.label === 'New Game').length === 4, `${width}px title screen must show New Game on the three story slots and the Sandbox world.`);
  assert(top.visibleTargets.some((target) => target.label.includes('Garden OS Home')), `${width}px title screen is missing its Home return.`);
  assert(top.visibleTargets.some((target) => target.label.includes('How To Play')), `${width}px title screen is missing help.`);
  assert(
    top.visibleTargets.every((target) => target.width >= 44 && target.height >= 44),
    `${width}px title screen has a target smaller than 44px.`,
  );

  await page.locator('#title-screen').evaluate((screen) => { screen.scrollTop = screen.scrollHeight; });
  await page.waitForTimeout(100);
  const footer = await page.evaluate(() => {
    const screenRect = document.querySelector('#title-screen').getBoundingClientRect();
    return [...document.querySelectorAll('.title-footer .title-link-btn, .title-footer .mode-card')].map((element) => {
      const rect = element.getBoundingClientRect();
      return rect.top >= screenRect.top - 1 && rect.bottom <= screenRect.bottom + 1;
    });
  });
  assert(footer.length >= 7 && footer.every(Boolean), `${width}px title footer cannot be fully reached by scrolling.`);
  assert(failures.length === 0, `${width}px title flow emitted browser errors: ${failures.join(', ')}`);
}

const suppliedBaseUrl = process.env.GOS_SCREENSHOT_BASE_URL;
const port = suppliedBaseUrl ? null : await getOpenPort();
const baseUrl = suppliedBaseUrl ? new URL(suppliedBaseUrl).href : `http://127.0.0.1:${port}/`;
const server = suppliedBaseUrl ? { stop: async () => {} } : await startDevServer(port);

// Each scenario opens its own page and closes it. They used to run one after
// another in one browser, so every page's WebGL work queued on that browser's
// single GPU-process main thread (software GL on CI): on a busy runner the
// game drew ~1 frame/s and the run crept past the 360 s limit. Scenarios now
// run in a few lanes, each with its own browser (own GPU process). Same pages,
// same assertions, same screenshots; only the wall-clock overlap changes.
const scenarios = [
  ...['spring', 'summer', 'fall', 'winter'].map((season) => [`season ${season}`, async (browser) => {
    const seasonalPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await seedAndStartSeasonalPlaceRun(seasonalPage, baseUrl, season);
    await assertSeasonalPlaceLayer(seasonalPage, season);
    await capture(seasonalPage, { path: join(outputDir, `season-place-${season}.png`), fullPage: true });
    if (season === 'summer') {
      await capture(seasonalPage, { path: join(outputDir, 'season-place-july.png'), fullPage: true });
    }
    await seasonalPage.close();
  }]),
  ['desktop play + event', async (browser) => {
    const desktop = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await seedAndStart(desktop, baseUrl, {
      captureTitle: true,
      dialogueScreenshot: 'desktop-dialogue.png',
    });
    await openSyntheticEventCard(desktop);
    await assertLayout(desktop);
    await capture(desktop, { path: join(outputDir, 'desktop-play-event.png'), fullPage: true });
    await desktop.close();
  }],
  ['crop accents', async (browser) => {
    const accentDesktop = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await seedAndStartAccentRun(accentDesktop, baseUrl);
    await assertCropAccentLayer(accentDesktop);
    // Seeded Story saves can open with the arrival dialogue and a transient
    // WebGL clear frame. Dismiss it, then require a readable canvas immediately
    // before capture so this marketing shot cannot race the title transition.
    await captureDialogueThenDismiss(accentDesktop);
    await waitForCanvasPaint(accentDesktop);
    await waitForReadableCanvas(accentDesktop);
    await waitForRenderedFrames(accentDesktop, 2);
    await capture(accentDesktop, { path: join(outputDir, 'desktop-crop-accents.png'), fullPage: true });
    await accentDesktop.close();
  }],
  ['mobile play + event', async (browser) => {
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await seedAndStart(mobile, baseUrl, {
      dialogueScreenshot: 'mobile-dialogue.png',
    });
    await openSyntheticEventCard(mobile);
    await assertLayout(mobile);
    await capture(mobile, { path: join(outputDir, 'mobile-play-event.png'), fullPage: true });
    await mobile.close();
  }],
  ['reward desktop', async (browser) => {
    const rewardDesktop = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await seedAndStart(rewardDesktop, baseUrl);
    await openHarvestRewardOverlay(rewardDesktop);
    await assertHarvestRewardOverlay(rewardDesktop);
    await scrollHarvestRewardOverlayToRewards(rewardDesktop);
    await capture(rewardDesktop, { path: join(outputDir, 'harvest-reward-desktop.png'), fullPage: true });
    await rewardDesktop.close();
  }],
  ['reward mobile', async (browser) => {
    const rewardMobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await seedAndStart(rewardMobile, baseUrl);
    await openHarvestRewardOverlay(rewardMobile);
    await assertHarvestRewardOverlay(rewardMobile);
    await scrollHarvestRewardOverlayToRewards(rewardMobile);
    await capture(rewardMobile, { path: join(outputDir, 'harvest-reward-mobile.png'), fullPage: true });
    await rewardMobile.close();
  }],
  ['critter cat', async (browser) => {
    const critterPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await seedAndStartCritterRun(critterPage, baseUrl);
    await assertCritterCompanionLayer(critterPage);
    await capture(critterPage, { path: join(outputDir, 'critter-alley-cat.png'), fullPage: true });
    await critterPage.close();
  }],
  ['critter bird', async (browser) => {
    const birdCritterPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await seedAndStartBirdCritterRun(birdCritterPage, baseUrl);
    await assertBirdCritterCompanionLayer(birdCritterPage);
    await capture(birdCritterPage, { path: join(outputDir, 'critter-bird.png'), fullPage: true });
    await birdCritterPage.close();
  }],
  ['planner', async (browser) => {
    const planner = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await startPlannerAndPlant(planner, baseUrl);
    await assertPlannerSuppressesAccents(planner);
    await capture(planner, { path: join(outputDir, 'planner-procedural-no-accents.png'), fullPage: true });
    await planner.close();
  }],
  ['mobile title x3', async (browser) => {
    for (const width of [320, 375, 430]) {
      const titlePage = await browser.newPage({
        viewport: { width, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      await assertMobileTitleFlow(titlePage, baseUrl, width);
      await capture(titlePage, { path: join(outputDir, `mobile-title-${width}.png`), fullPage: true });
      await titlePage.close();
    }
  }],
];

const lanes = Math.min(scenarios.length, defaultScreenshotLanes);
const browsers = [];

try {
  await mkdir(outputDir, { recursive: true });
  await waitForServer(baseUrl);
  lap(`server ready (${lanes} lanes, wait scale ${waitScale}${slowGpu ? ', slow GPU' : ''})`);

  const queue = [...scenarios];
  let failure = null;
  async function runLane() {
    const browser = await chromium.launch(chromiumLaunchOptions({ headless: process.env.HEADLESS !== '0' }));
    browsers.push(browser);
    while (queue.length && !failure) {
      const [name, run] = queue.shift();
      const startedAt = Date.now();
      try {
        await run(browser);
      } catch (error) {
        failure ??= new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        return;
      }
      console.log(`[screens] ${name}: ${((Date.now() - startedAt) / 1000).toFixed(1)}s (total ${((Date.now() - runStartedAt) / 1000).toFixed(1)}s)`);
    }
  }
  await Promise.all(Array.from({ length: lanes }, runLane));
  if (failure) throw failure;
  lap('all scenarios');

  console.log(JSON.stringify({
    ok: true,
    baseUrl,
    outputDir,
    lanes,
    seconds: Number(((Date.now() - runStartedAt) / 1000).toFixed(1)),
    screenshots: [
      'desktop-title.png',
      'mobile-title-320.png',
      'mobile-title-375.png',
      'mobile-title-430.png',
      'desktop-dialogue.png',
      'desktop-play-event.png',
      'desktop-crop-accents.png',
      'season-place-spring.png',
      'season-place-summer.png',
      'season-place-july.png',
      'season-place-fall.png',
      'season-place-winter.png',
      'critter-alley-cat.png',
      'critter-bird.png',
      'harvest-reward-desktop.png',
      'harvest-reward-mobile.png',
      'mobile-dialogue.png',
      'mobile-play-event.png',
      'planner-procedural-no-accents.png',
    ],
  }, null, 2));
} finally {
  clearTimeout(hardTimeout);
  await Promise.all(browsers.map((browser) => browser.close().catch(() => {})));
  await server.stop();
}
