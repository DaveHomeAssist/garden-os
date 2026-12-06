// node gameshots.mjs <tag> <WxH> <url>
import { chromium } from '/workspace/garden-gardener-look/repo/story-mode/node_modules/playwright/index.mjs';
const [tag, size, URL] = process.argv.slice(2);
const [vw, vh] = size.split('x').map(Number);
const OUT = '/workspace/garden-gardener-look/evidence/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
const st = () => p.evaluate(() => JSON.parse(window.render_game_to_text()));
const log = [];
try {
  await p.goto(URL);
  await p.waitForTimeout(1500);
  await p.locator('button:has-text("New Game")').first().click();
  await p.waitForTimeout(800);
  await p.locator('button:has-text("Start Story")').click();
  await p.waitForFunction(() => document.body.dataset.storyScreen === 'play', null, { timeout: 30000 });
  await p.waitForTimeout(2500);
  if (await p.locator('#dp-skip-btn').isVisible().catch(() => false)) await p.locator('#dp-skip-btn').click();
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${OUT}/${tag}-${size}-1-yard.png` });
  // Walk toward the camera so the face shows under the brim.
  await p.keyboard.down('s'); await p.waitForTimeout(700); await p.keyboard.up('s'); await p.waitForTimeout(250);
  await p.screenshot({ path: `${OUT}/${tag}-${size}-2-yard-toward-camera.png` });
  for (const target of [{ x: 3.0, z: -4.5 }, { x: 0.8, z: -7.6 }, { x: 0.6, z: -8.8 }]) {
    const scr = await p.evaluate(({ x, z }) => window.gardenOS.town.project(x, z), target);
    await p.mouse.click(scr.x, scr.y);
    for (let i = 0; i < 20; i++) { await p.waitForTimeout(400); if ((await st()).currentZone === 'village') break; if (!(await p.evaluate(() => window.gardenOS.town.hasWalkTarget()))) break; }
    if ((await st()).currentZone === 'village') break;
  }
  await p.waitForFunction(() => window.gardenOS?.village?.getDebugState?.()?.bound, null, { timeout: 90000 });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${OUT}/${tag}-${size}-3-village.png` });
  await p.keyboard.down('s'); await p.waitForTimeout(700); await p.keyboard.up('s'); await p.waitForTimeout(250);
  await p.screenshot({ path: `${OUT}/${tag}-${size}-4-village-toward-camera.png` });
  log.push({ zone: (await st()).currentZone });
} catch (e) { log.push({ error: e.message.split('\n')[0] }); }
log.push({ errors });
console.log(tag, size, JSON.stringify(log));
await b.close();
