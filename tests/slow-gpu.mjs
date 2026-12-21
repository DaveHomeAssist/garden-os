// Slow-GPU settings for the browser gates (screenshot regression, seamless e2e).
//
// A self-hosted runner with slow WebGL (walter-garden-os, Dec 2026: the
// screenshot scenarios took 126-179 s each with 3 lanes against 53-67 s on the
// box runner) blows through waits sized for a fast GPU. The workflow sets
// GOS_SLOW_GPU=1 on that runner only. That runs the screenshot scenarios one at
// a time (no lanes fighting over one GPU) and stretches every wait timeout by
// GOS_WAIT_SCALE (default 3 when slow). The screenshots, assertions, budgets and
// thresholds stay exactly the same: only how long a step may take to get there
// changes. Fast runners (flag unset) keep a scale of 1 and 3 lanes.
//
// Env:
//   GOS_SLOW_GPU=1          slow-GPU defaults below
//   GOS_WAIT_SCALE=<n>      multiply wait timeouts (default 3 slow, 1 otherwise)
//   GOS_SCREENSHOT_LANES=<n> parallel screenshot lanes (default 1 slow, 3 otherwise)

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function slowGpuSettings(env = process.env) {
  const slowGpu = env.GOS_SLOW_GPU === '1' || env.GOS_SLOW_GPU === 'true';
  const waitScale = Math.max(1, positiveNumber(env.GOS_WAIT_SCALE) ?? (slowGpu ? 3 : 1));
  const lanes = Math.max(1, Math.floor(positiveNumber(env.GOS_SCREENSHOT_LANES) ?? (slowGpu ? 1 : 3)));
  return { slowGpu, waitScale, lanes };
}

const settings = slowGpuSettings();
export const slowGpu = settings.slowGpu;
export const waitScale = settings.waitScale;
export const defaultScreenshotLanes = settings.lanes;

/** A wait timeout sized for a fast GPU, stretched on a slow one. */
export function scaledTimeout(ms) {
  return Math.round(ms * waitScale);
}

/**
 * Wait until the game has drawn `frames` more frames, the scene's own
 * render-ready signal (window.gardenOS.getLoopStats: rAF steps plus on-demand
 * renders). Replaces fixed "let it settle" sleeps: a fast GPU returns in a few
 * frames, a slow one waits for the frames to land. When the loop is held or
 * stopped no new frame is coming and the last image is already final, so that
 * also counts as settled.
 */
export async function waitForRenderedFrames(page, frames = 2, timeout = scaledTimeout(30000)) {
  const start = await page.evaluate(() => {
    const stats = window.gardenOS?.getLoopStats?.();
    return stats ? stats.steps + stats.onDemand : null;
  });
  if (start === null) return;
  await page.waitForFunction(({ base, count }) => {
    const stats = window.gardenOS?.getLoopStats?.();
    if (!stats) return true;
    if (!stats.running || stats.holds.length) return true;
    return stats.steps + stats.onDemand >= base + count;
  }, { base: start, count: frames }, { timeout });
}
