import { describe, expect, it } from 'vitest';

import { dampFactor, stiffnessFromHz60 } from './camera-feel.js';

describe('camera feel damping', () => {
  it('covers the same gap in the same time at 30, 60 and 144 fps', () => {
    const stiffness = 6;
    const run = (fps) => {
      let x = 0;
      const dt = 1 / fps;
      for (let i = 0; i < fps; i += 1) x += (1 - x) * dampFactor(stiffness, dt);
      return x;
    };
    const a = run(30);
    const b = run(60);
    const c = run(144);
    expect(a).toBeCloseTo(b, 10);
    expect(b).toBeCloseTo(c, 10);
  });

  it('matches a 60 Hz lerp factor after one 1/60 s step', () => {
    const k = dampFactor(stiffnessFromHz60(0.1), 1 / 60);
    expect(k).toBeCloseTo(0.1, 10);
  });
});
