/**
 * Garden OS Procedural Music Engine — Web Audio API soundtrack synthesizer.
 *
 * Six original, 8-bar multi-voice compositions (warm Rhodes keys, acoustic
 * pluck/kalimba & vibrato lead, upright/sub bass, tape-style echo bus, and
 * soft brushed lo-fi percussion). 100% offline, deterministic, zero external
 * audio file dependencies.
 */

const MIDI_A4 = 69;

export function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - MIDI_A4) / 12);
}

/** Deterministic white/pink-ish noise buffer for brushed drums (no Math.random). */
function createDeterministicNoiseBuffer(ctx, durationSec = 0.5) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x517cc1b7;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0x7fffffff) - 1;
  }
  return buffer;
}

// ---------------------------------------------------------------------------
// Track Catalog (8 bars = 64 eighth-note steps per loop)
// ---------------------------------------------------------------------------
// Each chord array has 8 chords (one per bar, 8 eighth-note steps each).
// Bass array has 16 entries (two half-bar roots/walks per bar; null = rest).
// Melody array has 64 entries (eighth-note steps; midi number or null).
// Counter/sparkle array (optional) has 64 entries for harmonic texture.
// Drum patterns are 8-step (1-bar) arrays of velocities (0..1).

const TRACK_DATA = {
  spring_sprouts: {
    id: 'spring_sprouts',
    title: 'Porch Coffee & First Sprouts',
    subtitle: 'Spring · Warm acoustic Rhodes & kalimba',
    bpm: 92,
    swing: 0.14,
    leadVoice: 'pluck',
    echoWet: 0.2,
    // Cmaj9 | Am9 | Fmaj7 | G13 | Em7 | Am9 | Dm9 | G9sus4
    chords: [
      [60, 64, 67, 71, 74],
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 69],
      [55, 59, 62, 65, 69],
      [52, 55, 59, 62, 67],
      [57, 60, 64, 67, 71],
      [50, 53, 57, 60, 64],
      [55, 60, 62, 65, 69],
    ],
    bass: [
      48, 48, 45, 43, 41, 41, 43, 47,
      40, 43, 45, 48, 50, 45, 43, 43,
    ],
    melody: [
      // Bar 1 (Cmaj9)         Bar 2 (Am9)
      76, null, 79, 76, null, 74, 72, null,
      71, null, 72, 74, null, 76, null, null,
      // Bar 3 (Fmaj7)         Bar 4 (G13)
      72, null, 74, 76, 79, null, 76, 74,
      74, null, null, 72, 71, null, 67, null,
      // Bar 5 (Em7)           Bar 6 (Am9)
      71, null, 74, 76, null, 79, 81, null,
      79, null, 76, 74, null, 72, null, null,
      // Bar 7 (Dm9)           Bar 8 (G9sus4)
      74, null, 76, 74, 72, null, 69, null,
      72, null, 74, null, 76, null, 74, null,
    ],
    drums: {
      kick: [0.75, 0, 0, 0.35, 0, 0.55, 0, 0],
      rim: [0, 0, 0.55, 0, 0, 0, 0.5, 0],
      hat: [0.35, 0.2, 0.4, 0.22, 0.35, 0.2, 0.42, 0.25],
    },
  },

  summer_block: {
    id: 'summer_block',
    title: 'South Philly Sun',
    subtitle: 'Summer · Golden-hour lo-fi groove',
    bpm: 98,
    swing: 0.18,
    leadVoice: 'pluck',
    echoWet: 0.18,
    // Gmaj7 | Em9 | Cmaj9 | D13 | Bm7 | Em9 | Am9 | D9sus4
    chords: [
      [55, 59, 62, 66, 69],
      [52, 55, 59, 62, 66],
      [60, 64, 67, 71, 74],
      [50, 54, 57, 60, 64],
      [59, 62, 66, 69],
      [52, 55, 59, 62, 66],
      [57, 60, 64, 67, 71],
      [50, 55, 57, 60, 64],
    ],
    bass: [
      43, 43, 40, 43, 48, 48, 50, 45,
      47, 47, 40, 43, 45, 48, 50, 45,
    ],
    melody: [
      // Bar 1 (Gmaj7)          Bar 2 (Em9)
      74, null, 78, null, 79, 78, 74, null,
      71, null, 74, 76, null, 74, null, null,
      // Bar 3 (Cmaj9)          Bar 4 (D13)
      76, null, 79, 81, null, 79, 76, 74,
      78, null, null, 76, 74, null, 69, null,
      // Bar 5 (Bm7)            Bar 6 (Em9)
      74, null, 78, 81, null, 83, 81, null,
      79, null, 76, 74, null, 71, null, null,
      // Bar 7 (Am9)            Bar 8 (D9sus4)
      72, null, 74, 76, 79, null, 76, null,
      78, null, 76, 74, null, 71, null, null,
    ],
    drums: {
      kick: [0.85, 0, 0, 0.5, 0, 0.7, 0, 0.25],
      rim: [0, 0, 0.7, 0, 0, 0, 0.65, 0],
      hat: [0.45, 0.25, 0.5, 0.25, 0.45, 0.28, 0.52, 0.3],
    },
  },

  fall_harvest: {
    id: 'fall_harvest',
    title: 'Cedar Bed Gold',
    subtitle: 'Fall · Mellow autumn keys & flute',
    bpm: 84,
    swing: 0.12,
    leadVoice: 'flute',
    echoWet: 0.25,
    // Am9 | Fmaj7 | Dm9 | E7sus4 | Cmaj7 | Fmaj7 | Bm7b5 | E7
    chords: [
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 69],
      [50, 53, 57, 60, 64],
      [52, 57, 59, 62, 64],
      [60, 64, 67, 71],
      [53, 57, 60, 64, 69],
      [59, 62, 65, 69],
      [52, 56, 59, 62],
    ],
    bass: [
      45, 45, 41, 41, 50, 45, 40, 47,
      48, 43, 41, 45, 47, 41, 40, 40,
    ],
    melody: [
      // Bar 1 (Am9)            Bar 2 (Fmaj7)
      76, null, null, 74, 72, null, 71, null,
      69, null, 72, null, 76, null, null, null,
      // Bar 3 (Dm9)            Bar 4 (E7sus4)
      74, null, 76, 77, null, 76, 74, 72,
      71, null, null, null, 76, null, null, null,
      // Bar 5 (Cmaj7)          Bar 6 (Fmaj7)
      79, null, 76, null, 74, null, 72, null,
      76, null, 74, 72, null, 69, null, null,
      // Bar 7 (Bm7b5)          Bar 8 (E7)
      71, null, 74, null, 72, null, 71, null,
      68, null, 71, null, 76, null, null, null,
    ],
    drums: {
      kick: [0.65, 0, 0, 0, 0, 0.45, 0, 0],
      rim: [0, 0, 0.42, 0, 0, 0, 0.38, 0],
      hat: [0.28, 0, 0.32, 0.16, 0.28, 0, 0.34, 0.18],
    },
  },

  winter_frost: {
    id: 'winter_frost',
    title: 'Still Soil',
    subtitle: 'Winter · Celesta sparkle & warm keys',
    bpm: 72,
    swing: 0.04,
    leadVoice: 'celesta',
    echoWet: 0.32,
    // Dm9 | Bbmaj7 | Gm9 | Asus4 | Fmaj7 | Cmaj7 | Gm9 | A7sus4
    chords: [
      [50, 53, 57, 60, 64],
      [58, 62, 65, 69],
      [55, 58, 62, 65, 69],
      [57, 62, 64, 69],
      [53, 57, 60, 64],
      [60, 64, 67, 71],
      [55, 58, 62, 65, 69],
      [57, 62, 64, 67],
    ],
    bass: [
      38, null, 46, null, 43, null, 45, null,
      41, null, 48, null, 43, null, 45, null,
    ],
    melody: [
      // Bar 1 (Dm9)            Bar 2 (Bbmaj7)
      74, null, 77, null, 81, null, 79, null,
      77, null, 74, null, 70, null, null, null,
      // Bar 3 (Gm9)            Bar 4 (Asus4)
      74, null, 77, 79, null, 77, 74, null,
      76, null, null, null, 74, null, null, null,
      // Bar 5 (Fmaj7)          Bar 6 (Cmaj7)
      81, null, 79, null, 77, null, 76, null,
      79, null, 76, null, 74, null, null, null,
      // Bar 7 (Gm9)            Bar 8 (A7sus4)
      74, null, 77, null, 79, null, 77, null,
      76, null, 74, null, 73, null, null, null,
    ],
    drums: null,
  },

  village_stroll: {
    id: 'village_stroll',
    title: 'Bramble Lane Bounce',
    subtitle: 'Village · Jaunty neighborhood walk',
    bpm: 104,
    swing: 0.2,
    leadVoice: 'pluck',
    echoWet: 0.16,
    // Fmaj7 | Dm9 | Gm9 | C13 | Am7 | Dm9 | Bbmaj7 | C9
    chords: [
      [53, 57, 60, 64, 67],
      [50, 53, 57, 60, 64],
      [55, 58, 62, 65, 69],
      [60, 64, 67, 70, 74],
      [57, 60, 64, 67],
      [50, 53, 57, 60, 64],
      [58, 62, 65, 69],
      [60, 64, 67, 70, 74],
    ],
    bass: [
      41, 45, 50, 48, 43, 46, 48, 43,
      45, 48, 50, 45, 46, 48, 48, 43,
    ],
    melody: [
      // Bar 1 (Fmaj7)          Bar 2 (Dm9)
      77, null, 81, 79, null, 77, 74, null,
      72, null, 74, 77, null, 76, null, null,
      // Bar 3 (Gm9)            Bar 4 (C13)
      74, null, 77, 79, 81, null, 79, 77,
      79, null, 76, null, 72, null, null, null,
      // Bar 5 (Am7)            Bar 6 (Dm9)
      76, null, 79, 81, null, 84, 81, null,
      79, null, 77, 74, null, 72, null, null,
      // Bar 7 (Bbmaj7)         Bar 8 (C9)
      74, null, 77, 79, null, 81, 79, null,
      79, null, 77, 76, null, 77, null, null,
    ],
    drums: {
      kick: [0.8, 0, 0, 0.45, 0, 0.65, 0, 0],
      rim: [0, 0, 0.65, 0, 0, 0, 0.6, 0.25],
      hat: [0.42, 0.24, 0.48, 0.24, 0.42, 0.24, 0.5, 0.28],
    },
  },

  festival_jam: {
    id: 'festival_jam',
    title: 'Block Party Jam',
    subtitle: 'Festival & Harvest · Celebratory groove',
    bpm: 112,
    swing: 0.15,
    leadVoice: 'pluck',
    echoWet: 0.17,
    // Dmaj7 | Bm7 | Gmaj9 | A13 | F#m7 | Bm9 | Em9 | A9sus4
    chords: [
      [50, 54, 57, 61, 64],
      [59, 62, 66, 69],
      [55, 59, 62, 66, 69],
      [57, 61, 64, 67, 71],
      [54, 57, 61, 64],
      [59, 62, 66, 69, 73],
      [52, 55, 59, 62, 66],
      [57, 62, 64, 67, 71],
    ],
    bass: [
      50, 45, 47, 50, 43, 47, 45, 49,
      42, 45, 47, 50, 40, 43, 45, 45,
    ],
    melody: [
      // Bar 1 (Dmaj7)          Bar 2 (Bm7)
      78, null, 81, 78, 76, null, 74, null,
      78, null, 81, 83, null, 81, null, null,
      // Bar 3 (Gmaj9)          Bar 4 (A13)
      79, null, 81, 83, 86, null, 83, 81,
      81, null, 78, null, 76, null, null, null,
      // Bar 5 (F#m7)           Bar 6 (Bm9)
      78, null, 81, 85, null, 86, 85, null,
      83, null, 81, 78, null, 74, null, null,
      // Bar 7 (Em9)            Bar 8 (A9sus4)
      76, null, 78, 79, 81, null, 83, null,
      85, null, 83, 81, null, 78, null, null,
    ],
    drums: {
      kick: [0.9, 0, 0, 0.55, 0, 0.75, 0, 0.3],
      rim: [0, 0, 0.75, 0, 0, 0, 0.72, 0.2],
      hat: [0.5, 0.28, 0.55, 0.28, 0.5, 0.3, 0.58, 0.32],
    },
  },
};

