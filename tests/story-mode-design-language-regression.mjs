import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumLaunchOptions } from './playwright-launch-options.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const storyModeDir = join(repoRoot, 'story-mode');
const localPlaywrightPath = join(storyModeDir, 'node_modules', 'playwright', 'index.mjs');
const localVitePath = join(storyModeDir, 'node_modules', 'vite', 'dist', 'node', 'index.js');
const playwrightSpecifier = process.env.PLAYWRIGHT_IMPORT_PATH
  ? pathToFileURL(process.env.PLAYWRIGHT_IMPORT_PATH).href
  : pathToFileURL(localPlaywrightPath).href;
const { chromium } = await import(playwrightSpecifier);

const outputDir = process.env.GOS_DESIGN_OUTPUT_DIR
  || join(tmpdir(), `garden-os-design-language-${Date.now()}`);
const configuredBaseUrl = process.env.GOS_DESIGN_BASE_URL?.trim() || '';
const timeoutMs = Number(process.env.GOS_DESIGN_TIMEOUT_MS ?? 480000);
const hardTimeout = setTimeout(() => {
  console.error(`Story Mode design-language regression timed out after ${timeoutMs}ms.`);
  process.exit(124);
}, timeoutMs);
hardTimeout.unref?.();

const VIEWPORTS = [
  { name: 'desktop-1280x720', width: 1280, height: 720, mobile: false },
  { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
  { name: 'desktop-1920x1080', width: 1920, height: 1080, mobile: false },
  { name: 'ultrawide-2560x1080', width: 2560, height: 1080, mobile: false },
  { name: 'mobile-430x932', width: 430, height: 932, mobile: true },
  { name: 'mobile-375x812', width: 375, height: 812, mobile: true },
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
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

function makeFreePlayPlanningSave() {
  const cropIds = [
    'lettuce',
    'spinach',
    'arugula',
    'radish',
    'basil',
    'marigold',
    'lettuce',
    'spinach',
  ];
  const cells = Array.from({ length: 32 }, (_, index) => makeCell(cropIds[index] ?? null));
  const timestamp = '2026-08-09T12:00:00.000Z';
  return {
    campaign: {
      version: 8,
      createdAt: timestamp,
      updatedAt: timestamp,
      currentChapter: 1,
      currentSeason: 'spring',
      cropsUnlocked: ['lettuce', 'spinach', 'arugula', 'radish', 'basil', 'marigold'],
      seenCutsceneIds: ['ch1-intro', 'sandbox-intro'],
      worldState: {
        currentZone: 'player_plot',
        visitedZones: ['player_plot'],
        lastSpawnPoint: null,
        forageState: { cooldowns: {}, history: {} },
      },
      gameMode: 'sandbox',
      sandbox: true,
    },
    season: {
      chapter: 1,
      season: 'spring',
      month: 3,
      phase: 'PLANNING',
      beatIndex: 0,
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
  return { stop: () => vite.close() };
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

// Diagnostics only: on a canvas-wait timeout, print what the page showed
// (errors, loading stage / screen, a screenshot) and rethrow the same error.
// The wait itself, its selector and its 180 s timeout are unchanged.
async function reportCanvasWaitFailure(page, diagnostics) {
  const lines = ['[design-language] canvas wait failed; diagnostics follow.'];
  try {
    const state = await Promise.race([
      page.evaluate(() => {
        const canvas = document.querySelector('#viewport canvas');
        const rect = canvas?.getBoundingClientRect();
        const loading = document.querySelector('#gos-loading');
        return {
          url: location.href,
          storyScreen: document.body?.dataset?.storyScreen ?? null,
          loadingScreenPresent: Boolean(loading),
          loadingStage: loading?.dataset?.stage ?? null,
          loadingText: loading?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 300) ?? null,
          canvasPresent: Boolean(canvas),
          canvasSize: canvas ? [canvas.width, canvas.height] : null,
          canvasRect: rect ? [Math.round(rect.width), Math.round(rect.height)] : null,
          viewportChildren: document.querySelector('#viewport')?.children.length ?? null,
          glContextLost: document.querySelector('#viewport')?.hasAttribute('data-gl-context-lost') ?? null,
          readyState: document.readyState,
          viewportText: document.querySelector('#viewport')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 300) || null,
        };
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('page state read timed out after 15 s')), 15000)),
    ]);
    lines.push('[design-language] page state: ' + JSON.stringify(state));
  } catch (stateError) {
    lines.push('[design-language] page state unavailable: ' + stateError.message);
  }
  const list = (label, entries) => {
    lines.push('[design-language] ' + label + ' (' + entries.length + '):');
    for (const entry of entries.slice(-40)) lines.push('  - ' + (typeof entry === 'string' ? entry : JSON.stringify(entry)));
  };
  list('page errors + console errors', diagnostics.actionableBrowserErrors ?? []);
  list('console resource errors', diagnostics.resourceDiagnostics ?? []);
  list('network failures', diagnostics.networkFailures ?? []);
  try {
    await mkdir(outputDir, { recursive: true });
    const shot = join(outputDir, 'canvas-wait-timeout.png');
    await page.screenshot({ path: shot, fullPage: false, timeout: 30000 });
    lines.push('[design-language] screenshot: ' + shot);
  } catch (shotError) {
    lines.push('[design-language] screenshot failed: ' + shotError.message);
  }
  console.error(lines.join('\n'));
}

async function waitForCanvasPaint(page, diagnostics = {}) {
  try {
    await waitForCanvasPaintOrThrow(page);
  } catch (error) {
    await reportCanvasWaitFailure(page, diagnostics).catch((reportError) => {
      console.error('[design-language] diagnostics failed: ' + reportError.message);
    });
    throw error;
  }
}

async function waitForCanvasPaintOrThrow(page) {
  await page.waitForSelector('#viewport canvas', { timeout: 180000 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#viewport canvas');
    return Boolean(canvas && canvas.width > 100 && canvas.height > 100);
  }, null, { timeout: 180000 });
}

function rectanglesOverlap(first, second, gap = 0) {
  if (!first || !second) return false;
  return !(
    first.right + gap <= second.left
    || second.right + gap <= first.left
    || first.bottom + gap <= second.top
    || second.bottom + gap <= first.top
  );
}

function isRequiredLocalAssetFailure(entry, baseUrl) {
  try {
    const requestedUrl = new URL(entry.url);
    const appUrl = new URL(baseUrl);
    if (requestedUrl.origin !== appUrl.origin) return false;
    if (/favicon/i.test(requestedUrl.pathname)) return false;
    return /\.(?:css|js|mjs|wasm)(?:$|\?)/i.test(requestedUrl.pathname);
  } catch {
    return false;
  }
}

async function readLayout(page) {
  return page.evaluate(() => {
    function visibleRect(selector) {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const visible = style.display !== 'none'
        && style.visibility !== 'hidden'
        && Number.parseFloat(style.opacity || '1') > 0.01
        && rect.width > 0
        && rect.height > 0;
      if (!visible) return null;
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    }

    const helper = document.querySelector('#phase-helper');
    const fab = document.querySelector('#fab-advance');
    const hudAction = document.querySelector('#hud-action');
    const calendar = document.querySelector('#season-calendar');
    const canvas = document.querySelector('#viewport canvas');
    const toolHud = document.querySelector('.tool-hud');
    const calendarMonth = document.querySelector('#cal-month');
    const calendarYear = document.querySelector('#cal-year');
    const selectedTool = document.querySelector('.tool-hud__slot[aria-pressed="true"]');
    const focusable = [fab, hudAction].filter(Boolean).filter((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width >= 1 && rect.height >= 1;
    });

    return {
      designLanguage: document.body.dataset.designLanguage,
      storyScreen: document.body.dataset.storyScreen,
      helperText: helper?.textContent?.trim() ?? '',
      helperFontSize: helper ? Number.parseFloat(getComputedStyle(helper).fontSize) : 0,
      helperVisible: Boolean(visibleRect('#phase-helper')),
      fabLabel: fab?.getAttribute('aria-label') ?? '',
      fabDescription: fab?.getAttribute('aria-describedby') ?? '',
      fabInteractive: !fab?.disabled && getComputedStyle(fab).pointerEvents !== 'none',
      calendarRole: calendar?.getAttribute('role') ?? '',
      calendarLabel: calendar?.getAttribute('aria-label') ?? '',
      calendarMonthFontSize: calendarMonth ? Number.parseFloat(getComputedStyle(calendarMonth).fontSize) : 0,
      calendarYearFontSize: calendarYear ? Number.parseFloat(getComputedStyle(calendarYear).fontSize) : 0,
      selectedToolMarked: Boolean(selectedTool?.classList.contains('is-selected')),
      primaryVisibleCount: focusable.length,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      canvas: canvas ? {
        width: canvas.getBoundingClientRect().width,
        height: canvas.getBoundingClientRect().height,
      } : null,
      helper: visibleRect('#phase-helper'),
      calendar: visibleRect('#season-calendar'),
      fab: visibleRect('#fab-advance'),
      fabPlant: visibleRect('#fab-plant'),
      fabBackpack: visibleRect('#fab-backpack'),
      toolHud: toolHud && !toolHud.hidden ? visibleRect('.tool-hud') : null,
    };
  });
}

async function assertViewport(page, viewport) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.waitForTimeout(180);
  // The helper fades in over a 0.2s CSS transition, and CSS transitions only
  // advance when a frame is produced. Under SwiftShader the first scene frames
  // can block the main thread for seconds, so a fixed 180ms wait can read the
  // helper mid-fade (class is-visible, opacity 0). Wait for the fade to settle.
  await page.waitForFunction(() => {
    const helper = document.querySelector('#phase-helper');
    if (!helper?.classList.contains('is-visible')) return true;
    return Number.parseFloat(getComputedStyle(helper).opacity || '1') > 0.99;
  }, null, { timeout: 15000, polling: 'raf' });

  const layout = await readLayout(page);
  const label = viewport.name;

  assert(layout.designLanguage === 'field-kit', `${label}: design-language marker is ${layout.designLanguage}.`);
  assert(layout.storyScreen === 'play', `${label}: expected play screen, got ${layout.storyScreen}.`);
  assert(layout.helperVisible, `${label}: current-task helper is not visible.`);
  assert(layout.helperText.includes('Start Season'), `${label}: helper does not name Start Season: ${layout.helperText}`);
  assert(!layout.helperText.includes('Commit Plan'), `${label}: stale Commit Plan copy remains.`);
  assert(layout.fabDescription === 'phase-helper', `${label}: progression action is not linked to the current task.`);
  assert(layout.fabLabel.includes('Start Season'), `${label}: progression action lacks a useful accessible name.`);
  assert(layout.fabInteractive, `${label}: progression action is not interactive.`);
  assert(layout.calendarRole === 'status', `${label}: season calendar is not exposed as status.`);
  assert(layout.calendarLabel.includes('March'), `${label}: season calendar lacks an aggregate accessible label.`);
  assert(layout.calendarMonthFontSize >= 17, `${label}: calendar month is too small at ${layout.calendarMonthFontSize}px.`);
  assert(layout.calendarYearFontSize >= (viewport.mobile ? 11 : 12), `${label}: calendar metadata is too small at ${layout.calendarYearFontSize}px.`);
  assert(layout.selectedToolMarked, `${label}: selected tool lacks its persistent non-color marker.`);
  assert(layout.primaryVisibleCount === 1, `${label}: expected one visible progression action, got ${layout.primaryVisibleCount}.`);
  assert(!layout.overflowX, `${label}: page has horizontal overflow.`);
  assert(layout.canvas?.width >= viewport.width * 0.98, `${label}: garden scene does not fill the viewport width.`);
  assert(layout.canvas?.height >= viewport.height * 0.98, `${label}: garden scene does not fill the viewport height.`);
  assert(layout.fab?.width >= 44 && layout.fab?.height >= 44, `${label}: progression target is smaller than 44px.`);
  assert(layout.helperFontSize >= (viewport.mobile ? 12 : 13), `${label}: helper text is too small at ${layout.helperFontSize}px.`);

  for (const [name, rect] of Object.entries({
    helper: layout.helper,
    calendar: layout.calendar,
    fab: layout.fab,
    fabPlant: layout.fabPlant,
    fabBackpack: layout.fabBackpack,
    toolHud: layout.toolHud,
  })) {
    if (!rect) continue;
    const geometry = JSON.stringify(rect);
    assert(rect.left >= -1 && rect.top >= -1, `${label}: ${name} leaves the top or left viewport edge: ${geometry}`);
    assert(rect.right <= viewport.width + 1, `${label}: ${name} leaves the right viewport edge: ${geometry}`);
    assert(rect.bottom <= viewport.height + 1, `${label}: ${name} leaves the bottom viewport edge: ${geometry}`);
  }

  assert(!rectanglesOverlap(layout.calendar, layout.helper, 4), `${label}: season calendar overlaps the current task.`);
  if (layout.toolHud) {
    assert(!rectanglesOverlap(layout.toolHud, layout.fab, 3), `${label}: tool dock overlaps the primary action.`);
    assert(!rectanglesOverlap(layout.toolHud, layout.fabPlant, 3), `${label}: tool dock overlaps the Plant action.`);
    assert(!rectanglesOverlap(layout.toolHud, layout.fabBackpack, 3), `${label}: tool dock overlaps the Backpack action.`);
  }

  await page.locator('#fab-advance').focus();
  const focus = await page.locator('#fab-advance').evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
    };
  });
  assert(focus.outlineStyle !== 'none' && focus.outlineWidth >= 3, `${label}: keyboard focus is not clearly visible.`);

  await page.screenshot({ path: join(outputDir, `${label}.png`), fullPage: false });
  return layout;
}

