// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bindFollowOrbit, dampFactor, stiffnessFromHz60 } from './camera-feel.js';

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

describe('drag to orbit in the outer zones', () => {
  let element;
  let orbit;
  let enabled;
  let unbind;

  beforeEach(() => {
    element = document.createElement('canvas');
    element.getBoundingClientRect = () => ({ width: 1000, height: 600, left: 0, top: 0 });
    orbit = vi.fn();
    enabled = true;
    unbind = bindFollowOrbit(element, { orbit, isEnabled: () => enabled });
  });
  afterEach(() => unbind());

  const send = (type, x, extra = {}) => element.dispatchEvent(new PointerEvent(type, {
    pointerType: 'mouse', pointerId: 1, buttons: 1, clientX: x, clientY: 300, ...extra,
  }));
  const turned = () => orbit.mock.calls.reduce((sum, [delta]) => sum + delta, 0);

  it('a full-width drag is half a turn, and dragging right turns the scene right', () => {
    send('pointerdown', 0);
    send('pointermove', 20); // past the allowance: the drag starts here
    send('pointermove', 520);
    send('pointermove', 1020);
    expect(turned()).toBeCloseTo(-Math.PI, 9);
  });

  it('a click that drifts up to 10 px does not orbit', () => {
    send('pointerdown', 400);
    send('pointermove', 405);
    send('pointermove', 410);
    send('pointerup', 410);
    expect(orbit).not.toHaveBeenCalled();
  });

  it('does nothing while camera input is locked, or with no button down', () => {
    enabled = false;
    send('pointerdown', 400);
    send('pointermove', 500);
    send('pointermove', 600);
    enabled = true;
    send('pointerdown', 400);
    send('pointermove', 500, { buttons: 0 });
    send('pointermove', 600, { buttons: 0 });
    expect(orbit).not.toHaveBeenCalled();
  });

  it('leaves touches on the left 40% to the move stick', () => {
    const touch = { pointerType: 'touch' };
    const left = window.innerWidth * 0.2;
    send('pointerdown', left, touch);
    send('pointermove', left + 50, touch);
    send('pointermove', left + 100, touch);
    expect(orbit).not.toHaveBeenCalled();
  });

  it('stops after pointerup, pointercancel and unbind', () => {
    for (const end of ['pointerup', 'pointercancel']) {
      send('pointerdown', 400);
      send(end, 400);
      send('pointermove', 500);
      send('pointermove', 600);
    }
    unbind();
    send('pointerdown', 400);
    send('pointermove', 500);
    send('pointermove', 600);
    expect(orbit).not.toHaveBeenCalled();
  });
});
