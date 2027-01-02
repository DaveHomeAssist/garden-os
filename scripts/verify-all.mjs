#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const storyModeDir = join(repoRoot, 'story-mode');
const nodeBin = process.execPath;
const playwrightImportPath = join(storyModeDir, 'node_modules', 'playwright', 'index.mjs');
const args = process.argv.slice(2);

const liveOnly = args.includes('--live-only');
const includeLive = liveOnly || args.includes('--include-live');
const liveUrl = readOption('--live-url') || process.env.LIVE_URL || 'https://davehomeassist.github.io/garden-os/story-mode/';
const includeAuthorityBackend = args.includes('--include-authority-backend');
const authorityUrl = readOption('--authority-url') || process.env.GOS_AUTHORITY_URL || 'https://garden-os-theta.vercel.app/api';
const gpuGates = process.env.GOS_GPU_GATES || '';

if (args.includes('--help')) {
  console.log(`Usage:
  node scripts/verify-all.mjs
  node scripts/verify-all.mjs --include-live
  node scripts/verify-all.mjs --include-authority-backend
  node scripts/verify-all.mjs --live-only --live-url https://davehomeassist.github.io/garden-os/story-mode/`);
  process.exit(0);
}

function readOption(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
}

function runStep(name, command, commandArgs, options = {}) {
  console.log(`\n==> ${name}`);
  // On Windows npm is npm.cmd, and .cmd shims can only be spawned through a
  // shell; everywhere else keep shell:false so arguments pass through verbatim.
  const useShell = command === 'npm' && process.platform === 'win32';
  return new Promise((resolveStep, rejectStep) => {
    const child = spawn(command, commandArgs, {
      cwd: options.cwd || repoRoot,
      env: options.env || process.env,
      shell: useShell,
      stdio: 'inherit',
    });

    child.on('error', rejectStep);
    child.on('close', (code) => {
      if (code === 0) {
        resolveStep();
        return;
      }
      rejectStep(new Error(`${name} failed with exit code ${code}`));
    });
  });
}

async function requirePlaywright() {
  try {
    await access(playwrightImportPath);
  } catch {
    throw new Error('Playwright is missing. Run `cd story-mode && npm ci` before `node scripts/verify-all.mjs`.');
  }
}

function browserEnv(extra = {}) {
  return {
    ...process.env,
    PLAYWRIGHT_IMPORT_PATH: playwrightImportPath,
    ...extra,
  };
}

function contentType(filePath) {
  const byExt = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
  };
  return byExt[extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function isInside(rootDir, candidate) {
  const rel = relative(rootDir, candidate);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

async function resolveStaticPath(pathname) {
  const decodedPath = decodeURIComponent(pathname);
  const candidate = resolve(repoRoot, `.${decodedPath}`);
  if (!isInside(repoRoot, candidate)) return null;

  let filePath = candidate;
  let fileStat = await stat(filePath).catch(() => null);
  if (fileStat?.isDirectory()) {
    filePath = join(filePath, 'index.html');
    fileStat = await stat(filePath).catch(() => null);
  }
  return fileStat?.isFile() ? filePath : null;
}

async function startStaticServer() {
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
      if (requestUrl.pathname === '/favicon.ico') {
        response.writeHead(204);
        response.end();
        return;
      }
      const filePath = await resolveStaticPath(requestUrl.pathname);
      if (!filePath) {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Not found');
        return;
      }

      response.writeHead(200, { 'content-type': contentType(filePath) });
      createReadStream(filePath).pipe(response);
    } catch (error) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(error instanceof Error ? error.message : String(error));
    }
  });

  await new Promise((resolveServer, rejectServer) => {
    server.once('error', rejectServer);
    server.listen(0, '127.0.0.1', () => resolveServer());
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Static server did not expose a TCP address.');
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`\n==> Static fixture server: ${baseUrl}`);
  return { baseUrl, server };
}

