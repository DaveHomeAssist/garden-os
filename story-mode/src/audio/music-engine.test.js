// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AudioManager } from './audio-manager.js';
import {
  MUSIC_TRACKS,
  createMusicPlayer,
  getMusicTrackMeta,
  midiToHz,
  resolveContextTrack,
} from './music-engine.js';
import { createSandboxState } from '../game/state.js';
import { createPauseController } from '../ui/pause-controller.js';

function createMockAudioContext() {
  const oscillators = [];
  const gains = [];
  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  return {
    state: 'running',
    currentTime: 0,
    sampleRate: 44100,
    destination: {},
    oscillators,
    gains,
    async resume() {},
    async suspend() {},
    async close() {},
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: makeParam(440),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      const g = {
        gain: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(g);
      return g;
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(1200),
        Q: makeParam(0.7),
        connect: vi.fn(),
      };
    },
    createDelay() {
      return {
        delayTime: makeParam(0.25),
        connect: vi.fn(),
      };
    },
    createDynamicsCompressor() {
      return {
        threshold: makeParam(-16),
        ratio: makeParam(3),
        attack: makeParam(0.01),
        release: makeParam(0.18),
        connect: vi.fn(),
      };
    },
    createBuffer(channels, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    createBufferSource() {
      return {
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('procedural music engine', () => {
  it('exposes 6 original tracks with metadata and accurate MIDI pitch conversion', () => {
    expect(MUSIC_TRACKS).toHaveLength(6);
    expect(MUSIC_TRACKS.map((t) => t.id)).toEqual([
      'spring_sprouts',
      'summer_block',
      'fall_harvest',
      'winter_frost',
      'village_stroll',
      'festival_jam',
    ]);
    expect(Math.round(midiToHz(69))).toBe(440);
    expect(Math.round(midiToHz(81))).toBe(880);
    expect(getMusicTrackMeta('summer_block')?.title).toBe('South Philly Sun');
  });

  it('resolves context tracks for seasons, village, harvest, and festivals', () => {
    expect(resolveContextTrack({ season: 'spring', zoneId: 'player_plot', phase: 'PLANNING' })).toBe('spring_sprouts');
    expect(resolveContextTrack({ season: 'summer', zoneId: 'player_plot', phase: 'EARLY_SEASON' })).toBe('summer_block');
    expect(resolveContextTrack({ season: 'fall', zoneId: 'player_plot', phase: 'MID_SEASON' })).toBe('fall_harvest');
    expect(resolveContextTrack({ season: 'winter', zoneId: 'player_plot', phase: 'PLANNING' })).toBe('winter_frost');
    expect(resolveContextTrack({ season: 'spring', zoneId: 'village', phase: 'PLANNING', festivalActive: false })).toBe('village_stroll');
    expect(resolveContextTrack({ season: 'spring', zoneId: 'village', phase: 'PLANNING', festivalActive: true })).toBe('festival_jam');
    expect(resolveContextTrack({ season: 'fall', zoneId: 'player_plot', phase: 'HARVEST' })).toBe('festival_jam');
  });

  it('schedules notes cleanly on AudioContext, switches tracks, and integrates with AudioManager.setMusicNode', async () => {
    const ctx = createMockAudioContext();
    vi.stubGlobal('AudioContext', function MockCtx() { return ctx; });
    const manager = new AudioManager();
    await manager.init();

    const player = createMusicPlayer(manager.audioContext);
    manager.setMusicNode(player.node);
    expect(player.node.connect).toHaveBeenCalledWith(manager.musicGain);

    expect(player.playTrack('spring_sprouts')).toBe(true);
    expect(player.isPlaying()).toBe(true);
    expect(player.getCurrentTrack()?.id).toBe('spring_sprouts');
    expect(ctx.oscillators.length).toBeGreaterThan(0);

    expect(player.playTrack('village_stroll')).toBe(true);
    expect(player.getCurrentTrack()?.id).toBe('village_stroll');

    expect(player.playTrack('nonexistent')).toBe(false);

    player.stop();
    expect(player.isPlaying()).toBe(false);
    expect(player.getCurrentTrack()).toBeNull();

    player.dispose();
    manager.dispose();
  });

  it('wires the Pause menu Jukebox button to cycle soundtrack modes', () => {
    document.body.innerHTML = `
      <div id="pause-menu"><div class="pause-shell">
        <button id="pause-music" type="button">
          <span data-pause-music-icon>♫</span>
          <span data-pause-music-title></span>
          <span data-pause-music-copy></span>
        </button>
      </div></div>
    `;
    let mode = 'auto';
    const showToast = vi.fn();
    const controller = createPauseController({
      getState: () => createSandboxState(),
      dispatch: vi.fn(),
      slot: 'freeplay',
      updateHUD: vi.fn(),
      showToast,
      syncToolHUDVisibility: vi.fn(),
      isInterventionTargeting: () => false,
      isCropPaletteOpen: () => false,
      closePalette: vi.fn(),
      closePanelSheets: vi.fn(),
      getMusicStatus: () => (mode === 'off'
        ? { mode: 'off', trackId: null, trackTitle: null, trackSubtitle: null }
        : { mode, trackId: 'summer_block', trackTitle: 'South Philly Sun', trackSubtitle: 'Summer · Golden-hour lo-fi groove' }),
      cycleMusicMode: () => {
        mode = mode === 'auto' ? 'summer_block' : mode === 'summer_block' ? 'off' : 'auto';
        return mode === 'off'
          ? { mode: 'off', trackId: null, trackTitle: null, trackSubtitle: null }
          : { mode, trackId: 'summer_block', trackTitle: 'South Philly Sun', trackSubtitle: 'Summer · Golden-hour lo-fi groove' };
      },
    });

    controller.toggle();
    expect(document.querySelector('[data-pause-music-title]').textContent).toBe('Music: Auto (South Philly Sun)');

    document.getElementById('pause-music').click();
    expect(document.querySelector('[data-pause-music-title]').textContent).toBe('Track: South Philly Sun');
    expect(showToast).toHaveBeenCalledWith('Now playing: South Philly Sun', 1800);

    document.getElementById('pause-music').click();
    expect(document.querySelector('[data-pause-music-title]').textContent).toBe('Music: Off');
    expect(document.querySelector('[data-pause-music-icon]').textContent).toBe('✕');

    controller.dispose();
  });
});
