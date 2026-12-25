import { describe, expect, it } from 'vitest';
import { ART_QUALITY_PRESETS } from './art-quality.js';
import {
  GOVERNOR_DPR_CAP,
  GOVERNOR_MIN_SHADOW,
  GOVERNOR_SPIKE_MS,
  GOVERNOR_TARGET_MS,
  GOVERNOR_WINDOW,
  applyPixelRatioCap,
  createQualityGovernor,
  governorCapsForLevel,
  isArtReviewTestMode,
  isQualityGovernorEnabled,
  resizeShadowMap,
} from './art-quality-governor.js';

function fillSlow(governor, ms = GOVERNOR_TARGET_MS + 4, count = GOVERNOR_WINDOW) {
  let last = null;
  for (let i = 0; i < count; i += 1) last = governor.sample(ms);
  return last;
}

describe('quality governor enablement', () => {
  it('stays off for URL / stored quality, ?governor=0, and art-review test mode', () => {
    expect(isQualityGovernorEnabled({ quality: { choice: 'auto', source: 'auto' }, search: '', env: {} })).toBe(true);
    expect(isQualityGovernorEnabled({ quality: { choice: 'high', source: 'url' }, search: '?quality=high', env: {} })).toBe(false);
    expect(isQualityGovernorEnabled({ quality: { choice: 'low', source: 'stored' }, search: '', env: {} })).toBe(false);
    expect(isQualityGovernorEnabled({ quality: { choice: 'auto', source: 'auto' }, search: '?governor=0', env: {} })).toBe(false);
    expect(isQualityGovernorEnabled({ quality: { choice: 'auto', source: 'auto' }, search: '', env: { __TEST: { enabled: true } } })).toBe(false);
    expect(isArtReviewTestMode({ location: { search: '?test=1' } })).toBe(true);
    expect(isArtReviewTestMode({ location: { search: '?capture=1' } })).toBe(true);
    expect(isArtReviewTestMode({ location: { search: '' } })).toBe(false);
  });
});

describe('quality governor rolling window', () => {
  it('does not step down until the 90-frame window is full', () => {
    const governor = createQualityGovernor({ preset: ART_QUALITY_PRESETS.high });
    const last = fillSlow(governor, 32, GOVERNOR_WINDOW - 1);
    expect(last.stepped).toBe(false);
    expect(governor.getState().level).toBe(0);
    expect(governor.getState().samples).toBe(GOVERNOR_WINDOW - 1);
  });

  it('steps DPR first, then shadow size, after a sustained slow average', () => {
    const governor = createQualityGovernor({ preset: ART_QUALITY_PRESETS.high });
    const first = fillSlow(governor, 32);
    expect(first.stepped).toBe(true);
    expect(first.level).toBe(1);
    expect(first.caps.maxPixelRatio).toBe(GOVERNOR_DPR_CAP);
    expect(first.caps.shadowMapSize).toBe(ART_QUALITY_PRESETS.high.shadowMapSize);

    const second = fillSlow(governor, 32);
    expect(second.stepped).toBe(true);
    expect(second.level).toBe(2);
    expect(second.caps.shadowMapSize).toBe(Math.max(GOVERNOR_MIN_SHADOW, ART_QUALITY_PRESETS.high.shadowMapSize / 2));

    const third = fillSlow(governor, 32);
    expect(third.stepped).toBe(false);
    expect(third.level).toBe(2);
  });

  it('ignores spikes above 200 ms and does not count them toward the window', () => {
    const governor = createQualityGovernor({ preset: ART_QUALITY_PRESETS.high });
    fillSlow(governor, 18, 40);
    const spike = governor.sample(GOVERNOR_SPIKE_MS + 1);
    expect(spike.ignored).toBe(true);
    expect(spike.samples).toBe(40);
    expect(governor.getState().level).toBe(0);
    const tabSwitch = governor.sample(1200);
    expect(tabSwitch.ignored).toBe(true);
    expect(governor.getState().samples).toBe(40);
  });

  it('resets the accumulator so a hidden-tab pause cannot trip a step-down', () => {
    const governor = createQualityGovernor({ preset: ART_QUALITY_PRESETS.mid });
    fillSlow(governor, 32, 80);
    governor.reset();
    expect(governor.getState().samples).toBe(0);
    expect(governor.getState().averageMs).toBe(0);
    const after = fillSlow(governor, 18, GOVERNOR_WINDOW);
    expect(after.stepped).toBe(false);
    expect(after.level).toBe(0);
  });

  it('does nothing when disabled, including after an explicit quality choice', () => {
    const governor = createQualityGovernor({ enabled: false, preset: ART_QUALITY_PRESETS.high });
    const last = fillSlow(governor, 40);
    expect(last.stepped).toBe(false);
    expect(governor.getState().level).toBe(0);
    governor.setEnabled(true);
    fillSlow(governor, 40);
    expect(governor.getState().level).toBe(1);
    governor.setEnabled(false);
    expect(governor.getState().level).toBe(0);
  });

  it('computes tier caps from the active preset', () => {
    expect(governorCapsForLevel(ART_QUALITY_PRESETS.high, 0)).toMatchObject({ maxPixelRatio: 1.5, shadowMapSize: 2048 });
    expect(governorCapsForLevel(ART_QUALITY_PRESETS.high, 1)).toMatchObject({ maxPixelRatio: 1, shadowMapSize: 2048 });
    expect(governorCapsForLevel(ART_QUALITY_PRESETS.mid, 2)).toMatchObject({ maxPixelRatio: 1, shadowMapSize: 512 });
    expect(governorCapsForLevel(ART_QUALITY_PRESETS.low, 2).shadowMapSize).toBe(ART_QUALITY_PRESETS.low.shadowMapSize);
  });
});

describe('shadow map and pixel ratio helpers', () => {
  it('disposes the previous shadow map when the size changes', () => {
    let disposed = 0;
    const light = {
      shadow: {
        mapSize: { x: 2048, y: 2048, set(x, y) { this.x = x; this.y = y; } },
        map: { dispose() { disposed += 1; } },
      },
    };
    expect(resizeShadowMap(light, 2048)).toBe(false);
    expect(disposed).toBe(0);
    expect(resizeShadowMap(light, 1024)).toBe(true);
    expect(disposed).toBe(1);
    expect(light.shadow.map).toBe(null);
    expect(light.shadow.mapSize.x).toBe(1024);
  });

  it('caps pixel ratio and resizes the drawing buffer', () => {
    const calls = [];
    const renderer = {
      ratio: 1.5,
      getPixelRatio() { return this.ratio; },
      setPixelRatio(v) { this.ratio = v; calls.push(['ratio', v]); },
      getSize(target) { target.x = 1280; target.y = 800; },
      setSize(w, h, updateStyle) { calls.push(['size', w, h, updateStyle]); },
    };
    applyPixelRatioCap(renderer, 1);
    expect(renderer.ratio).toBe(1);
    expect(calls).toEqual([['ratio', 1], ['size', 1280, 800, false]]);
  });
});
