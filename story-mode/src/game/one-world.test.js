// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { createGameState, createSandboxState } from './state.js';
import {
  ONE_WORLD_STORAGE_KEY,
  campaignMayUseVillage,
  isOneWorldEnabled,
  readOneWorldFlag,
  setOneWorldEnabled,
} from './one-world.js';

afterEach(() => {
  setOneWorldEnabled(undefined);
  localStorage.clear();
});

function fakeWindow({ search = '', stored = null } = {}) {
  const jar = new Map();
  if (stored != null) jar.set(ONE_WORLD_STORAGE_KEY, stored);
  return {
    location: { search },
    localStorage: {
      getItem: (key) => (jar.has(key) ? jar.get(key) : null),
      setItem: (key, value) => { jar.set(key, String(value)); },
    },
  };
}

describe('one-world flag', () => {
  it('is off unless the query or localStorage turns it on', () => {
    expect(readOneWorldFlag(fakeWindow())).toBe(false);
    expect(readOneWorldFlag(fakeWindow({ stored: '1' }))).toBe(true);
    expect(readOneWorldFlag(fakeWindow({ stored: '0' }))).toBe(false);
  });

  it('?oneworld=1 sticks, and ?oneworld=0 clears it', () => {
    const on = fakeWindow({ search: '?oneworld=1' });
    expect(readOneWorldFlag(on)).toBe(true);
    expect(on.localStorage.getItem(ONE_WORLD_STORAGE_KEY)).toBe('1');
    expect(readOneWorldFlag(fakeWindow({ search: '', stored: on.localStorage.getItem(ONE_WORLD_STORAGE_KEY) }))).toBe(true);

    const off = fakeWindow({ search: '?oneworld=0', stored: '1' });
    expect(readOneWorldFlag(off)).toBe(false);
    expect(off.localStorage.getItem(ONE_WORLD_STORAGE_KEY)).toBe('0');
  });

  it('lets tests force the flag without touching storage', () => {
    expect(isOneWorldEnabled()).toBe(false);
    setOneWorldEnabled(true);
    expect(isOneWorldEnabled()).toBe(true);
    setOneWorldEnabled(undefined);
    expect(isOneWorldEnabled()).toBe(false);
  });

  it('opens the village to story saves only while the flag is on', () => {
    const story = createGameState().campaign;
    const freePlay = createSandboxState().campaign;
    expect(campaignMayUseVillage(story)).toBe(false);
    expect(campaignMayUseVillage(freePlay)).toBe(true);
    setOneWorldEnabled(true);
    expect(campaignMayUseVillage(story)).toBe(true);
    expect(campaignMayUseVillage(freePlay)).toBe(true);
    expect(campaignMayUseVillage(null)).toBe(false);
  });
});