async function findStableContextMenuTarget(page) {
  // Require the chosen cell's projected screen position to hold still across
  // consecutive animation frames so the click is not aimed at a camera that is
  // still re-framing after the viewport change.
  return page.evaluate(async () => {
    const nextFrame = () => new Promise((resolveFrame) => requestAnimationFrame(() => resolveFrame()));
    const pickTarget = () => {
      const canvas = document.querySelector('#viewport canvas');
      const rect = canvas?.getBoundingClientRect();
      const cells = window.gardenOS?.getVisualDebug?.()?.gridCells ?? [];
      if (!canvas || !rect) return null;

      const centerX = rect.left + (rect.width / 2);
      const centerY = rect.top + (rect.height / 2);
      return cells
        .filter((cell) => cell.visible)
        .map((cell) => ({
          cellIndex: cell.index,
          x: rect.left + cell.screenX,
          y: rect.top + cell.screenY,
        }))
        .filter(({ x, y }) => (
          x >= rect.left
          && x <= rect.right
          && y >= rect.top
          && y <= rect.bottom
          && document.elementFromPoint(x, y) === canvas
        ))
        .sort((first, second) => (
          Math.hypot(first.x - centerX, first.y - centerY)
          - Math.hypot(second.x - centerX, second.y - centerY)
        ))[0] ?? null;
    };

    let previous = null;
    let stableFrames = 0;
    const deadline = performance.now() + 15000;
    while (performance.now() < deadline) {
      await nextFrame();
      const current = pickTarget();
      if (
        current
        && previous
        && current.cellIndex === previous.cellIndex
        && Math.hypot(current.x - previous.x, current.y - previous.y) <= 1
      ) {
        stableFrames += 1;
        if (stableFrames >= 3) return current;
      } else {
        stableFrames = 0;
      }
      previous = current;
    }
    return previous;
  });
}

