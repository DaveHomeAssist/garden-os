import assert from 'node:assert/strict';
import test from 'node:test';
import { slowGpuSettings } from './slow-gpu.mjs';

test('fast runners keep 3 lanes and unscaled waits', () => {
  assert.deepEqual(slowGpuSettings({}), { slowGpu: false, waitScale: 1, lanes: 3 });
  assert.deepEqual(slowGpuSettings({ GOS_SLOW_GPU: '0' }), { slowGpu: false, waitScale: 1, lanes: 3 });
});

test('a slow-GPU runner runs one lane with waits x3', () => {
  assert.deepEqual(slowGpuSettings({ GOS_SLOW_GPU: '1' }), { slowGpu: true, waitScale: 3, lanes: 1 });
});

test('explicit lanes and scale win, and bad values fall back', () => {
  assert.deepEqual(slowGpuSettings({ GOS_SLOW_GPU: '1', GOS_SCREENSHOT_LANES: '2', GOS_WAIT_SCALE: '4' }), { slowGpu: true, waitScale: 4, lanes: 2 });
  assert.deepEqual(slowGpuSettings({ GOS_SCREENSHOT_LANES: '', GOS_WAIT_SCALE: 'x' }), { slowGpu: false, waitScale: 1, lanes: 3 });
  assert.equal(slowGpuSettings({ GOS_WAIT_SCALE: '0.5' }).waitScale, 1, 'waits are never shortened');
});