export const MUSIC_TRACKS = Object.freeze(
  Object.values(TRACK_DATA).map(({ id, title, subtitle, bpm }) => Object.freeze({
    id,
    title,
    subtitle,
    bpm,
  })),
);

export function getMusicTrackMeta(trackId) {
  return MUSIC_TRACKS.find((track) => track.id === trackId) ?? null;
}

const SEASON_TO_TRACK = {
  spring: 'spring_sprouts',
  summer: 'summer_block',
  fall: 'fall_harvest',
  winter: 'winter_frost',
};

/**
 * Pick the best soundtrack cue for the current game context.
 */
export function resolveContextTrack({
  season = 'spring',
  zoneId = 'player_plot',
  phase = 'PLANNING',
  festivalActive = false,
} = {}) {
  if (phase === 'HARVEST' || zoneId === 'festival_grounds') {
    return 'festival_jam';
  }
  if (zoneId === 'village' || zoneId === 'neighborhood' || zoneId === 'market_square') {
    return festivalActive ? 'festival_jam' : 'village_stroll';
  }
  return SEASON_TO_TRACK[season] ?? 'spring_sprouts';
}

// ---------------------------------------------------------------------------
// Voice Synthesizers (all scheduled with exact Web Audio timestamps)
// ---------------------------------------------------------------------------

