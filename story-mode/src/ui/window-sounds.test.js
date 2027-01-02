// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../audio/audio-manager.js';
import { registerProceduralSFX } from '../audio/audio-assets.js';
import { createSandboxState } from '../game/state.js';
import { createPauseController } from './pause-controller.js';
import { createWindowSounds } from './window-sounds.js';

const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

let played;
let sounds;
let pause;

beforeEach(() => {
  document.body.innerHTML = `
    <div id="panel-container"></div>
    <div id="pause-menu"><div class="pause-shell"></div></div>
    <div id="bug-panel"><textarea id="bug-text"></textarea><button id="bug-cancel"></button></div>
    <button id="hud-pause"></button><button id="pause-resume"></button>
    <button id="pause-journal"></button><button id="pause-story-log"></button>
    <button id="pause-bugs"></button><button id="pause-profile"></button>
    <button id="pause-close"></button><button id="fab-bug"></button>`;
  played = [];
  const playSFX = (id) => played.push(id);
  const state = createSandboxState();
  const panels = document.getElementById('panel-container');
  pause = createPauseController({
    getState: () => state, dispatch: vi.fn(), slot: 'freeplay', playSFX,
    updateHUD: vi.fn(), showToast: vi.fn(), persistState: vi.fn(), syncToolHUDVisibility: vi.fn(),
    isInterventionTargeting: () => false, isCropPaletteOpen: () => false,
    closePalette: vi.fn(), closePanelSheets: () => { panels.innerHTML = ''; },
  });
  sounds = createWindowSounds({ playSfx: playSFX });
});

afterEach(() => {
  sounds.dispose();
  pause.dispose();
  document.body.innerHTML = '';
});

/** Run one action and return only the sounds it made. */
async function soundsOf(action) {
  played.length = 0;
  action();
  await settle();
  return [...played];
}
const click = (id) => () => document.getElementById(id).click();

describe('Story Mode window sounds (issue 057)', () => {
  it('sounds the pause menu opening and every way it closes', async () => {
    for (const closer of ['pause-resume', 'pause-close', 'pause-menu']) {
      expect(await soundsOf(click('hud-pause'))).toEqual(['window_open']);
      expect(await soundsOf(click(closer))).toEqual(['window_close']);
    }
  });

  it.each(['pause-journal', 'pause-story-log', 'pause-bugs', 'pause-profile'])(
    'plays one open sound when %s replaces the pause menu, and one on close',
    async (button) => {
      await soundsOf(click('hud-pause'));
      expect(await soundsOf(click(button))).toEqual(['window_open']);
      const close = document.querySelector('#panel-container [data-close="true"]');
      expect(await soundsOf(() => close.click())).toEqual(['window_close']);
      // The sheet leaves the page after its slide-out; that is not a second close.
      expect(await soundsOf(() => close.closest('.panel-sheet').remove())).toEqual([]);
    },
  );

  it('sounds the bug report panel opening and cancelling', async () => {
    expect(await soundsOf(click('fab-bug'))).toEqual(['window_open']);
    expect(await soundsOf(click('bug-cancel'))).toEqual(['window_close']);
  });

  it('covers windows mounted on the page itself, such as the quest log and trade panel', async () => {
    const sheet = document.createElement('div');
    sheet.className = 'panel-sheet is-open';
    expect(await soundsOf(() => document.body.append(sheet))).toEqual(['window_open']);
    expect(await soundsOf(() => sheet.classList.remove('is-open'))).toEqual(['window_close']);
    expect(await soundsOf(() => sheet.remove())).toEqual([]);
  });

  it('stays silent while an open window redraws or a toast appears', async () => {
    const sheet = document.createElement('div');
    sheet.className = 'panel-sheet is-open';
    await soundsOf(() => document.getElementById('panel-container').append(sheet));
    expect(await soundsOf(() => {
      sheet.innerHTML = '<p>new</p>';
      sheet.classList.add('is-dragging');
      document.body.append(document.createElement('div'));
    })).toEqual([]);
  });

  it('stops after dispose', async () => {
    sounds.dispose();
    expect(await soundsOf(click('hud-pause'))).toEqual([]);
  });

  it('obeys mute and the sound effects volume', () => {
    const manager = new AudioManager();
    registerProceduralSFX(manager);
    manager.audioContext = { destination: {} };
    for (const id of ['window_open', 'window_close']) {
      const volumes = [];
      manager.sfxProceduralRegistry.set(id, (ctx, dest, vol) => volumes.push(vol));
      expect(manager.playSFX(id)).toBe(true);
      manager.setSFXVolume(0);
      manager.playSFX(id);
      expect(volumes[0]).toBeGreaterThan(0);
      expect(volumes[1]).toBe(0);
      manager.setSFXVolume(1);
      manager.setMuted(true);
      expect(manager.playSFX(id)).toBe(false);
      manager.setMuted(false);
      expect(volumes).toHaveLength(2);
    }
  });
});
