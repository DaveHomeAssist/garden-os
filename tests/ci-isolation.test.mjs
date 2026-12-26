import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = name => readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8');

test('PR verification is hosted and the home runner requires manual dispatch on main', () => {
  const [verify, village] = workflow('test').split('  village-e2e:');
  assert.match(verify, /^  pull_request:/m);
  assert.match(verify, /^    runs-on: ubuntu-latest$/m);
  assert.match(village, /^    if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'$/m);
});

test('Pages stages the archive outside the upload directory before publishing', () => {
  const pages = workflow('pages');
  const move = pages.indexOf('mv archive "$RUNNER_TEMP/garden-os-archive"');
  assert.ok(move >= 0 && move < pages.indexOf('uses: actions/upload-pages-artifact'));
});
