// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createInteractionPrompt, dodgeHudRects, isPhoneViewport, placePromptClear } from './interaction-prompt.js';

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
