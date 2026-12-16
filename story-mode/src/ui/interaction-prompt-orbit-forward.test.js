// @vitest-environment jsdom
// duncan seamless-e2e, Dec 16 2026: on a touch-capable machine with a fine pointer
// the Meadow "Forage herb patch" prompt sits under the touch orbit overlay, and
// Playwright's locator.click() refused it ("touch-orbit-zone intercepts pointer
// events"). A real mouse click or finger tap on the overlay is forwarded to the
// prompt underneath, so players can still use it. These tests pin that path.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTouchControls } from '../input/touch-controls.js';

let controls = null;
afterEach(() => { controls?.dispose(); controls = null; document.body.innerHTML = ''; });

function setup() {
  document.body.innerHTML = '<div id="app"><div id="viewport"></div></div>';
  const app = document.getElementById('app');
  const prompt = document.createElement('button');
  prompt.className = 'interaction-prompt is-placed is-visible';
  const label = document.createElement('span');
  label.className = 'interaction-prompt__label';
  label.textContent = 'Forage herb patch';
  prompt.appendChild(label);
  document.getElementById('viewport').appendChild(prompt);
  const activations = [];
  prompt.addEventListener('click', () => activations.push('click'));
  const orbit = vi.fn();
  controls = createTouchControls(app, { onOrbitDelta: orbit });
  const overlay = app.querySelector('.touch-orbit-zone');
  // Hit testing: the overlay is on top unless it is made click-through.
  document.elementFromPoint = vi.fn(() => (overlay.style.pointerEvents === 'none' ? label : overlay));
  return { overlay, activations, orbit };
}

function mouse(type, x, y) {
  return new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
}

function touch(type, x, y) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  return e;
}

describe('interaction prompt under the touch orbit overlay', () => {
  it('a mouse click on the overlay over the prompt reaches the prompt button', () => {
    const { overlay, activations, orbit } = setup();
    overlay.dispatchEvent(mouse('pointerdown', 640, 375));
    overlay.dispatchEvent(mouse('pointerup', 640, 375));
    overlay.dispatchEvent(mouse('click', 640, 375));
    expect(activations).toEqual(['click']);
    expect(orbit).not.toHaveBeenCalled();
    expect(overlay.style.pointerEvents).toBe('auto');
  });

  it('a finger tap on the overlay over the prompt reaches the prompt button once', () => {
    const { overlay, activations } = setup();
    overlay.dispatchEvent(touch('pointerdown', 640, 375));
    overlay.dispatchEvent(touch('pointerup', 640, 375));
    expect(activations).toEqual(['click']);
  });
});
