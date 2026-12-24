import { afterEach, describe, expect, it } from 'vitest';
import { installArtReviewHook, isArtReviewTestMode } from './art-review-hook.js';

afterEach(() => {
  delete globalThis.__TEST;
});

function fakeLoop() {
  const holds = new Set();
  const ticks = [];
  return {
    holds,
    ticks,
    hold(reason) { holds.add(reason); },
    release(reason) { holds.delete(reason); },
    tick(dt) { ticks.push(dt); },
    isHeld() { return holds.size > 0; },
  };
}

describe('art review test hook', () => {
  it('does not install when test mode is off', () => {
    const loop = fakeLoop();
    expect(installArtReviewHook({ loop, env: { location: { search: '' } } })).toBe(null);
    expect(globalThis.__TEST).toBeUndefined();
  });

  it('installs on window.__TEST and steps a fixed timestep', () => {
    const loop = fakeLoop();
    const sim = [];
    const env = { __TEST: { enabled: true }, gardenOS: { render_game_to_text() {} } };
    const hook = installArtReviewHook({
      loop,
      env,
      stepSimulation: (dt) => sim.push(dt),
      scene: {
        getRenderer: () => ({ domElement: { width: 1280, height: 800, toDataURL: () => 'data:image/png;base64,xx' } }),
        getYardArtDebug: () => ({ loaded: true, tier: 'high' }),
      },
    });
    expect(hook.enabled).toBe(true);
    expect(isArtReviewTestMode(env)).toBe(true);
    expect(loop.isHeld()).toBe(true);
    const result = hook.run(0.5, 60);
    expect(result.steps).toBe(30);
    expect(loop.ticks).toHaveLength(30);
    expect(loop.ticks.every((dt) => dt === 1 / 60)).toBe(true);
    expect(sim).toHaveLength(30);
    expect(loop.isHeld()).toBe(true);
    const shot = hook.shot();
    expect(shot.ready).toBe(true);
    expect(shot.width).toBe(1280);
    expect(shot.height).toBe(800);
    expect(shot.dataUrl).toContain('data:image/png');
    hook.resume();
    expect(loop.isHeld()).toBe(false);
  });

  it('honours a custom fps so run(sec, fps) stays deterministic', () => {
    const loop = fakeLoop();
    const hook = installArtReviewHook({
      loop,
      env: { __TEST: true },
      scene: { getRenderer: () => ({ domElement: { width: 10, height: 10 } }), getYardArtDebug: () => ({ loaded: true }) },
    });
    hook.run(1, 30);
    expect(loop.ticks).toHaveLength(30);
    expect(loop.ticks[0]).toBeCloseTo(1 / 30, 8);
  });
});
