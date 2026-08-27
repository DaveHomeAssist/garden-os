export const STORY_SAVE_SLOT_COUNT = 3;
export const FREEPLAY_SAVE_TARGET = 'freeplay';

export function isStorySaveSlot(target) {
  return Number.isInteger(target) && target >= 0 && target < STORY_SAVE_SLOT_COUNT;
}

export function isPersistentSaveTarget(target) {
  return isStorySaveSlot(target) || target === FREEPLAY_SAVE_TARGET;
}

export function campaignStorageKey(target) {
  if (isStorySaveSlot(target)) return `gos-story-slot-${target}-campaign`;
  if (target === FREEPLAY_SAVE_TARGET) return 'gos-freeplay-campaign';
  return null;
}

export function seasonStorageKey(target) {
  if (isStorySaveSlot(target)) return `gos-story-slot-${target}-season`;
  if (target === FREEPLAY_SAVE_TARGET) return 'gos-freeplay-season';
  return null;
}

export function saveTargetDescription(target) {
  return target === FREEPLAY_SAVE_TARGET ? 'Free Play world' : 'save slot';
}

export function saveBackupFilename(target, stamp) {
  if (target === FREEPLAY_SAVE_TARGET) return `garden-os-freeplay-${stamp}.json`;
  if (isStorySaveSlot(target)) return `garden-os-save-slot-${target + 1}-${stamp}.json`;
  return `garden-os-save-${stamp}.json`;
}
