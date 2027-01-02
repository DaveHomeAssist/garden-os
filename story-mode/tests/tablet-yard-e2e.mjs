// Browser check (not part of `npm test`): three yard bugs filed at phone and tablet sizes stay fixed.
//   aria     a tap on ARIA walks the gardener round the bed to her and "Pet ARIA" works.
//   header   the quest tracker header never prints over the Goals chip.
//   banner   with Skills docked, the objective banner stays clear of the panel and the HUD.
//   prompts  with Skills docked, yard prompts stay on screen, off the HUD and off the panel.
// Usage (from story-mode/, dev server up):
//   npx vite --port 4319 --strictPort
//   GOS_URL=http://localhost:4319/garden-os/story-mode/ node tests/tablet-yard-e2e.mjs
// Env: GOS_OUT (screenshots + results.json), GOS_CHECKS (comma list, default all four),
//      GOS_SIZES (comma list such as 820x1180, default every size of each check).
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { YARD_INSPECTABLES } from '../src/data/yard-inspectables.js';

const URL = process.env.GOS_URL || 'http://localhost:4319/garden-os/story-mode/';
const OUT = process.env.GOS_OUT || join(tmpdir(), 'gos-tablet-yard-e2e');
const CHECKS = (process.env.GOS_CHECKS || 'aria,header,banner,prompts').split(',');
const ONLY_SIZES = process.env.GOS_SIZES?.split(',') ?? null;
const SIZES = {
  aria: ['390x844', '820x1180', '1180x820', '1280x800'],
  header: ['390x844', '768x1024', '820x1180', '1024x768', '1180x820', '1280x800'],
  prompts: ['820x1180', '1180x820'],
  banner: ['768x1024', '820x1180', '1024x768', '1180x820', '1280x800'],
};
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];
const errors = [];
const record = (check, size, name, ok, detail) => {
  results.push({ check, size, name, ok, detail });
  console.log(ok ? 'PASS' : 'FAIL', check, size, name, JSON.stringify(detail));
};

async function startGame(size, mode) {
  const [width, height] = size.split('x').map(Number);
  const touch = size !== '1280x800';
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
  await page.goto(URL);
  if (mode === 'freeplay') await page.locator('[data-slot="freeplay"] [data-action="new"]').first().click();
  else {
    await page.locator('button:has-text("New Game")').first().click();
    await page.locator('button:has-text("Start Story")').first().click();
  }
  await page.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 90000 });
  await page.waitForFunction(() => Boolean(window.gardenOS?.town), null, { timeout: 60000 });
  for (let i = 0, quiet = 0; i < 20 && quiet < 4; i += 1) {
    const open = await page.evaluate(() => Boolean(document.querySelector('#dp-panel')?.classList.contains('dp-panel--visible')));
    quiet = open ? 0 : quiet + 1;
    if (open) await page.locator('#dp-skip-btn').click({ timeout: 1000 }).catch(() => page.keyboard.press('Space'));
    await page.waitForTimeout(500);
  }
  return { ctx, page, touch, tap: (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)) };
}

const playerAt = (page) => page.evaluate(() => JSON.parse(window.render_game_to_text()).player.position);
const promptState = (page) => page.evaluate(() => {
  const el = document.querySelector('.interaction-prompt');
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  const y = (r.top + r.bottom) / 2;
  // Centre and both ends must be the topmost thing there, or a tap misses it.
  // (.touch-orbit-zone covers the right 60% by design and forwards taps to what is under it.)
  const cover = [(r.left + r.right) / 2, r.left + 12, r.right - 12].map((x) => document.elementsFromPoint(x, y).find((top) => !top.matches('.touch-orbit-zone')))
    .filter((top) => !el.contains(top)).map((top) => (top ? top.id || top.className || top.tagName : 'off screen'));
  return {
    label: el.querySelector('.interaction-prompt__label').textContent,
    left: r.left, right: r.right, top: r.top, bottom: r.bottom,
    tappable: cover.length === 0, cover,
  };
});
async function settleWalk(page, max = 60000) {
  const t0 = Date.now();
  await page.waitForTimeout(300);
  while (Date.now() - t0 < max && await page.evaluate(() => window.gardenOS.town.hasWalkTarget())) await page.waitForTimeout(200);
  await page.waitForTimeout(900);
}

