import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

test('open world phases smoke runs the focused Vitest file cross-platform', () => {
  const result = spawnSync(
    process.execPath,
    ['docs/open-world-phases-smoke.mjs'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
    },
  );

  assert.equal(
    result.status,
    0,
    `smoke exited ${result.status}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
  );
});
