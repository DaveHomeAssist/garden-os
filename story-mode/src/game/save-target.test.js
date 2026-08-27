import { describe, expect, it } from 'vitest';

import {
  FREEPLAY_SAVE_TARGET,
  STORY_SAVE_SLOT_COUNT,
  campaignStorageKey,
  isPersistentSaveTarget,
  isStorySaveSlot,
  saveBackupFilename,
  saveTargetDescription,
  seasonStorageKey,
} from './save-target.js';

describe('save target contract', () => {
  it('keeps exactly three numeric Story Mode slots', () => {
    expect(STORY_SAVE_SLOT_COUNT).toBe(3);
    expect([0, 1, 2].every(isStorySaveSlot)).toBe(true);
    expect(isStorySaveSlot(3)).toBe(false);
    expect(isStorySaveSlot(FREEPLAY_SAVE_TARGET)).toBe(false);
  });

  it('accepts only Story Mode slots and the fixed Free Play target', () => {
    expect(isPersistentSaveTarget(0)).toBe(true);
    expect(isPersistentSaveTarget(FREEPLAY_SAVE_TARGET)).toBe(true);
    expect(isPersistentSaveTarget('another-world')).toBe(false);
    expect(isPersistentSaveTarget(-1)).toBe(false);
  });

  it('maps Free Play to keys that cannot collide with Story Mode', () => {
    expect(campaignStorageKey(0)).toBe('gos-story-slot-0-campaign');
    expect(seasonStorageKey(0)).toBe('gos-story-slot-0-season');
    expect(campaignStorageKey(FREEPLAY_SAVE_TARGET)).toBe('gos-freeplay-campaign');
    expect(seasonStorageKey(FREEPLAY_SAVE_TARGET)).toBe('gos-freeplay-season');
    expect(campaignStorageKey('unknown')).toBeNull();
  });

  it('provides mode-aware copy and backup filenames', () => {
    expect(saveTargetDescription(1)).toBe('save slot');
    expect(saveTargetDescription(FREEPLAY_SAVE_TARGET)).toBe('Free Play world');
    expect(saveBackupFilename(1, '2026-08-27')).toBe('garden-os-save-slot-2-2026-08-27.json');
    expect(saveBackupFilename(FREEPLAY_SAVE_TARGET, '2026-08-27')).toBe('garden-os-freeplay-2026-08-27.json');
  });
});
