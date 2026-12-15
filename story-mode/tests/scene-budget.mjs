// Scene budget gate (not part of `npm test`; CI runs it on the self-hosted runner).
// Renders every zone scene at phone size in headless Chromium and compares the draw
// calls and triangles three.js reports with tests/scene-budget.json:
//   1. ceiling      : no scene may exceed the 30 fps phone budget for its tier (except ceilingExempt)
//   2. frameCeiling : Village + the most expensive streamed chunk (chunkScenes) must stay under the frame budget
//   3. scenes       : no scene may get worse than its recorded baseline (a ratchet)
// Usage (from story-mode/): npx vite --port 4318 --strictPort
//   GOS_URL=http://localhost:4318/garden-os/story-mode/ node tests/scene-budget.mjs
//   node tests/scene-budget.mjs --write   (record current numbers as the new baseline)
// Env: GOS_OUT (report JSON, default <tmpdir>/gos-scene-budget).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const URL = process.env.GOS_URL || 'http://localhost:4318/garden-os/story-mode/';
const OUT = process.env.GOS_OUT || join(tmpdir(), 'gos-scene-budget');
const BUDGET_PATH = join(dirname(fileURLToPath(import.meta.url)), 'scene-budget.json');
const write = process.argv.includes('--write');
const budget = JSON.parse(readFileSync(BUDGET_PATH, 'utf8'));
mkdirSync(OUT, { recursive: true });

async function probe(browser, quality) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${URL}scene-budget.html?quality=${quality}`);
    await page.waitForFunction(() => document.title === 'done', null, { timeout: 180000 });
    const result = await page.evaluate(() => window.__sceneBudget);
    result.errors.push(...errors);
    return result;
  } finally {
    await page.close();
  }
}

export function evaluateBudget(measured, config) {
  const failures = [];
  const { tolerance } = config;
  for (const quality of ['low', 'high']) {
    const scenes = measured[quality].scenes;
    for (const error of measured[quality].errors) failures.push(`${quality}: probe error: ${error}`);
    const ceiling = config.ceiling[quality];
    for (const [name, m] of Object.entries(scenes)) {
      // A measured seamless frame (Village + chunk drawn together) answers to frameCeiling.
      const isFrame = (config.frameScenes ?? []).includes(name);
      if (isFrame) {
        const frame = config.frameCeiling[quality];
        if (m.calls > frame.calls) failures.push(`${quality}/${name}: ${m.calls} draw calls > frame ceiling ${frame.calls}`);
        if (m.triangles > frame.triangles) failures.push(`${quality}/${name}: ${m.triangles} triangles > frame ceiling ${frame.triangles}`);
      } else if (!config.ceilingExempt?.[name]) {
        if (m.calls > ceiling.calls) failures.push(`${quality}/${name}: ${m.calls} draw calls > ceiling ${ceiling.calls}`);
        if (m.triangles > ceiling.triangles) failures.push(`${quality}/${name}: ${m.triangles} triangles > ceiling ${ceiling.triangles}`);
      }
      const base = config.scenes?.[quality]?.[name];
      if (!base) {
        failures.push(`${quality}/${name}: no baseline recorded (run node tests/scene-budget.mjs --write and commit tests/scene-budget.json)`);
        continue;
      }
      for (const [field, ratioField] of [['calls', null], ['wideCalls', null], ['triangles', 'tri'], ['wideTriangles', 'tri'], ['shadowCalls', null]]) {
        // Older baselines have no shadowCalls; the totals above still include them.
        if (base[field] == null || m[field] == null) continue;
        const limit = ratioField
          ? Math.ceil(base[field] * (1 + tolerance.triangleRatio))
          : base[field] + tolerance.calls;
        if (m[field] > limit) failures.push(`${quality}/${name}: ${field} ${m[field]} regressed past baseline ${base[field]} (limit ${limit})`);
      }
    }
    const village = scenes.village;
    const outer = Object.entries(scenes).filter(([name]) => (config.chunkScenes ?? []).includes(name));
    if (village && outer.length) {
      const worst = outer.reduce((a, b) => (b[1].calls > a[1].calls ? b : a));
      const worstTri = outer.reduce((a, b) => (b[1].triangles > a[1].triangles ? b : a));
      const calls = village.calls + worst[1].calls;
      const triangles = village.triangles + worstTri[1].triangles;
      const frame = config.frameCeiling[quality];
      if (calls > frame.calls) failures.push(`${quality}/frame: village + ${worst[0]} = ${calls} draw calls > ${frame.calls}`);
      if (triangles > frame.triangles) failures.push(`${quality}/frame: village + ${worstTri[0]} = ${triangles} triangles > ${frame.triangles}`);
    }
  }
  return failures;
}

function table(measured) {
  const lines = [];
  for (const quality of ['low', 'high']) {
    lines.push(`\n${quality} tier (phone frame calls/tris incl. shadow pass; 16:9 frame in brackets; shadow-pass share after "shadow")`);
    for (const [name, m] of Object.entries(measured[quality].scenes)) {
      lines.push(`  ${name.padEnd(17)} ${String(m.calls).padStart(4)} / ${String(m.triangles).padStart(7)}   [${m.wideCalls} / ${m.wideTriangles}]   shadow ${m.shadowCalls ?? '?'} / ${m.shadowTriangles ?? '?'}   meshes ${m.meshes}, materials ${m.materials}`);
    }
  }
  return lines.join('\n');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let measured;
  try {
    measured = { low: await probe(browser, 'low'), high: await probe(browser, 'high') };
  } finally {
    await browser.close();
  }
  console.log(table(measured));
  writeFileSync(join(OUT, 'scene-budget-report.json'), JSON.stringify(measured, null, 2));

  if (write) {
    budget.scenes = Object.fromEntries(['low', 'high'].map((quality) => [quality, Object.fromEntries(
      Object.entries(measured[quality].scenes).map(([name, m]) => [name, {
        calls: m.calls, triangles: m.triangles, wideCalls: m.wideCalls, wideTriangles: m.wideTriangles,
        shadowCalls: m.shadowCalls, shadowTriangles: m.shadowTriangles,
      }]),
    )]));
    writeFileSync(BUDGET_PATH, `${JSON.stringify(budget, null, 2)}\n`);
    console.log(`\nWrote baselines to ${BUDGET_PATH}`);
  }

  const failures = evaluateBudget(measured, budget);
  if (failures.length) {
    console.error(`\nScene budget FAILED (${failures.length}):`);
    failures.forEach((f) => console.error(`  - ${f}`));
    process.exit(1);
  }
  console.log('\nScene budget OK');
}
