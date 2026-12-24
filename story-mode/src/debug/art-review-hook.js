/**
 * Deterministic art-review hook. Installed only when window.__TEST is set or
 * the page is opened with ?test=1 / ?capture=1. Production play never sees it.
 *
 *   window.__TEST.run(sec, fps)  — hold the live loop and step a fixed dt
 *   window.__TEST.shot()        — draw one frame and report canvas readiness
 */
import { isArtReviewTestMode } from '../scene/yard-art/art-quality-governor.js';

export { isArtReviewTestMode };

export function installArtReviewHook({
  loop,
  scene,
  stepSimulation,
  pauseWorker,
  resumeWorker,
  env = globalThis,
} = {}) {
  if (!isArtReviewTestMode(env) || !loop) return null;

  const holdReason = 'art-review';

  function pause() {
    loop.hold?.(holdReason);
    pauseWorker?.();
  }

  function resume() {
    loop.release?.(holdReason);
    // Other holds (hidden tab, pause menu) still own the worker.
    if (!loop.isHeld?.()) resumeWorker?.();
  }

  function run(sec = 1, fps = 60) {
    const rate = Math.max(1, Number(fps) || 60);
    const seconds = Math.max(0, Number(sec) || 0);
    const steps = Math.max(seconds > 0 ? 1 : 0, Math.round(seconds * rate));
    const dt = 1 / rate;
    pause();
    for (let i = 0; i < steps; i += 1) {
      stepSimulation?.(dt);
      loop.tick?.(dt);
    }
    return { steps, fps: rate, sec: seconds, dt };
  }

  function shot() {
    pause();
    loop.tick?.(1 / 60);
    const renderer = scene?.getRenderer?.();
    const canvas = renderer?.domElement ?? null;
    const yardArt = scene?.getYardArtDebug?.() ?? null;
    return {
      ready: Boolean(canvas && canvas.width > 0 && canvas.height > 0 && yardArt?.loaded !== false),
      width: canvas?.width ?? 0,
      height: canvas?.height ?? 0,
      quality: (typeof document !== 'undefined' && document.body?.dataset?.artQuality) || null,
      yardArt,
      dataUrl: typeof canvas?.toDataURL === 'function' ? canvas.toDataURL('image/png') : null,
    };
  }

  const api = {
    enabled: true,
    ready() {
      const yardArt = scene?.getYardArtDebug?.();
      return Boolean(env.gardenOS?.render_game_to_text) && yardArt?.loaded !== false;
    },
    pause,
    resume,
    run,
    shot,
  };

  // Hold the live loop immediately so boot time cannot advance wind, camera,
  // or cutscenes before the capture script starts its fixed-timestep run.
  pause();

  const prior = env.__TEST && typeof env.__TEST === 'object' ? env.__TEST : {};
  env.__TEST = Object.assign(prior, api);
  return env.__TEST;
}
