import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { AudioManager } from './audio-manager.js';
import { registerProceduralSFX } from './audio-assets.js';

// 12-04 list #10: every sound id the game asks for must be registered, or
// playSFX returns false and the action is silent (harvest_chime was missing).
describe('SFX coverage', () => {
  it('registers every sound id referenced by the UI', () => {
    const manager = new AudioManager();
    registerProceduralSFX(manager);
    const files = ['../ui/ui-binder.js', '../ui/pause-controller.js', '../ui/quest-controller.js', '../ui/keys-help.js', '../ui/window-sounds.js'];
    const ids = new Set();
    for (const file of files) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8');
      for (const m of src.matchAll(/(?:playSFX|playSfx)\??\.?\(\s*'([a-z_]+)'/g)) ids.add(m[1]);
      for (const m of src.matchAll(/^\s+[A-Z_]+: '([a-z_]+)',$/gm)) {
        if (/SFX/.test(src.slice(Math.max(0, m.index - 400), m.index))) ids.add(m[1]);
      }
    }
    expect(ids.has('harvest_chime')).toBe(true);
    expect(ids.has('remove_crop')).toBe(true);
    expect(ids.has('window_close')).toBe(true);
    const missing = [...ids].filter((id) => !manager.sfxRegistry.has(id));
    expect(missing).toEqual([]);
  });
});
