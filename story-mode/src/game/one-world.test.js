// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { createGameState, createSandboxState } from './state.js';
import { resetSafeStorageForTests } from './safe-storage.js';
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
  resetSafeStorageForTests();
});

function blockedWindow(search = '') {
  return {
    location: { search },
    get localStorage() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
  };
}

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

  it('does not throw when reading localStorage itself is blocked', () => {
    expect(readOneWorldFlag(blockedWindow())).toBe(false);
    expect(readOneWorldFlag(blockedWindow('?oneworld=1'))).toBe(true);
    expect(readOneWorldFlag(blockedWindow('?oneworld=0'))).toBe(false);
  });

  it('does not throw on startup when the page localStorage getter throws', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    });
    try {
      expect(isOneWorldEnabled()).toBe(false);
      expect(readOneWorldFlag()).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
      else delete globalThis.localStorage;
    }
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
