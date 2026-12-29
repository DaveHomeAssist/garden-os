// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInteractionPrompt, dockedRightPanelLeft, dodgeHudRects, isPhoneViewport, keepPromptClearOfDock, placePromptClear } from './interaction-prompt.js';

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  window.matchMedia = vi.fn(() => ({ matches: false }));
});

describe('interaction prompt', () => {
  it('uses a named native button and keeps hidden state out of the accessibility tree', () => {
    const prompt = createInteractionPrompt({
      container: document.getElementById('app'),
      onActivate: vi.fn(),
    });

    expect(prompt.element.tagName).toBe('BUTTON');
    expect(prompt.element.hidden).toBe(true);
    expect(prompt.element.getAttribute('aria-hidden')).toBe('true');

    prompt.update({ x: 120, y: 240, label: 'Talk to Calvin', visible: true });

    expect(prompt.element.hidden).toBe(false);
    expect(prompt.element.classList.contains('is-visible')).toBe(true);
    expect(prompt.element.getAttribute('aria-label')).toBe('Interact: Talk to Calvin');
    expect(prompt.element.style.left).toBe('120px');
    expect(prompt.element.style.top).toBe('240px');
  }, 15_000);

  it('routes activation and presents coarse-pointer copy', () => {
    window.matchMedia = vi.fn(() => ({ matches: true }));
    const onActivate = vi.fn();
    const prompt = createInteractionPrompt({ container: document.getElementById('app'), onActivate });

    prompt.update({ x: 10, y: 20, label: 'Open gate', visible: true });
    prompt.element.click();

    expect(prompt.element.classList.contains('is-coarse')).toBe(true);
    expect(prompt.element.getAttribute('aria-label')).toBe('Tap: Open gate');
    expect(onActivate).toHaveBeenCalledTimes(1);
  }, 15_000);
});

const viewport = { width: 1024, height: 768 };
const size = { width: 180, height: 44 };
// Gardener standing at screen (512, 420), head at 340.
const gardener = { x: 512, top: 340, bottom: 426, halfWidth: 32 };

