import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { evaluateBudget } from '../../tests/scene-budget.mjs';

const config = JSON.parse(readFileSync(new URL('../../tests/scene-budget.json', import.meta.url), 'utf8'));
const measuredFromBaseline = () => ({
  low: { scenes: structuredClone(config.scenes.low), errors: [] },
  high: { scenes: structuredClone(config.scenes.high), errors: [] },
});

describe('scene budget gate', () => {
  it('passes at the recorded baseline', () => {
    expect(evaluateBudget(measuredFromBaseline(), config)).toEqual([]);
  });

  it('records a baseline for every scene on both tiers, inside the phone ceiling', () => {
    for (const tier of ['low', 'high']) {
      expect(Object.keys(config.scenes[tier]).sort()).toEqual(Object.keys(config.scenes.low).sort());
      Object.entries(config.scenes[tier]).forEach(([name, m]) => {
        if (config.ceilingExempt[name]) return;
        expect(m.calls, `${tier}/${name}`).toBeLessThanOrEqual(config.ceiling[tier].calls);
        expect(m.triangles, `${tier}/${name}`).toBeLessThanOrEqual(config.ceiling[tier].triangles);
      });
    }
    expect(config.scenes.low.village).toBeTruthy();
  });

  it('fails a draw-call or triangle regression, in any scene', () => {
    const calls = measuredFromBaseline();
    calls.low.scenes.meadow.calls += config.tolerance.calls + 1;
    expect(evaluateBudget(calls, config).join('\n')).toMatch(/low\/meadow: calls .* regressed/);

    const wide = measuredFromBaseline();
    wide.high.scenes.village.wideTriangles = Math.ceil(wide.high.scenes.village.wideTriangles * 1.1);
    expect(evaluateBudget(wide, config).join('\n')).toMatch(/high\/village: wideTriangles .* regressed/);
  });

  it('ratchets the shadow-map pass on its own', () => {
    expect(config.scenes.high.village.shadowCalls).toBeGreaterThan(0);
    const shadows = measuredFromBaseline();
    shadows.high.scenes.village.shadowCalls += config.tolerance.calls + 1;
    expect(evaluateBudget(shadows, config).join('\n')).toMatch(/high\/village: shadowCalls .* regressed/);
  });

  it('fails past the phone ceiling and past the seamless frame ceiling', () => {
    const over = measuredFromBaseline();
    over.low.scenes.village.calls = config.ceiling.low.calls + 1;
    expect(evaluateBudget(over, config).join('\n')).toMatch(/low\/village: \d+ draw calls > ceiling/);

    const frame = measuredFromBaseline();
    frame.low.scenes.meadow.calls = config.frameCeiling.low.calls - frame.low.scenes.village.calls + 1;
    expect(evaluateBudget(frame, config).join('\n')).toMatch(/low\/frame: village \+ meadow/);
  });

  it('fails a scene with no baseline and surfaces probe errors', () => {
    const measured = measuredFromBaseline();
    measured.low.scenes.new_area = { calls: 1, triangles: 1, wideCalls: 1, wideTriangles: 1 };
    measured.low.errors.push('boom');
    const text = evaluateBudget(measured, config).join('\n');
    expect(text).toMatch(/low\/new_area: no baseline/);
    expect(text).toMatch(/probe error: boom/);
  });

  it('has no ceiling exemption while every scene is under the phone ceiling', () => {
    expect(config.ceilingExempt).toEqual({});
  });

  it('does not count the yard or the Village as a streamed chunk', () => {
    expect(config.chunkScenes).not.toContain('village');
    expect(config.chunkScenes).not.toContain('player_plot');
  });
});