function safeFilter(ctx, type, frequency, q = 0.7) {
  if (typeof ctx.createBiquadFilter !== 'function') return null;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  if (f.Q) f.Q.value = q;
  return f;
}

function playRhodesChord(ctx, dryOut, echoOut, notes, time, duration) {
  if (!Array.isArray(notes) || !notes.length) return;
  const perNote = 0.085 / Math.sqrt(notes.length);
  notes.forEach((midi, index) => {
    const start = time + (index * 0.014);
    const freq = midiToHz(midi);
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    const env = ctx.createGain();
    const filter = safeFilter(ctx, 'lowpass', 2100);

    osc.type = 'triangle';
    osc.frequency.value = freq;
    overtone.type = 'sine';
    overtone.frequency.value = freq * 2;
    overtoneGain.gain.value = 0.16;

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(perNote, start + 0.018);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, perNote * 0.42), start + Math.min(0.45, duration * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    if (filter?.frequency?.setValueAtTime) {
      filter.frequency.setValueAtTime(2200, start);
      filter.frequency.exponentialRampToValueAtTime(820, start + duration);
    }

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    if (filter) {
      env.connect(filter);
      filter.connect(dryOut);
      if (echoOut) filter.connect(echoOut);
    } else {
      env.connect(dryOut);
      if (echoOut) env.connect(echoOut);
    }

    osc.start(start);
    overtone.start(start);
    osc.stop(start + duration + 0.03);
    overtone.stop(start + duration + 0.03);
  });
}