describe('a prompt floating over the bed', () => {
  const setup = (claims) => {
    const onActivate = vi.fn();
    const claimClick = vi.fn(() => claims);
    const prompt = createInteractionPrompt({ container: document.getElementById('app'), onActivate, claimClick });
    prompt.update({ x: 120, y: 240, label: 'Inspect Calvin', visible: true });
    const click = (clientX, clientY) => prompt.element.querySelector('.interaction-prompt__hint')
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY }));
    return { onActivate, claimClick, click };
  };

  it('lets the bed square behind it take a click', () => {
    const { onActivate, claimClick, click } = setup(true);
    click(130, 236);
    expect(claimClick).toHaveBeenCalledWith(130, 236);
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('still activates when nothing behind it wants the click', () => {
    const { onActivate, click } = setup(false);
    click(130, 236);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('always activates from the keyboard, which clicks at 0,0', () => {
    const { onActivate, claimClick, click } = setup(true);
    click(0, 0);
    expect(claimClick).not.toHaveBeenCalled();
    expect(onActivate).toHaveBeenCalledTimes(1);
  });
});

describe('placePromptClear (prompt must not cover the character)', () => {
  it('keeps the usual spot when the target is away from the gardener', () => {
    const box = placePromptClear({ x: 200, y: 300 }, size, gardener, viewport);
    expect(box.placement).toBe('anchor');
    expect(box.left).toBe(110);
    expect(box.top).toBeCloseTo(300 - 44 * 1.15, 5);
  });

  it('lifts the prompt above the head when the gardener stands on the target', () => {
    const box = placePromptClear({ x: 515, y: 410 }, size, gardener, viewport);
    expect(box.placement).toBe('above');
    expect(box.top + size.height).toBeLessThanOrEqual(gardener.top);
    expect(box.left + size.width / 2).toBe(gardener.x);
  });

  it('drops it below the feet when there is no room above', () => {
    const high = { x: 512, top: 20, bottom: 100, halfWidth: 30 };
    const box = placePromptClear({ x: 512, y: 90 }, size, high, viewport);
    expect(box.placement).toBe('below');
    expect(box.top).toBeGreaterThanOrEqual(high.bottom);
  });

  it('never overlaps the character box in any of those cases, and stays on screen', () => {
    const anchors = [{ x: 512, y: 380 }, { x: 540, y: 430 }, { x: 480, y: 350 }, { x: 1020, y: 5 }];
    anchors.forEach((anchor) => {
      const box = placePromptClear(anchor, size, gardener, viewport);
      const overlaps = box.left < gardener.x + gardener.halfWidth && box.left + size.width > gardener.x - gardener.halfWidth
        && box.top < gardener.bottom && box.top + size.height > gardener.top;
      expect(overlaps, JSON.stringify(anchor)).toBe(false);
      expect(box.left).toBeGreaterThanOrEqual(6);
      expect(box.left + size.width).toBeLessThanOrEqual(viewport.width - 6);
      expect(box.top).toBeGreaterThanOrEqual(6);
    });
  });

  it('is deterministic and ignores a missing character box', () => {
    const a = placePromptClear({ x: 515, y: 410 }, size, gardener, viewport);
    expect(placePromptClear({ x: 515, y: 410 }, size, gardener, viewport)).toEqual(a);
    expect(placePromptClear({ x: 515, y: 410 }, size, null, viewport).placement).toBe('anchor');
  });
});

describe('createInteractionPrompt', () => {
  it('places the button with explicit left/top and records the placement', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const prompt = createInteractionPrompt({ container: host, onActivate: () => {} });
    prompt.update({ x: 300, y: 300, label: 'Travel: Your Garden', visible: true, avoid: { x: 300, top: 250, bottom: 330, halfWidth: 30 } });
    expect(prompt.element.hidden).toBe(false);
    expect(prompt.element.classList.contains('is-placed')).toBe(true);
    expect(prompt.element.dataset.placement).toBeTruthy();
    expect(prompt.element.style.left).toMatch(/px$/);
    prompt.dispose();
    host.remove();
  });
});

describe('dodgeHudRects (phone prompt must not sit on HUD buttons)', () => {
  const phone = { width: 390, height: 844 };
  const size = { width: 130, height: 44 };
  // "Back to village" on a 390px phone, top right.
  const back = { left: 236, top: 88, right: 378, bottom: 132 };
  const overlap = (b, r) => b.left < r.right && b.left + size.width > r.left && b.top < r.bottom && b.top + size.height > r.top;

  it('stacks the prompt below the Back to village button when they overlap', () => {
    const box = { left: 230, top: 80 };
    const out = dodgeHudRects(box, size, [back], phone);
    expect(out.moved).toBe(true);
    expect(overlap(out, back)).toBe(false);
    expect(out.top + size.height <= back.top || out.top >= back.bottom || out.left >= back.right || out.left + size.width <= back.left).toBe(true);
  });

  it('leaves a clear prompt where it is', () => {
    const box = { left: 40, top: 400 };
    expect(dodgeHudRects(box, size, [back], phone)).toEqual({ left: 40, top: 400, moved: false });
  });

  it('clears every HUD box and stays on screen', () => {
    const crops = { left: 300, top: 40, right: 378, bottom: 80 };
    const menu = { left: 12, top: 12, right: 56, bottom: 56 };
    const out = dodgeHudRects({ left: 250, top: 70 }, size, [back, crops, menu], phone);
    for (const r of [back, crops, menu]) expect(overlap(out, r)).toBe(false);
    expect(out.left).toBeGreaterThanOrEqual(6);
    expect(out.left + size.width).toBeLessThanOrEqual(phone.width - 6);
  });

  it('prefers a spot that also stays off the gardener', () => {
    const avoid = { x: 295, top: 140, bottom: 260, halfWidth: 30 };
    const out = dodgeHudRects({ left: 230, top: 80 }, size, [back], phone, avoid);
    expect(overlap(out, back)).toBe(false);
    const onChar = out.left < avoid.x + avoid.halfWidth && out.left + size.width > avoid.x - avoid.halfWidth
      && out.top < avoid.bottom && out.top + size.height > avoid.top;
    expect(onChar).toBe(false);
  });

  it('treats phones (portrait and landscape) as phone viewports, not desktop', () => {
    expect(isPhoneViewport({ width: 390, height: 844 })).toBe(true);
    expect(isPhoneViewport({ width: 844, height: 390 })).toBe(true);
    expect(isPhoneViewport({ width: 1280, height: 720 })).toBe(false);
    expect(isPhoneViewport({ width: 820, height: 1180 })).toBe(false);
  });
});

describe('keepPromptClearOfDock (Q-004: tablet Skills dock clips yard prompts)', () => {
  // 820x1180 portrait tablet, Skills docked at x 480-820.
  const portrait = { width: 820, height: 1180 };
  // 1180x820 landscape tablet, Skills docked at x 840-1180.
  const landscape = { width: 1180, height: 820 };

  it('moves "Tap Pet ARIA" out from under the docked Skills panel at 820x1180', () => {
    const aria = { width: 122, height: 46 };
    const out = keepPromptClearOfDock({ left: 631, top: 150 }, aria, portrait, 480);
    expect(out.moved).toBe(true);
    expect(out.left + aria.width).toBeLessThanOrEqual(480 - 6);
    expect(out.left).toBeGreaterThanOrEqual(6);
  });

  it('moves a prompt that runs under the docked panel at 1180x820', () => {
    const can = { width: 253, height: 46 };
    const out = keepPromptClearOfDock({ left: 921, top: 375 }, can, landscape, 840);
    expect(out.moved).toBe(true);
    expect(out.left + can.width).toBeLessThanOrEqual(840 - 6);
  });

  it('leaves a prompt that is already clear of the docked panel where it is', () => {
    const out = keepPromptClearOfDock({ left: 120, top: 150 }, { width: 240, height: 46 }, landscape, 840);
    expect(out).toEqual({ left: 120, moved: false });
  });

  it('clamps to the left edge (left >= EDGE) instead of pushing the prompt off screen', () => {
    // Prompt wider than the space left of the dock: stays at the left edge.
    const wide = { width: 500, height: 46 };
    const out = keepPromptClearOfDock({ left: 300, top: 150 }, wide, portrait, 480);
    expect(out.left).toBe(6);
    const neg = keepPromptClearOfDock({ left: -115, top: 150 }, { width: 243, height: 46 }, landscape, null);
    expect(neg.left).toBe(6);
  });

  it('without a docked panel only keeps the prompt inside the viewport', () => {
    const size = { width: 243, height: 46 };
    expect(keepPromptClearOfDock({ left: 1000, top: 10 }, size, landscape, null).left).toBe(1180 - 243 - 6);
    expect(keepPromptClearOfDock({ left: 16, top: 10 }, size, landscape, null)).toEqual({ left: 16, moved: false });
  });
});

describe('dockedRightPanelLeft', () => {
  function mount(sheetRect, viewport) {
    document.body.innerHTML = '<div id="viewport"></div><div id="panel-container"><div id="backpack-panel" class="panel-sheet is-open"></div></div>';
    const host = document.getElementById('viewport');
    host.getBoundingClientRect = () => ({ left: 0, top: 0, width: viewport.width, height: viewport.height, right: viewport.width, bottom: viewport.height });
    const sheet = document.getElementById('backpack-panel');
    sheet.getBoundingClientRect = () => ({ ...sheetRect, width: sheetRect.right - sheetRect.left, height: sheetRect.bottom - sheetRect.top });
    return host;
  }

  it('returns the left edge of a right-docked Skills sheet on a tablet', () => {
    const host = mount({ left: 480, right: 820, top: 0, bottom: 1180 }, { width: 820, height: 1180 });
    expect(dockedRightPanelLeft(host)).toBe(480);
  });

  it('ignores a phone bottom sheet and a closed sheet', () => {
    const host = mount({ left: 0, right: 390, top: 420, bottom: 844 }, { width: 390, height: 844 });
    expect(dockedRightPanelLeft(host)).toBeNull();
    const host2 = mount({ left: 840, right: 1180, top: 0, bottom: 820 }, { width: 1180, height: 820 });
    document.getElementById('backpack-panel').classList.remove('is-open');
    expect(dockedRightPanelLeft(host2)).toBeNull();
  });

  it('returns null when no sheet is open', () => {
    document.body.innerHTML = '<div id="viewport"></div><div id="panel-container"></div>';
    expect(dockedRightPanelLeft(document.getElementById('viewport'))).toBeNull();
  });
});

describe('placed prompt transform (Q-004 left-edge clip)', () => {
  it('does not transition transform on a placed prompt, so it never holds the centring translate', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../assets/css/hud-interactions.css'), 'utf8');
    const rule = css.match(/\.interaction-prompt\.is-placed\.is-coarse\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule[1]).toMatch(/transform:\s*none/);
    expect(rule[1]).toMatch(/transition:\s*opacity/);
    expect(rule[1]).not.toMatch(/transition:[^;]*transform/);
  });
});