async function checkAria(size) {
  const g = await startGame(size, 'story');
  const { page } = g;
  const from = await playerAt(page);
  let tapped = null;
  for (let i = 0; i < 4 && tapped?.target !== 'inspect:aria'; i += 1) {
    const spot = await page.evaluate(() => {
      const aria = window.gardenOS._sceneDebug.getAriaState();
      return { aria: aria.position, p: window.gardenOS._sceneDebug.projectWorldPosition({ ...aria.position, y: 0.25 }) };
    });
    await g.tap(spot.p.x, spot.p.y);
    await page.waitForTimeout(250);
    tapped = { ...(await page.evaluate(() => window.gardenOS.town.getLastTap())), aria: spot.aria, p: spot.p };
  }
  await settleWalk(page);
  const to = await playerAt(page);
  const prompt = await promptState(page);
  const aria = await page.evaluate(() => window.gardenOS._sceneDebug.getAriaState());
  const card = page.locator('button:has-text("Pet ARIA"):not(.interaction-prompt)');
  // Walking up may open her card by itself; otherwise the prompt does.
  if (!(await card.first().isVisible().catch(() => false)) && prompt?.label === 'Pet ARIA') {
    await g.tap((prompt.left + prompt.right) / 2, (prompt.top + prompt.bottom) / 2);
    await page.waitForTimeout(700);
  }
  const cardShown = await card.first().isVisible().catch(() => false);
  await page.screenshot({ path: join(OUT, `aria-${size}.png`) });
  const gap = Math.hypot(to.x - aria.position.x, to.z - aria.position.z);
  record('aria', size, 'tap walks to ARIA and pets her', tapped?.target === 'inspect:aria' && gap < 1.6 && (cardShown || aria.petting),
    { tapped, from, to, gap, prompt: prompt?.label ?? null, cardShown, petting: aria.petting });
  await g.ctx.close();
}

async function checkHeader(size) {
  for (const mode of ['story', 'freeplay']) {
    const g = await startGame(size, mode);
    const { page } = g;
    if (size === '390x844') await page.locator('#hud-status-chip').click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(600);
    const d = await page.evaluate(() => {
      const tracker = document.querySelector('.quest-tracker');
      const text = (el) => {
        // Painted glyphs, not the (possibly narrower) box that holds them.
        const range = document.createRange(); range.selectNodeContents(el);
        const a = range.getBoundingClientRect(); const b = el.getBoundingClientRect();
        return { t: el.textContent.trim().slice(0, 20), l: Math.min(a.left, b.left), r: Math.max(a.right, b.right), top: Math.min(a.top, b.top), b: Math.max(a.bottom, b.bottom) };
      };
      const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      if (!tracker || !shown(tracker)) return { tracker: null };
      const leaves = [...tracker.querySelectorAll('*')].filter((el) => shown(el) && !el.classList.contains('sr-only') && el.textContent.trim()
        && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map(text);
      const box = text(tracker);
      const hits = [];
      leaves.forEach((a, i) => leaves.slice(i + 1).forEach((b) => {
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.top, b.top) > 3) hits.push([a.t, b.t]);
      }));
      const outside = leaves.filter((a) => a.r > innerWidth || a.l < 0 || a.r > box.r + 1).map((a) => a.t);
      return { tracker: [Math.round(box.l), Math.round(box.r)], leaves: leaves.map((a) => `${a.t} ${Math.round(a.l)}-${Math.round(a.r)}`), goals: leaves.some((a) => a.t.startsWith('Goals')), hits, outside };
    });
    await page.screenshot({ path: join(OUT, `header-${size}-${mode}.png`) });
    record('header', size, mode, Boolean(d.tracker) && !d.hits.length && !d.outside.length, d);
    await g.ctx.close();
  }
}

async function dockSkills(page) {
  await page.keyboard.press('k');
  await page.waitForTimeout(900);
  return page.evaluate(() => {
    const el = [...document.querySelectorAll('#panel-container .panel-sheet')].find((s) => s.classList.contains('is-open'));
    const box = (node) => { const r = node?.getBoundingClientRect(); return r?.width ? { l: r.left, r: r.right, t: r.top, b: r.bottom } : null; };
    const helper = document.querySelector('#phase-helper');
    // The first input dismisses a zone hint, and opening Skills is one. A sheet opened by travel or a
    // tap shows both, so bring the hint back to measure it.
    helper?.classList.remove('is-dismissed');
    const banner = box(helper);
    const under = banner ? ['#season-calendar', '#hud-objective', '#hud .hud-left'].filter((sel) => {
      const h = box(document.querySelector(sel));
      return h && Math.min(h.r, banner.r) - Math.max(h.l, banner.l) > 1 && Math.min(h.b, banner.b) - Math.max(h.t, banner.t) > 1;
    }) : [];
    return { sheet: el?.id ?? null, left: el?.getBoundingClientRect().left ?? null, banner, under };
  });
}

