// @vitest-environment jsdom
// Village prompt card over the minimap (duncan Village e2e, Dec 16 2026): on a
// portrait phone with the Move stick the card is shifted right and its right
// part lies over the minimap. The card passes taps through, so the tap landed
// on the minimap and opened the world map instead of walking.
import { afterEach, describe, expect, it } from 'vitest';

import { passPromptTapsThroughHud } from './village-hooks.js';

const rect = (left, top, right, bottom) => () => ({
  left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top,
});

function setup() {
  document.body.innerHTML = '<div id="app"><canvas id="scene"></canvas><div id="hud-minimap"><canvas class="hud-minimap__canvas"></canvas></div></div>';
  const app = document.getElementById('app');
  const button = document.createElement('button');
  button.id = 'village-prompt';
  button.className = 'interaction-prompt village-prompt is-visible';
  button.innerHTML = '<span class="interaction-prompt__hint">Tap</span><span class="interaction-prompt__label">Pat</span>';
  app.appendChild(button);
  // Portrait phone with the stick: card x 153-377, y 518-576; minimap x 262-380, y 452-622.
  button.getBoundingClientRect = rect(153, 518, 377, 576);
  const scene = document.getElementById('scene');
  const minimap = document.querySelector('.hud-minimap__canvas');
  const sceneEvents = [];
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
    scene.addEventListener(type, (e) => sceneEvents.push([type, e.clientX, e.clientY]));
  }
  let mapOpens = 0;
  document.getElementById('hud-minimap').addEventListener('click', () => { mapOpens += 1; });
  const detach = passPromptTapsThroughHud(button, app);
  return { button, scene, minimap, sceneEvents, detach, mapOpens: () => mapOpens };
}

function pointer(target, type, x, y) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  target.dispatchEvent(ev);
  return ev;
}

let current = null;
afterEach(() => { current?.detach(); current = null; });

describe('village prompt card passes taps through HUD under it', () => {
  it('hands a tap on the card body over the minimap to the scene canvas, and the minimap does not open the map', () => {
    current = setup();
    pointer(current.minimap, 'pointerdown', 329, 547);
    pointer(current.minimap, 'pointerup', 329, 547);
    pointer(current.minimap, 'click', 329, 547);
    expect(current.sceneEvents).toEqual([['pointerdown', 329, 547], ['pointerup', 329, 547]]);
    expect(current.mapOpens()).toBe(0);
  });

  it('leaves a minimap tap outside the card alone', () => {
    current = setup();
    pointer(current.minimap, 'pointerdown', 321, 610);
    pointer(current.minimap, 'pointerup', 321, 610);
    pointer(current.minimap, 'click', 321, 610);
    expect(current.sceneEvents).toEqual([]);
    expect(current.mapOpens()).toBe(1);
  });

  it('leaves taps that already reach the scene canvas alone', () => {
    current = setup();
    pointer(current.scene, 'pointerdown', 200, 547);
    pointer(current.scene, 'pointerup', 200, 547);
    expect(current.sceneEvents).toEqual([['pointerdown', 200, 547], ['pointerup', 200, 547]]);
  });

  it('does not forward a tap on the Tap chip, and does nothing while the card is hidden', () => {
    current = setup();
    const chip = current.button.querySelector('.interaction-prompt__hint');
    pointer(chip, 'pointerdown', 186, 547);
    pointer(chip, 'pointerup', 186, 547);
    expect(current.sceneEvents).toEqual([]);
    current.button.hidden = true;
    pointer(current.minimap, 'pointerdown', 329, 547);
    pointer(current.minimap, 'pointerup', 329, 547);
    expect(current.sceneEvents).toEqual([]);
  });

  it('stops forwarding after dispose', () => {
    current = setup();
    current.detach();
    pointer(current.minimap, 'pointerdown', 329, 547);
    pointer(current.minimap, 'pointerup', 329, 547);
    expect(current.sceneEvents).toEqual([]);
    current.detach = () => {};
  });
});