async function assertContextMenuKeyboardFlow(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#viewport canvas');
    const rect = canvas?.getBoundingClientRect();
    const cells = window.gardenOS?.getVisualDebug?.()?.gridCells;
    return Boolean(
      rect
      && Math.abs(rect.width - window.innerWidth) <= 2
      && Math.abs(rect.height - window.innerHeight) <= 2
      && cells?.some((cell) => cell.visible),
    );
  }, null, { timeout: 180000 });
  await page.locator('#fab-advance').focus();

  // The right-click is a single, fire-once gesture against a live 3D scene.
  // Under slow CI GPUs (software GL) and on the freshly deployed Pages site,
  // the camera/projection can still be settling after the viewport change, a
  // transient overlay can briefly cover the canvas, or a store update can
  // invalidate the menu right after it opens. Any of those makes a single
  // click flaky (Deploy GitHub Pages run 37407007332, attempt 1). Wait for a
  // stable projection, then retry the gesture a bounded number of times,
  // recording what the page looked like on each miss so a real regression
  // still fails loudly with diagnostics.
  const menu = page.locator('.world-context-menu:not([hidden])');
  const attempts = [];
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const target = await findStableContextMenuTarget(page);
    assert(target, 'context-menu: no unobstructed rendered bed cell was available.');
    await page.locator('#fab-advance').focus();
    await page.mouse.click(target.x, target.y, { button: 'right' });
    try {
      await menu.waitFor({ state: 'visible', timeout: 10000 });
      break;
    } catch (error) {
      const diagnostics = await page.evaluate(({ x, y }) => {
        const hit = document.elementFromPoint(x, y);
        const describe = (element) => (element
          ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${element.className && typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/).join('.')}` : ''}`
          : null);
        let gameText = null;
        try {
          const parsed = JSON.parse(window.render_game_to_text?.() ?? 'null');
          gameText = parsed && typeof parsed === 'object'
            ? { mode: parsed.mode, phase: parsed.phase ?? parsed.season?.phase, zone: parsed.zone ?? parsed.currentZone }
            : null;
        } catch {
          gameText = null;
        }
        return {
          hitElement: describe(hit),
          activeElement: describe(document.activeElement),
          menuInDom: Boolean(document.querySelector('.world-context-menu')),
          hasFocus: document.hasFocus(),
          storyScreen: document.body.dataset.storyScreen ?? null,
          openOverlays: [...document.querySelectorAll('#overlay-container > *, [role="dialog"]:not([hidden])')]
            .filter((element) => element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? element.getClientRects().length > 0)
            .map(describe)
            .slice(0, 6),
          gameText,
        };
      }, target);
      attempts.push({ attempt, target, diagnostics, error: error.message.split('\n')[0] });
      console.warn(`context-menu: right-click attempt ${attempt} did not open the menu: ${JSON.stringify(attempts.at(-1))}`);
      if (attempt === maxAttempts) {
        throw new Error(`context-menu: right-click never opened the menu after ${maxAttempts} attempts: ${JSON.stringify(attempts)}`);
      }
      await page.waitForTimeout(500);
    }
  }

  const before = await menu.evaluate((element) => {
    const items = [...element.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const first = items[0];
    const firstRect = first?.getBoundingClientRect();
    return {
      role: element.getAttribute('role'),
      itemCount: items.length,
      firstFocused: document.activeElement === first,
      firstHeight: firstRect?.height ?? 0,
    };
  });
  assert(before.role === 'menu', 'context-menu: menu role is missing.');
  assert(before.itemCount >= 1, 'context-menu: no enabled menu items rendered.');
  assert(before.firstFocused, 'context-menu: initial focus did not move to the first enabled item.');
  assert(before.firstHeight >= 44, `context-menu: first target is only ${before.firstHeight}px high.`);

  if (before.itemCount > 1) {
    await page.keyboard.press('ArrowDown');
    const moved = await menu.evaluate((element) => (
      document.activeElement === element.querySelectorAll('[role="menuitem"]:not(:disabled)')[1]
    ));
    assert(moved, 'context-menu: ArrowDown did not move focus to the next enabled item.');
  }

  await page.screenshot({ path: join(outputDir, 'desktop-context-menu.png'), fullPage: false });
  await page.keyboard.press('Escape');
  assert(await menu.count() === 0, 'context-menu: Escape did not hide the menu.');
  const focusReturned = await page.locator('#fab-advance').evaluate((element) => document.activeElement === element);
  assert(focusReturned, 'context-menu: Escape did not restore focus to the prior control.');
}

