import { chromium } from '/workspace/garden-gardener-look/repo/story-mode/node_modules/playwright/index.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
const OUT = '/workspace/garden-gardener-look/evidence/parity'; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(process.argv[2] + 'parity-lab.html');
await p.waitForFunction(() => document.title === 'done', null, { timeout: 300000 }).catch((e) => errors.push('timeout'));
const res = await p.evaluate(() => window.__parity ?? null);
if (res) {
  for (const s of res.shots) writeFileSync(`${OUT}/${s.id}.png`, Buffer.from(s.url.split(',')[1], 'base64'));
  writeFileSync(`${OUT}/metrics.json`, JSON.stringify(res.metrics, null, 1));
  console.log(JSON.stringify(res.metrics, null, 1));
}
console.log('errors', errors);
await b.close();
