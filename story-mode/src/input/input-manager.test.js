// @vitest-environment jsdom
// PR 145 review, Dec 29 2026: Cmd+Z in the garden left the camera spinning.
// macOS sends no keyup for a letter while Cmd is down, and a window that loses
// focus gets no keyup at all, so the key stayed "held" for good.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InputManager } from './input-manager.js';

let input;
const press = (type, key, extra = {}) => document.body.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, ...extra }));

beforeEach(() => { input = new InputManager(document.body); });
afterEach(() => { input.dispose(); });

describe('held keys', () => {
  it.each(['metaKey', 'ctrlKey', 'altKey'])('a letter pressed with %s is a shortcut, not a held key', (modifier) => {
    press('keydown', 'z', { [modifier]: true });
    expect(input.isKeyHeld('z')).toBe(false);
  });

  it('still tracks plain and shifted letters until they are released', () => {
    press('keydown', 'z');
    expect(input.isKeyHeld('z')).toBe(true);
    press('keyup', 'z');
    expect(input.isKeyHeld('z')).toBe(false);
    press('keydown', 'W', { shiftKey: true });
    expect(input.isKeyHeld('w')).toBe(true);
  });

  it('lets go of every key when the window loses focus', () => {
    press('keydown', 'z');
    press('keydown', 'w');
    window.dispatchEvent(new Event('blur'));
    expect(input.isKeyHeld('z')).toBe(false);
    expect(input.isKeyHeld('w')).toBe(false);
  });

  it('lets go of a key that was already down when Cmd was pressed (its keyup never comes on a Mac)', () => {
    press('keydown', 'z');
    press('keydown', 'Meta', { metaKey: true });
    press('keyup', 'Meta');
    expect(input.isKeyHeld('z')).toBe(false);
    press('keydown', 'z', { repeat: true }); // still physically down: key repeat picks it up again
    expect(input.isKeyHeld('z')).toBe(true);
  });

  it('still fires an action bound to a modifier combination', () => {
    const undo = vi.fn();
    input.registerAction('undo', { keys: ['Meta+z'] });
    input.on('undo', undo);
    press('keydown', 'z', { metaKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('stops listening for blur once disposed', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    input.dispose();
    expect(removed.mock.calls.map(([type]) => type)).toContain('blur');
    removed.mockRestore();
  });
});