function playLeadNote(ctx, dryOut, echoOut, midi, time, duration, voice = 'pluck') {
  const freq = midiToHz(midi);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();

  if (voice === 'celesta') {
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    chime.type = 'triangle';
    chime.frequency.value = freq * 2;
    chimeGain.gain.value = 0.22;

    const peak = 0.1;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.55, duration * 1.4));

    osc.connect(env);
    chime.connect(chimeGain);
    chimeGain.connect(env);
    env.connect(dryOut);
    if (echoOut) env.connect(echoOut);

    const stopAt = time + Math.max(0.6, duration * 1.5);
    osc.start(time);
    chime.start(time);
    osc.stop(stopAt);
    chime.stop(stopAt);
    return;
  }

  if (voice === 'flute') {
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = safeFilter(ctx, 'lowpass', 1900);
    osc.type = 'sine';
    osc.frequency.value = freq;
    lfo.frequency.value = 5.2;
    lfoGain.gain.value = freq * 0.0045;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const peak = 0.095;
    const len = Math.max(0.32, duration * 1.15);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.04);
    env.gain.setValueAtTime(peak * 0.85, time + len * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, time + len);

    osc.connect(env);
    if (filter) {
      env.connect(filter);
      filter.connect(dryOut);
      if (echoOut) filter.connect(echoOut);
    } else {
      env.connect(dryOut);
      if (echoOut) env.connect(echoOut);
    }

    osc.start(time);
    lfo.start(time);
    osc.stop(time + len + 0.04);
    lfo.stop(time + len + 0.04);
    return;
  }

  // Default: warm acoustic kalimba / marimba pluck
  const shimmer = ctx.createOscillator();
  const shimmerGain = ctx.createGain();
  const filter = safeFilter(ctx, 'lowpass', 2800);
  osc.type = 'triangle';
  osc.frequency.value = freq;
  shimmer.type = 'sine';
  shimmer.frequency.value = freq * 2;
  shimmerGain.gain.value = 0.14;

  const peak = 0.115;
  const len = Math.max(0.28, duration * 1.05);
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, time + len);

  osc.connect(env);
  shimmer.connect(shimmerGain);
  shimmerGain.connect(env);
  if (filter) {
    env.connect(filter);
    filter.connect(dryOut);
    if (echoOut) filter.connect(echoOut);
  } else {
    env.connect(dryOut);
    if (echoOut) env.connect(echoOut);
  }

  osc.start(time);
  shimmer.start(time);
  osc.stop(time + len + 0.03);
  shimmer.stop(time + len + 0.03);
}

