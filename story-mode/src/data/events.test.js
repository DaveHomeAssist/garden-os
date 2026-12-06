import { describe, expect, it } from 'vitest';

import { drawEvent, getMonthlyEvents, SANDBOX_CHAPTER } from './events.js';

describe('getMonthlyEvents', () => {
  it('applies month-specific rotation rules', () => {
    const springMonth1 = getMonthlyEvents('spring', 1, 6, []).map((event) => event.id);
    const summerMonth2 = getMonthlyEvents('summer', 2, 6, []).map((event) => event.id);

    expect(springMonth1).toContain('S01');
    expect(springMonth1).not.toContain('U05');
    expect(summerMonth2).toContain('U05');
    expect(summerMonth2).not.toContain('S01');
  });

  it('filters already drawn events and respects chapter gating', () => {
    const fallPool = getMonthlyEvents('fall', 3, 2, ['F01']).map((event) => event.id);
    expect(fallPool).not.toContain('F01');
  });

  it('draws weather, critter, and neighbor events for Free Play chapter 99', () => {
    const pool = getMonthlyEvents('spring', 1, SANDBOX_CHAPTER, []);
    expect(pool.length).toBeGreaterThan(0);
    expect(pool.every((event) => ['weather', 'critter', 'neighbor'].includes(event.category))).toBe(true);
    expect(pool.map((event) => event.id)).toContain('S01');
    const first = drawEvent('spring', SANDBOX_CHAPTER, [], 1, 'freeplay:0:99');
    const again = drawEvent('spring', SANDBOX_CHAPTER, [], 1, 'freeplay:0:99');
    expect(first?.id).toBeTruthy();
    expect(again?.id).toBe(first.id);
    expect(getMonthlyEvents('spring', 2, SANDBOX_CHAPTER, []).map((event) => event.id)).not.toContain('S01');
  });

  it('uses the sandbox pool for a finished story that is still on its chapter', () => {
    const story = getMonthlyEvents('spring', 1, 1, []).map((event) => event.id);
    const shared = getMonthlyEvents('spring', 1, 1, [], { sandboxRules: true }).map((event) => event.id);
    const sandbox = getMonthlyEvents('spring', 1, SANDBOX_CHAPTER, []).map((event) => event.id);
    expect(shared).toEqual(sandbox);
    expect(shared).not.toEqual(story);
    const drawn = drawEvent('spring', 12, [], 1, 'freeplay:0:12', { sandboxRules: true });
    expect(['weather', 'critter', 'neighbor']).toContain(drawn?.category);
  });

  it('keeps story chapter pools on their own chapter lists', () => {
    const story = getMonthlyEvents('spring', 1, 1, []).map((event) => event.id);
    expect(story).toContain('S01');
    expect(story).not.toEqual(getMonthlyEvents('spring', 1, SANDBOX_CHAPTER, []).map((event) => event.id));
  });

  it('keeps unrestricted events available across the season', () => {
    const month1 = getMonthlyEvents('summer', 1, 12, []).map((event) => event.id);
    const month3 = getMonthlyEvents('summer', 3, 12, []).map((event) => event.id);

    expect(month1).toContain('U06');
    expect(month3).toContain('U06');
  });
});