const port = configuredBaseUrl ? null : await getOpenPort();
const baseUrl = configuredBaseUrl || `http://127.0.0.1:${port}/`;
const server = configuredBaseUrl ? null : await startDevServer(port);
const browser = await chromium.launch(chromiumLaunchOptions({ headless: process.env.HEADLESS !== '0' }));

try {
  await mkdir(outputDir, { recursive: true });
  await waitForServer(baseUrl);

  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const actionableBrowserErrors = [];
  const resourceDiagnostics = [];
  const networkFailures = [];

  page.on('pageerror', (error) => actionableBrowserErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/^Failed to load resource:/i.test(text)) {
      resourceDiagnostics.push(text);
      return;
    }
    actionableBrowserErrors.push(`console: ${text}`);
  });
  page.on('requestfailed', (request) => {
    networkFailures.push({
      kind: 'requestfailed',
      url: request.url(),
      detail: request.failure()?.errorText ?? 'unknown failure',
    });
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    networkFailures.push({
      kind: 'http',
      url: response.url(),
      detail: String(response.status()),
    });
  });

  const seed = makeFreePlayPlanningSave();
  await page.addInitScript((save) => {
    globalThis.GARDEN_OS_PRESERVE_DRAWING_BUFFER = true;
    localStorage.clear();
    localStorage.setItem('gos-story-active-slot', '0');
    localStorage.setItem('gos-freeplay-campaign', JSON.stringify(save.campaign));
    localStorage.setItem('gos-freeplay-season', JSON.stringify(save.season));
  }, seed);

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen', { state: 'visible', timeout: 60000 });
  await page.locator('[data-slot="freeplay"] [data-action="continue"]').click();
  await page.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 120000 });
  await waitForCanvasPaint(page, { actionableBrowserErrors, resourceDiagnostics, networkFailures });
  await page.waitForFunction(() => {
    const helper = document.querySelector('#phase-helper');
    const fab = document.querySelector('#fab-advance');
    return document.body.dataset.designLanguage === 'field-kit'
      && helper?.classList.contains('is-visible')
      && fab?.classList.contains('is-visible');
  }, null, { timeout: 60000 });

  const results = [];
  for (const viewport of VIEWPORTS) {
    results.push({ viewport: viewport.name, layout: await assertViewport(page, viewport) });
  }
  await assertContextMenuKeyboardFlow(page);

  const requiredAssetFailures = networkFailures.filter((entry) => isRequiredLocalAssetFailure(entry, baseUrl));
  assert(
    actionableBrowserErrors.length === 0,
    `Browser emitted actionable errors: ${actionableBrowserErrors.join(' | ')}`,
  );
  assert(
    requiredAssetFailures.length === 0,
    `Required local assets failed: ${requiredAssetFailures.map((entry) => `${entry.url} (${entry.detail})`).join(' | ')}`,
  );

  console.log(JSON.stringify({
    ok: true,
    baseUrl,
    outputDir,
    testedViewports: VIEWPORTS.map(({ name, width, height }) => ({ name, width, height })),
    resourceDiagnostics,
    networkFailures,
    results,
  }, null, 2));
} finally {
  clearTimeout(hardTimeout);
  await browser.close();
  await server?.stop();
}