function playBassNote(ctx, out, midi, time, duration) {
  const freq = midiToHz(midi);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const filter = safeFilter(ctx, 'lowpass', 360);

  osc.type = 'triangle';
  osc.frequency.value = freq;

  const peak = 0.16;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.012);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.55), time + duration * 0.65);
  env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(env);
  if (filter) {
    env.connect(filter);
    filter.connect(out);
  } else {
    env.connect(out);
  }

  osc.start(time);
  osc.stop(time + duration + 0.03);
}

function playKick(ctx, out, time, velocity = 0.8) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(118, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);

  const peak = 0.18 * velocity;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.17);

  osc.connect(env);
  env.connect(out);
  osc.start(time);
  osc.stop(time + 0.19);
}

function playRim(ctx, out, noiseBuffer, time, velocity = 0.6) {
  if (!noiseBuffer || typeof ctx.createBufferSource !== 'function') return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const bp = safeFilter(ctx, 'bandpass', 1850, 1.4);
  const env = ctx.createGain();
  const peak = 0.065 * velocity;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);

  src.connect(bp ?? env);
  if (bp) bp.connect(env);
  env.connect(out);
  src.start(time);
  src.stop(time + 0.085);

  // Subtle woody body click
  const click = ctx.createOscillator();
  const clickEnv = ctx.createGain();
  click.type = 'triangle';
  click.frequency.value = 390;
  clickEnv.gain.setValueAtTime(0.0001, time);
  clickEnv.gain.linearRampToValueAtTime(0.03 * velocity, time + 0.002);
  clickEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.03);
  click.connect(clickEnv);
  clickEnv.connect(out);
  click.start(time);
  click.stop(time + 0.035);
}

function playHat(ctx, out, noiseBuffer, time, velocity = 0.4) {
  if (!noiseBuffer || typeof ctx.createBufferSource !== 'function') return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const hp = safeFilter(ctx, 'highpass', 6800, 0.8);
  const env = ctx.createGain();
  const peak = 0.032 * velocity;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.038);

  src.connect(hp ?? env);
  if (hp) hp.connect(env);
  env.connect(out);
  src.start(time);
  src.stop(time + 0.045);
}