async function checkBanner(size) {
  const g = await startGame(size, 'story');
  for (const zone of ['player_plot', 'village']) {
    if (zone === 'village') {
      await g.page.keyboard.press('Escape');
      await g.page.waitForTimeout(600);
      await g.page.evaluate(() => window.gardenOS.town.travelTo('village'));
      await g.page.waitForTimeout(3500);
    }
    const d = await dockSkills(g.page);
    await g.page.screenshot({ path: join(OUT, `banner-${size}-${zone}.png`) });
    const fits = d.banner && d.banner.l >= 0 && d.banner.r <= d.left && !d.under.length;
    record('banner', size, zone, d.sheet === 'backpack-panel' && Boolean(fits), d);
  }
  await g.ctx.close();
}

async function checkPrompts(size) {
  const g = await startGame(size, 'story');
  const { page } = g;
  const dock = await dockSkills(page);
  const closeSheets = async () => {
    for (let i = 0; i < 3 && await page.locator('#panel-container .panel-sheet.is-open').count(); i += 1) {
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    }
  };
  const seen = new Map();
  for (const item of YARD_INSPECTABLES) {
    // Walk there by tapping the object with no sheet open, then dock Skills and read the prompt.
    await closeSheets();
    if (await page.evaluate(() => JSON.parse(window.render_game_to_text()).currentZone !== 'player_plot')) {
      await page.evaluate(() => window.gardenOS.town.travelTo('player_plot')); await page.waitForTimeout(2500);
    }
    for (let i = 0; i < 3; i += 1) {
      const here = await playerAt(page);
      if (Math.hypot(here.x - item.position.x, here.z - item.position.z) <= item.radius) break;
      const spot = await page.evaluate((w) => {
        const p = window.gardenOS.town.project(w.x, w.z);
        const x = Math.min(Math.max(p.x, 30), innerWidth - 30); const y = Math.min(Math.max(p.y, 30), innerHeight - 30);
        return document.elementsFromPoint(x, y).find((top) => !top.matches('.touch-orbit-zone'))?.tagName === 'CANVAS' ? { x, y } : null;
      }, item.position);
      if (!spot) break;
      await g.tap(spot.x, spot.y);
      await settleWalk(page, 15000);
      await closeSheets();
    }
    await page.keyboard.press('k');
    await page.waitForTimeout(900);
    const pr = await promptState(page);
    if (process.env.GOS_DEBUG) console.log('  ', item.id, JSON.stringify({ at: await playerAt(page), pr }));
    if (!pr || seen.has(pr.label)) continue;
    const ok = pr.left >= 0 && pr.right <= dock.left + 1 && pr.top >= 0 && pr.tappable;
    await page.screenshot({ path: join(OUT, `prompt-${size}-${pr.label.replace(/\W+/g, '-')}.png`) });
    seen.set(pr.label, { ok, ...pr });
  }
  await page.screenshot({ path: join(OUT, `prompts-${size}.png`) });
  for (const [label, e] of seen) record('prompts', size, label, e.ok, e);
  record('prompts', size, 'prompts sampled', seen.size >= (size === '1180x820' ? 4 : 2), { labels: [...seen.keys()] });
  await g.ctx.close();
}

const RUN = { aria: checkAria, header: checkHeader, banner: checkBanner, prompts: checkPrompts };
try {
  for (const check of CHECKS) for (const size of SIZES[check]) {
    if (ONLY_SIZES && !ONLY_SIZES.includes(size)) continue;
    try { await RUN[check](size); } catch (e) { record(check, size, 'run', false, e.message.split('\n')[0]); }
  }
} finally {
  writeFileSync(join(OUT, 'results.json'), JSON.stringify({ results, errors }, null, 2));
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length || errors.length ? `FAIL: ${failed.length} of ${results.length}; page errors: ${errors.join(' | ') || 'none'}` : `PASS: ${results.length} checks`);
process.exit(failed.length || errors.length ? 1 : 0);
