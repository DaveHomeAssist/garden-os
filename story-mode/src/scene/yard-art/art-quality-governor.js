/**
 * Runtime quality governor for the yard / village art pass.
 *
 * Startup still picks high / mid / low once (art-quality.js). This module
 * watches a 90-frame rolling average of frame work time and, when a device
 * stays above the target, steps cost down in two runtime tiers:
 *   1. pixel-ratio cap
 *   2. shadow-map resolution (the caller disposes and recreates the map)
 *
 * Explicit URL / stored quality choices, ?governor=0, and art-review test
 * mode leave the governor off so captures never degrade mid-shot.
 */
import { getArtQualityPreset, resolveArtQuality } from './art-quality.js';

export const GOVERNOR_WINDOW = 90;
export const GOVERNOR_TARGET_MS = 26;
export const GOVERNOR_SPIKE_MS = 200;
export const GOVERNOR_DPR_CAP = 1;
export const GOVERNOR_MIN_SHADOW = 512;
export const GOVERNOR_MAX_LEVEL = 2;

function readSearch(search, env) {
  if (typeof search === 'string') return search;
  try { return env?.location?.search ?? ''; } catch { return ''; }
}

function queryFlag(search, key) {
  try { return new URLSearchParams(search).get(key); } catch { return null; }
}

/** True when art-review / smoke capture has claimed the page. */
export function isArtReviewTestMode(env = globalThis) {
  if (env?.__TEST) return true;
  const search = readSearch(undefined, env);
  const test = queryFlag(search, 'test');
  const capture = queryFlag(search, 'capture');
  return test === '1' || test === 'true' || capture === '1' || capture === 'true';
}

/**
 * Governor runs only for auto quality, and never during art-review capture
 * or when the player / URL asked for a fixed tier.
 */
export function isQualityGovernorEnabled({
  quality = resolveArtQuality(),
  search,
  env = globalThis,
} = {}) {
  if (isArtReviewTestMode(env)) return false;
  const params = readSearch(search, env);
  const flag = queryFlag(params, 'governor');
  if (flag === '0' || flag === 'off' || flag === 'false') return false;
  if (quality?.source === 'url' || quality?.source === 'stored') return false;
  if (quality?.choice && quality.choice !== 'auto') return false;
  return true;
}

export function governorCapsForLevel(preset, level) {
  const base = preset ?? getArtQualityPreset('high');
  const clamped = Math.max(0, Math.min(GOVERNOR_MAX_LEVEL, Number(level) || 0));
  const maxPixelRatio = clamped >= 1
    ? Math.min(base.maxPixelRatio, GOVERNOR_DPR_CAP)
    : base.maxPixelRatio;
  let shadowMapSize = base.shadowMapSize;
  if (clamped >= 2 && base.shadows) {
    shadowMapSize = Math.max(GOVERNOR_MIN_SHADOW, Math.floor(base.shadowMapSize / 2));
  }
  return { level: clamped, maxPixelRatio, shadowMapSize, shadows: base.shadows };
}

/** Dispose a light's shadow map so the next frame rebuilds it at the new size. */
export function resizeShadowMap(light, size) {
  if (!light?.shadow || !Number.isFinite(size) || size <= 0) return false;
  if (light.shadow.mapSize.x === size && light.shadow.mapSize.y === size) return false;
  light.shadow.mapSize.set(size, size);
  light.shadow.map?.dispose?.();
  light.shadow.map = null;
  return true;
}

export function applyPixelRatioCap(renderer, cap) {
  if (!renderer?.setPixelRatio) return;
  const next = Math.min(globalThis.devicePixelRatio || 1, cap);
  if (typeof renderer.getPixelRatio === 'function' && renderer.getPixelRatio() === next) {
    return;
  }
  renderer.setPixelRatio(next);
  const size = {
    x: 0,
    y: 0,
    set(x, y) { this.x = x; this.y = y; return this; },
  };
  renderer.getSize?.(size);
  if (size.x > 0 && size.y > 0) renderer.setSize?.(size.x, size.y, false);
}

export function createQualityGovernor({
  enabled = true,
  preset = getArtQualityPreset('high'),
  windowSize = GOVERNOR_WINDOW,
  targetMs = GOVERNOR_TARGET_MS,
  spikeMs = GOVERNOR_SPIKE_MS,
} = {}) {
  let active = Boolean(enabled);
  let baseline = preset;
  let level = 0;
  const samples = [];
  let sum = 0;

  function reset() {
    samples.length = 0;
    sum = 0;
  }

  function average() {
    return samples.length ? sum / samples.length : 0;
  }

  function getState() {
    return {
      enabled: active,
      level,
      samples: samples.length,
      averageMs: average(),
      caps: governorCapsForLevel(baseline, level),
      targetMs,
      windowSize,
    };
  }

  function setEnabled(next) {
    active = Boolean(next);
    if (!active) {
      level = 0;
      reset();
    }
    return getState();
  }

  function setPreset(next) {
    baseline = next ?? baseline;
    level = 0;
    reset();
    return getState();
  }

  function sample(frameMs) {
    if (!active) return { stepped: false, ignored: false, ...getState() };
    const ms = Number(frameMs);
    if (!Number.isFinite(ms) || ms < 0) return { stepped: false, ignored: true, ...getState() };
    if (ms > spikeMs) return { stepped: false, ignored: true, ...getState() };

    samples.push(ms);
    sum += ms;
    if (samples.length > windowSize) sum -= samples.shift();
    if (samples.length < windowSize) return { stepped: false, ignored: false, ...getState() };

    if (average() > targetMs && level < GOVERNOR_MAX_LEVEL) {
      level += 1;
      reset();
      return { stepped: true, ignored: false, ...getState() };
    }
    return { stepped: false, ignored: false, ...getState() };
  }

  return {
    sample,
    reset,
    setEnabled,
    setPreset,
    getState,
    getCaps: () => governorCapsForLevel(baseline, level),
  };
}