// ---------------------------------------------------------------------------
// Sequencer & Master Bus
// ---------------------------------------------------------------------------

/**
 * Create a live procedural music player bound to an AudioContext.
 * Connect `player.node` into `audioManager.setMusicNode(player.node)`.
 */
export function createMusicPlayer(audioContext) {
  const outputGain = audioContext.createGain();
  outputGain.gain.value = 1;

  // Master warmth bus (optional compressor + lowpass glue)
  const warmFilter = safeFilter(audioContext, 'lowpass', 3800);
  const compressor = typeof audioContext.createDynamicsCompressor === 'function'
    ? audioContext.createDynamicsCompressor()
    : null;
  if (compressor) {
    if (compressor.threshold) compressor.threshold.value = -16;
    if (compressor.ratio) compressor.ratio.value = 3;
    if (compressor.attack) compressor.attack.value = 0.01;
    if (compressor.release) compressor.release.value = 0.18;
  }

  const dryBus = audioContext.createGain();
  dryBus.gain.value = 1;

  let busEnd = dryBus;
  if (warmFilter) {
    busEnd.connect(warmFilter);
    busEnd = warmFilter;
  }
  if (compressor) {
    busEnd.connect(compressor);
    busEnd = compressor;
  }
  busEnd.connect(outputGain);

  // Subtle tape-style echo send for studio depth
  let echoSend = null;
  let echoDelay = null;
  if (typeof audioContext.createDelay === 'function') {
    echoSend = audioContext.createGain();
    echoSend.gain.value = 0.2;
    echoDelay = audioContext.createDelay(1.0);
    echoDelay.delayTime.value = 0.32;
    const echoFeedback = audioContext.createGain();
    echoFeedback.gain.value = 0.24;
    const echoTone = safeFilter(audioContext, 'lowpass', 1550);

    echoSend.connect(echoDelay);
    if (echoTone) {
      echoDelay.connect(echoTone);
      echoTone.connect(echoFeedback);
      echoTone.connect(warmFilter ?? outputGain);
    } else {
      echoDelay.connect(echoFeedback);
      echoDelay.connect(warmFilter ?? outputGain);
    }
    echoFeedback.connect(echoDelay);
  }

  const noiseBuffer = typeof audioContext.createBuffer === 'function'
    ? createDeterministicNoiseBuffer(audioContext, 0.35)
    : null;

  let currentTrack = null;
  let stepIndex = 0;
  let nextStepTime = 0;
  let timerId = null;
  let paused = false;
  let disposed = false;

  const LOOKAHEAD_SEC = 0.18;
  const TICK_MS = 45;

  function stepDuration(track) {
    // 1 step = 1 eighth note
    return (60 / track.bpm) / 2;
  }

  function scheduleStep(track, step, time) {
    const dur = stepDuration(track);
    const bar = Math.floor(step / 8);
    const stepInBar = step % 8;

    // Subtle swing on odd eighth-notes
    const swingOffset = stepInBar % 2 === 1 ? dur * (track.swing ?? 0) * 0.45 : 0;
    const t = time + swingOffset;

    // Bar downbeat chord + warm mid-bar re-articulation on beat 3.5 (step 5) for groove tracks
    if (stepInBar === 0) {
      const chord = track.chords[bar % track.chords.length];
      playRhodesChord(audioContext, dryBus, echoSend, chord, t, dur * 7.6);
    } else if (stepInBar === 5 && track.drums) {
      const chord = track.chords[bar % track.chords.length];
      // Soft rhythmic ghost stab on the "& of 3"
      playRhodesChord(audioContext, dryBus, null, chord.slice(1, 4), t, dur * 2.2);
    }

    // Bass on steps 0 and 4 (half-bar roots & passing tones)
    if (stepInBar === 0 || stepInBar === 4) {
      const bassIdx = (bar * 2) + (stepInBar === 4 ? 1 : 0);
      const bassMidi = track.bass[bassIdx % track.bass.length];
      if (bassMidi != null) {
        playBassNote(audioContext, dryBus, bassMidi, t, dur * 3.6);
      }
    }

    // Melody
    const melodyMidi = track.melody[step % track.melody.length];
    if (melodyMidi != null) {
      // Look ahead to next non-null step to shape natural note length
      let holdSteps = 1;
      while (holdSteps < 4 && track.melody[(step + holdSteps) % track.melody.length] == null) {
        holdSteps += 1;
      }
      playLeadNote(audioContext, dryBus, echoSend, melodyMidi, t, dur * holdSteps * 0.92, track.leadVoice);
    }

    // Cozy percussion
    if (track.drums) {
      const kickVel = track.drums.kick?.[stepInBar] ?? 0;
      const rimVel = track.drums.rim?.[stepInBar] ?? 0;
      const hatVel = track.drums.hat?.[stepInBar] ?? 0;
      if (kickVel > 0) playKick(audioContext, dryBus, t, kickVel);
      if (rimVel > 0) playRim(audioContext, dryBus, noiseBuffer, t, rimVel);
      if (hatVel > 0) playHat(audioContext, dryBus, noiseBuffer, t, hatVel);
    }
  }

  function tick() {
    if (disposed || paused || !currentTrack) return;
    if (audioContext.state === 'suspended') return;
    const now = audioContext.currentTime ?? 0;
    if (nextStepTime < now - 0.5) {
      nextStepTime = now + 0.04;
    }
    while (nextStepTime < now + LOOKAHEAD_SEC) {
      scheduleStep(currentTrack, stepIndex, nextStepTime);
      nextStepTime += stepDuration(currentTrack);
      stepIndex = (stepIndex + 1) % 64;
    }
  }

  function stopTimer() {
    if (timerId != null) {
      globalThis.clearInterval?.(timerId);
      timerId = null;
    }
  }

  function playTrack(trackId) {
    if (disposed) return false;
    const next = TRACK_DATA[trackId];
    if (!next) return false;
    if (currentTrack?.id === next.id && timerId != null && !paused) return true;

    currentTrack = next;
    stepIndex = 0;
    paused = false;

    const now = audioContext.currentTime ?? 0;
    nextStepTime = now + 0.05;

    if (echoSend) echoSend.gain.value = next.echoWet ?? 0.2;
    if (echoDelay) {
      // Dotted-eighth tempo-synced echo for natural rhythmic bounce
      echoDelay.delayTime.value = Math.min(0.85, stepDuration(next) * 1.5);
    }

    if (outputGain.gain.cancelScheduledValues) {
      outputGain.gain.cancelScheduledValues(now);
      outputGain.gain.setValueAtTime(0.0001, now);
      outputGain.gain.linearRampToValueAtTime(1, now + 0.35);
    } else {
      outputGain.gain.value = 1;
    }

    stopTimer();
    tick();
    timerId = globalThis.setInterval?.(tick, TICK_MS) ?? null;
    return true;
  }

  function stop() {
    stopTimer();
    currentTrack = null;
    stepIndex = 0;
    const now = audioContext.currentTime ?? 0;
    if (outputGain.gain.cancelScheduledValues) {
      outputGain.gain.cancelScheduledValues(now);
      outputGain.gain.setValueAtTime(0, now);
    } else {
      outputGain.gain.value = 0;
    }
  }

  function setPaused(nextPaused) {
    paused = Boolean(nextPaused);
    if (!paused && currentTrack) {
      nextStepTime = (audioContext.currentTime ?? 0) + 0.05;
      tick();
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    try { outputGain.disconnect(); } catch { /* ok */ }
  }

  return {
    node: outputGain,
    playTrack,
    stop,
    setPaused,
    getCurrentTrack: () => (currentTrack ? getMusicTrackMeta(currentTrack.id) : null),
    isPlaying: () => Boolean(currentTrack && !paused && !disposed),
    dispose,
  };
}
