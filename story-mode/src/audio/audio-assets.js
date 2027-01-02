/** Procedural SFX — warm, organic Web Audio sounds, no external files. */

function warmConnect(ctx, node, dest, cutoffHz = 1800) {
  if (typeof ctx.createBiquadFilter === 'function') {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoffHz;
    node.connect(lp);
    lp.connect(dest);
    return;
  }
  node.connect(dest);
}

function pluck(ctx, dest, vol, freq, dur, { type = 'triangle', delay = 0, cutoffHz = 2000 } = {}) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0001, vol), t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  warmConnect(ctx, g, dest, cutoffHz);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function plant(ctx, dest, vol) {
  // Soft soil pat + rising sprout pluck
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.exponentialRampToValueAtTime(392, t + 0.11);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol * 0.45, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  osc.connect(g);
  warmConnect(ctx, g, dest, 1500);
  osc.start(t);
  osc.stop(t + 0.16);
}

function harvest(ctx, dest, vol) {
  // Crisp warm major-third pop (G4 -> B4 -> D5)
  pluck(ctx, dest, vol * 0.38, 392.0, 0.12, { delay: 0, cutoffHz: 2200 });
  pluck(ctx, dest, vol * 0.4, 493.88, 0.14, { delay: 0.06, cutoffHz: 2400 });
  pluck(ctx, dest, vol * 0.35, 587.33, 0.22, { delay: 0.12, cutoffHz: 2600 });
}

function water(ctx, dest, vol) {
  const bufSize = Math.max(1, Math.floor((ctx.sampleRate || 44100) * 0.22));
  const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate || 44100);
  const data = buf.getChannelData(0);
  let seed = 0x13579bdf;
  for (let i = 0; i < bufSize; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0x7fffffff) - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol * 0.24, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  src.connect(g);
  warmConnect(ctx, g, dest, 950);
  src.start(t);
  src.stop(t + 0.23);
}

function footstep(ctx, dest, vol) {
  pluck(ctx, dest, vol * 0.35, 92, 0.045, { type: 'sine', cutoffHz: 320 });
}

function uiClick(ctx, dest, vol) {
  // Subtle wooden tap instead of a sharp 800Hz sine beep
  pluck(ctx, dest, vol * 0.38, 520, 0.035, { type: 'triangle', cutoffHz: 1400 });
}

function uiTab(ctx, dest, vol) {
  pluck(ctx, dest, vol * 0.34, 440, 0.045, { type: 'triangle', cutoffHz: 1500 });
}

function windowOpen(ctx, dest, vol) {
  // Two quick wooden taps, rising
  pluck(ctx, dest, vol * 0.34, 440, 0.035, { cutoffHz: 1400 });
  pluck(ctx, dest, vol * 0.34, 587.33, 0.045, { delay: 0.04, cutoffHz: 1600 });
}

function windowClose(ctx, dest, vol) {
  // The same taps, falling
  pluck(ctx, dest, vol * 0.34, 587.33, 0.035, { cutoffHz: 1600 });
  pluck(ctx, dest, vol * 0.34, 440, 0.045, { delay: 0.04, cutoffHz: 1400 });
}

function toolSwitch(ctx, dest, vol) {
  pluck(ctx, dest, vol * 0.32, 620, 0.055, { type: 'triangle', cutoffHz: 1800 });
  pluck(ctx, dest, vol * 0.24, 784, 0.07, { type: 'sine', delay: 0.03, cutoffHz: 2000 });
}

function eventGood(ctx, dest, vol) {
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    pluck(ctx, dest, vol * 0.34, freq, 0.24, { delay: i * 0.065, cutoffHz: 2400 });
  });
}

function eventBad(ctx, dest, vol) {
  // Warm muted low wooden double-thud instead of harsh sawtooth buzz
  pluck(ctx, dest, vol * 0.38, 220, 0.16, { type: 'triangle', delay: 0, cutoffHz: 620 });
  pluck(ctx, dest, vol * 0.4, 174.61, 0.24, { type: 'triangle', delay: 0.1, cutoffHz: 520 });
}

function questAccept(ctx, dest, vol) {
  [440, 554.37, 659.25].forEach((freq, i) => {
    pluck(ctx, dest, vol * 0.36, freq, 0.18, { delay: i * 0.07, cutoffHz: 2200 });
  });
}

function questComplete(ctx, dest, vol) {
  // Warm Cmaj9 chime chord arpeggio
  [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((freq, i) => {
    pluck(ctx, dest, vol * 0.3, freq, 0.38, { delay: i * 0.055, cutoffHz: 2600 });
  });
}

function levelUp(ctx, dest, vol) {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    pluck(ctx, dest, vol * 0.34, freq, 0.32, { delay: i * 0.075, cutoffHz: 2800 });
  });
}

function harvestChime(ctx, dest, vol) {
  // Soft happy two-note chime (pets, cheer): E5 -> B5
  pluck(ctx, dest, vol * 0.34, 659.25, 0.16, { type: 'sine', cutoffHz: 2600 });
  pluck(ctx, dest, vol * 0.3, 987.77, 0.3, { type: 'sine', delay: 0.08, cutoffHz: 3000 });
}

function pull(ctx, dest, vol) {
  // Removing a crop: a short earthy tug, falling pitch
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(330, t);
  osc.frequency.exponentialRampToValueAtTime(140, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol * 0.42, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  osc.connect(g);
  warmConnect(ctx, g, dest, 1200);
  osc.start(t);
  osc.stop(t + 0.17);
}

function rustle(ctx, dest, vol) {
  // Leaves / straw rustle for protect (mesh cover) and mulch
  const dur = 0.2;
  const bufSize = Math.max(1, Math.floor((ctx.sampleRate || 44100) * dur));
  const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate || 44100);
  const data = buf.getChannelData(0);
  let seed = 0x2468ace1;
  for (let i = 0; i < bufSize; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0x7fffffff) - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol * 0.3, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(g);
  if (typeof ctx.createBiquadFilter === 'function') {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 0.7;
    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
  } else {
    g.connect(dest);
  }
  src.start(t);
  src.stop(t + dur + 0.01);
}

function foragePick(ctx, dest, vol) {
  // Foraging: two light rising plucks
  pluck(ctx, dest, vol * 0.36, 587.33, 0.1, { delay: 0, cutoffHz: 2200 });
  pluck(ctx, dest, vol * 0.36, 880.0, 0.18, { delay: 0.07, cutoffHz: 2600 });
}

const SOUNDS = [
  ['plant', plant, 0.3, 0], ['harvest', harvest, 0.35, 0],
  ['water', water, 0.25, 0], ['footstep', footstep, 0.08, 60],
  ['ui_click', uiClick, 0.1, 0], ['ui_tab', uiTab, 0.12, 0],
  ['window_open', windowOpen, 0.1, 0], ['window_close', windowClose, 0.1, 0],
  ['tool_switch', toolSwitch, 0.15, 0], ['quest_accept', questAccept, 0.3, 0],
  ['quest_complete', questComplete, 0.4, 0], ['event_good', eventGood, 0.3, 0],
  ['event_bad', eventBad, 0.3, 0], ['level_up', levelUp, 0.4, 0],
  ['harvest_chime', harvestChime, 0.3, 0], ['remove_crop', pull, 0.3, 0],
  ['rustle', rustle, 0.28, 0], ['forage', foragePick, 0.3, 0],
];

export function registerProceduralSFX(audioManager) {
  for (const [id, fn, volume, cooldownMs] of SOUNDS) {
    audioManager.registerProceduralSound(id, fn, { volume, cooldownMs });
  }
}