async function runLocalVerification() {
  await runStep('Authority tables match specs', nodeBin, ['story-mode/scripts/generate-authority-tables.mjs', '--check']);
  await runStep('Story Mode Vitest suite', 'npm', ['test'], { cwd: storyModeDir });
  await runStep('Open world phases smoke', nodeBin, ['docs/open-world-phases-smoke.mjs']);
  await runStep('Story Mode production build', 'npm', ['run', 'build'], { cwd: storyModeDir });
  // GOS_GPU_GATES: "skip" on GitHub-hosted runners, whose software WebGL is too
  // slow for the screenshot gates; "only" runs just these gates (the optional
  // self-hosted Village e2e job does that). Unset runs everything.
  if (gpuGates === 'skip') {
    console.log('\n==> GPU screenshot gates skipped here (GOS_GPU_GATES=skip); the self-hosted Village e2e job runs them.');
  } else {
    const screenshotOutputDir = process.env.GOS_SCREENSHOT_OUTPUT_DIR || join(tmpdir(), `garden-os-story-screens-${Date.now()}`);
    await runStep('Story Mode screenshot regression', nodeBin, ['tests/story-mode-screenshot-regression.mjs'], {
      env: browserEnv({ GOS_SCREENSHOT_OUTPUT_DIR: screenshotOutputDir }),
    });
    await runStep('Story Mode marketing screenshot budget', nodeBin, ['scripts/verify-story-mode-marketing-shots.mjs', screenshotOutputDir]);
    await runStep('Village V0 phone budget gate (low tier, <150 draw calls, <150k tris)', nodeBin, [
      'story-mode/scripts/art/capture-village.mjs', join(screenshotOutputDir, 'village'), 'ci', '--quality=low', '--only=phone', '--gate',
    ], { env: browserEnv() });
  }
  if (gpuGates === 'only') return;

  const nodeRegressionScripts = [
    ['V5 nav copy regression', ['tests/v5-nav-copy-regression.mjs']],
    ['Public route and sitemap regression', ['tests/public-route-regression.mjs']],
    ['Shared date and seasonal authority regression', ['tests/time-authority-regression.mjs']],
    ['Mobile details sheet regression', ['tests/mobile-details-sheet-regression.mjs']],
    ['Mom garden data regression', ['tests/mom-garden-data-regression.mjs']],
    ['Bed session lock regression', ['tests/gos-bed-session-lock-regression.mjs']],
    ['Asset integrity and texture budgets', ['tests/asset-integrity-regression.mjs']],
    ['Shared theme contrast regression', ['tests/theme-contrast-regression.mjs']],
    ['Theme, PWA, and canonical surface integrity', ['tests/garden-integrity-regression.mjs']],
    ['Marketing shot visual rejection regression', ['tests/marketing-shot-visual-gate-regression.mjs']],
    ['Journal filter sort regression', ['tests/journal-filter-sort-regression.mjs']],
    ['Experiment storage contract tests', ['--test', 'tests/experiments-contract.test.mjs']],
    ['CI isolation tests', ['--test', 'tests/ci-isolation.test.mjs']],
    ['Planner site backup tests', ['--test', 'tests/site-backup.test.mjs']],
    ['V5 suitability core unit tests', ['--test', 'gos-suitability.test.mjs']],
    ['Authority cache IndexedDB tests', ['test', '--', 'src/engine/authority-cache.test.js'], { cwd: storyModeDir }],
    ['Fixed-step simulation worker tests', ['test', '--', 'src/engine/simulation-core.test.js', 'src/engine/simulation-worker.test.js'], { cwd: storyModeDir }],
    ['Sync client worker URL tests', ['--test', 'tests/sync-client-worker-url.test.mjs']],
    ['Sync worker security tests', ['--test', 'tests/sync-worker-security.test.mjs']],
    ['Authority worker security tests', ['--test', 'tests/authority-worker.test.mjs']],
    ['Vercel authority API import tests', ['--test', 'tests/vercel-authority-api-import.test.mjs']],
    ['Root page JSX precompile tests', ['--test', 'tests/precompile-root-jsx.test.mjs']],
    ['Slow-GPU runner settings tests', ['--test', 'tests/slow-gpu.test.mjs']],
  ];

  for (const [name, scriptArgs, options] of nodeRegressionScripts) {
    await runStep(name, options?.cwd ? 'npm' : nodeBin, scriptArgs, options);
  }

  await requirePlaywright();
  const suppliedBaseUrl = process.env.GOS_VERIFY_BASE_URL;
  const staticServer = suppliedBaseUrl
    ? { baseUrl: new URL(suppliedBaseUrl).href.replace(/\/$/, ''), server: null }
    : await startStaticServer();
  const { baseUrl, server } = staticServer;
  const outputDir = process.env.GOS_VERIFY_OUTPUT_DIR || join(tmpdir(), `garden-os-verify-${Date.now()}`);

  try {
    await runStep('Planner reset browser regression', nodeBin, ['tests/planner-reset-regression.mjs'], {
      env: browserEnv({ PLANNER_URL: `${baseUrl}/archive/garden-planner-v4.html` }),
    });
    await runStep('Browser HTML fixture tests', nodeBin, ['tests/browser-fixture-pages.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Priority remediation browser regression', nodeBin, ['tests/priority-remediation-browser-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl, OUTPUT_DIR: join(outputDir, 'priority-remediation') }),
    });
    await runStep('Theme persistence and PWA offline browser regression', nodeBin, ['tests/theme-pwa-browser-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl, OUTPUT_DIR: join(outputDir, 'theme-pwa') }),
    });
    await runStep('V5 What-If and experiment browser regression', nodeBin, ['tests/what-if-experiments-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl, OUTPUT_DIR: join(outputDir, 'what-if-experiments') }),
    });
    await runStep('Crop ID compatibility browser regression', nodeBin, ['tests/crop-id-compat-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Stale Painting tab conflict browser regression', nodeBin, ['tests/stale-tab-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Painting erase and undo browser regression', nodeBin, ['tests/painting-undo-metadata-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Painting placement factors browser regression', nodeBin, ['tests/painting-placement-factors-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Season fit rule browser regression', nodeBin, ['tests/season-fit-rule-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Sprite viewer metadata browser regression', nodeBin, ['tests/sprite-viewer-metadata-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Precompiled root pages browser regression', nodeBin, ['tests/precompiled-root-pages-regression.mjs'], {
      env: browserEnv({ BASE_URL: baseUrl }),
    });
    await runStep('Planner reasoning browser smoke', nodeBin, ['docs/phase-reasoning-smoke.mjs'], {
      env: browserEnv({
        BASE_URL: baseUrl,
        OUTPUT_DIR: join(outputDir, 'phase-reasoning'),
      }),
    });
  } finally {
    if (server) {
      await new Promise((resolveClose) => server.close(resolveClose));
    }
  }
}

async function runLiveVerification() {
  await requirePlaywright();
  await runStep('Live Story Mode browser smoke', nodeBin, ['tests/live-story-mode-smoke.mjs'], {
    env: browserEnv({ LIVE_URL: liveUrl }),
  });
}

async function runAuthorityBackendVerification() {
  await runStep('Live authority backend smoke', nodeBin, [
    'scripts/verify-authority-backend.mjs',
    '--authority-url',
    authorityUrl,
  ]);
}

try {
  if (!liveOnly) {
    await runLocalVerification();
  }
  if (includeLive) {
    await runLiveVerification();
  }
  if (includeAuthorityBackend) {
    await runAuthorityBackendVerification();
  }
  console.log('\nAll requested Garden OS verification gates passed.');
} catch (error) {
  console.error(`\nVerification failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
