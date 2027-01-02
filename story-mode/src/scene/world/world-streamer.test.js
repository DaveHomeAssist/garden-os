import { describe, expect, it, vi } from 'vitest';

import WORLD_MAP from 'specs/WORLD_MAP.json';
import {
  LOAD_RADIUS,
  SEAM_LOCKOUT_MS,
  UNLOAD_RADIUS,
  buildWorldMovement,
  createSeamTracker,
  createWorldStreamer,
  distanceToRect,
  getSeamlessChunks,
  isSeamlessEnabled,
  resolveSeamlessStart,
  toChunkLocal,
  toChunkWorld,
} from './world-streamer.js';
import { seamlessTravelRedirect } from '../zones/zone-registry.js';

const VILLAGE = { minX: -50, maxX: 41, minZ: -29, maxZ: 41 };
const [MEADOW] = getSeamlessChunks();

const inside = (p, r) => p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ;
const blocked = (p, blockers) => blockers.some((b) => inside(p, b));

describe('seamless flag and layout', () => {
  it('is off unless ?seamless=1', () => {
    expect(isSeamlessEnabled({ location: { search: '' } })).toBe(false);
    expect(isSeamlessEnabled({ location: { search: '?seamless=0' } })).toBe(false);
    expect(isSeamlessEnabled({ location: { search: '?debug=perf&seamless=1' } })).toBe(true);
    expect(isSeamlessEnabled({})).toBe(false);
  });

  it('places the Meadow at offset {51,-1} across the x=41 seam', () => {
    expect(MEADOW.zoneId).toBe('meadow');
    expect(MEADOW.offset).toEqual({ x: 51, z: -1 });
    expect(MEADOW.rect).toEqual({ minX: 41, maxX: 61, minZ: -11, maxZ: 9 });
    expect(MEADOW.seam).toMatchObject({ axis: 'x', at: 41, center: -1, width: 8 });
    expect(toChunkWorld(toChunkLocal({ x: 48, y: 0, z: 2 }, MEADOW.offset), MEADOW.offset)).toEqual({ x: 48, y: 0, z: 2 });
    expect(distanceToRect({ x: 17, z: -1 }, MEADOW.rect)).toBe(24);
    expect(distanceToRect({ x: 50, z: 0 }, MEADOW.rect)).toBe(0);
  });
});

describe('buildWorldMovement', () => {
  it('returns the base frame untouched with no chunks', () => {
    const movement = buildWorldMovement({ baseBounds: VILLAGE, baseBlockers: [{ id: 'house', minX: 0, maxX: 1, minZ: 0, maxZ: 1 }] });
    expect(movement.bounds).toEqual(VILLAGE);
    expect(movement.blockers).toHaveLength(1);
  });

  it('opens only the corridor across the seam and blocks the empty corners', () => {
    const { bounds, blockers } = buildWorldMovement({ baseBounds: VILLAGE, chunks: [MEADOW] });
    expect(bounds).toEqual({ minX: -50, maxX: 61, minZ: -29, maxZ: 41 });
    // Corridor z -5..3 is open on both sides of the line.
    for (const z of [-2.5, -1, 2.5]) {
      for (const x of [40.5, 41.5, 42.5, 50]) expect(blocked({ x, z }, blockers)).toBe(false);
    }
    // Hedge walls on the Meadow side outside the corridor.
    expect(blocked({ x: 42, z: -8 }, blockers)).toBe(true);
    expect(blocked({ x: 42, z: 6 }, blockers)).toBe(true);
    // Deeper in the Meadow, off the corridor, is open again.
    expect(blocked({ x: 50, z: -8 }, blockers)).toBe(false);
    // Union-AABB space that no rect covers is void.
    expect(blocked({ x: 50, z: -20 }, blockers)).toBe(true);
    expect(blocked({ x: 50, z: 30 }, blockers)).toBe(true);
    // The Village is untouched.
    expect(blocked({ x: 30, z: 30 }, blockers)).toBe(false);
    expect(blockers.filter((b) => b.id.startsWith('seam:'))).toHaveLength(2);
  });

  it('keeps the chunk\'s own props solid at their world spots', () => {
    const { blockers } = buildWorldMovement({ baseBounds: VILLAGE, chunks: [MEADOW] });
    const props = blockers.filter((b) => b.id.startsWith('prop:'));
    expect(props).toHaveLength(WORLD_MAP.zones.meadow.blockers.length);
    for (const b of WORLD_MAP.zones.meadow.blockers) {
      const middle = toChunkWorld({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }, MEADOW.offset);
      expect(blocked(middle, props)).toBe(true);
    }
  });
});

describe('createSeamTracker', () => {
  const chunks = [{ ...MEADOW, loaded: true }];

  it('flips past the hysteresis band, not on the line', () => {
    const tracker = createSeamTracker({ chunks });
    expect(tracker.update({ x: 41.2, z: -1 }, 0)).toBeNull();
    expect(tracker.update({ x: 41.8, z: -1 }, 10)).toEqual({ from: 'village', to: 'meadow', initial: true });
    expect(tracker.getZone()).toBe('meadow');
    // Back on the Village side but inside the band: still the Meadow.
    expect(tracker.update({ x: 40.5, z: -1 }, 5000)).toBeNull();
    expect(tracker.update({ x: 40, z: -1 }, 5010)).toEqual({ from: 'meadow', to: 'village', initial: false });
    expect(tracker.getChangeCount()).toBe(2);
  });

  it('defers (does not drop) a second flip inside the lockout', () => {
    const tracker = createSeamTracker({ chunks });
    tracker.update({ x: 42, z: -1 }, 0);
    expect(tracker.update({ x: 39, z: -1 }, SEAM_LOCKOUT_MS - 1)).toBeNull();
    expect(tracker.getZone()).toBe('meadow');
    expect(tracker.update({ x: 39, z: -1 }, SEAM_LOCKOUT_MS + 1)?.to).toBe('village');
  });

  it('ignores a chunk that is not loaded and non-finite poses', () => {
    const tracker = createSeamTracker({ chunks: [{ ...MEADOW, loaded: false }] });
    expect(tracker.update({ x: 50, z: 0 }, 0)).toBeNull();
    expect(tracker.update({ x: Number.NaN, z: 0 }, 0)).toBeNull();
    tracker.reset('meadow');
    expect(tracker.getZone()).toBe('meadow');
  });
});

describe('createWorldStreamer', () => {
  function setup({ canLoad = () => true, prepare = null, build } = {}) {
    const tasks = [];
    const events = [];
    const attach = vi.fn();
    const detach = vi.fn();
    const dispose = vi.fn();
    const streamer = createWorldStreamer({
      chunks: [MEADOW],
      build: build ?? vi.fn(() => ({ root: {}, dispose })),
      prepare,
      attach,
      detach,
      canLoad,
      onChange: (event) => events.push(event.type),
      defer: (fn) => tasks.push(fn),
    });
    const flush = async () => { while (tasks.length) tasks.shift()(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
    return { streamer, tasks, events, attach, detach, dispose, flush };
  }

  it('builds on a later task once inside the load radius and frees it past the unload radius', async () => {
    const s = setup();
    s.streamer.update({ x: 41 - LOAD_RADIUS - 1, z: -1 }, 0.016);
    expect(s.tasks).toHaveLength(0);
    s.streamer.update({ x: 41 - LOAD_RADIUS + 1, z: -1 }, 0.016);
    expect(s.streamer.getStats()[0].state).toBe('loading');
    expect(s.attach).not.toHaveBeenCalled(); // not inside the frame that noticed the player
    await s.flush();
    expect(s.streamer.getStats()[0]).toMatchObject({ state: 'ready', loads: 1 });
    expect(s.attach).toHaveBeenCalledTimes(1);
    expect(s.streamer.getChunk('meadow')).toBeTruthy();
    s.streamer.update({ x: 41 - UNLOAD_RADIUS + 1, z: -1 }, 0.016);
    expect(s.streamer.getStats()[0].state).toBe('ready'); // hysteresis band
    s.streamer.update({ x: 41 - UNLOAD_RADIUS - 1, z: -1 }, 0.016);
    expect(s.detach).toHaveBeenCalledTimes(1);
    expect(s.dispose).toHaveBeenCalledTimes(1);
    expect(s.events).toEqual(['loaded', 'unloaded']);
  });

  it('never builds a locked chunk, and loads once access opens', async () => {
    let open = false;
    const s = setup({ canLoad: () => open });
    s.streamer.update({ x: 40, z: -1 }, 0.016);
    await s.flush();
    expect(s.streamer.getStats()[0]).toMatchObject({ state: 'unloaded', allowed: false, loads: 0 });
    open = true;
    s.streamer.update({ x: 40, z: -1 }, 0.1); // inside the 0.5 s access cadence: not seen yet
    expect(s.streamer.isAllowed('meadow')).toBe(false);
    s.streamer.update({ x: 40, z: -1 }, 0.5);
    expect(s.streamer.isAllowed('meadow')).toBe(true);
    await s.flush();
    expect(s.streamer.getStats()[0].state).toBe('ready');
    expect(s.events).toEqual(['access', 'loaded']);
  });

  it('waits for prepare, and drops a load the player walked away from', async () => {
    let release;
    const s = setup({ prepare: () => new Promise((resolve) => { release = resolve; }) });
    s.streamer.update({ x: 40, z: -1 }, 0.016);
    await s.flush();
    expect(s.streamer.getStats()[0].state).toBe('loading');
    s.streamer.update({ x: -10, z: -1 }, 0.016);
    release();
    await s.flush();
    expect(s.attach).not.toHaveBeenCalled();
    expect(s.dispose).toHaveBeenCalledTimes(1);
    expect(s.streamer.getStats()[0].state).toBe('unloaded');
  });

  it('marks a throwing build failed and retries after the player leaves', async () => {
    const build = vi.fn(() => { throw new Error('boom'); });
    const s = setup({ build });
    s.streamer.update({ x: 40, z: -1 }, 0.016);
    await s.flush();
    expect(s.streamer.getStats()[0]).toMatchObject({ state: 'failed', failures: 1 });
    s.streamer.update({ x: 40, z: -1 }, 0.016);
    await s.flush();
    expect(build).toHaveBeenCalledTimes(1);
    s.streamer.update({ x: -10, z: -1 }, 0.016);
    expect(s.streamer.getStats()[0].state).toBe('unloaded');
  });

  it('ensureLoadedAt builds synchronously for a restore inside the chunk, and dispose frees it', () => {
    const s = setup();
    expect(s.streamer.ensureLoadedAt({ x: 30, z: -1 })).toEqual([]);
    expect(s.streamer.ensureLoadedAt({ x: 48, z: 1 })).toEqual(['meadow']);
    expect(s.attach).toHaveBeenCalledTimes(1);
    s.streamer.dispose();
    expect(s.dispose).toHaveBeenCalledTimes(1);
    s.streamer.update({ x: 48, z: 1 }, 1);
    expect(s.tasks).toHaveLength(0);
  });
});

describe('resolveSeamlessStart', () => {
  const campaign = (worldState, village) => ({ worldState, village });

  it('ignores zones that are not chunks', () => {
    expect(resolveSeamlessStart(campaign({ currentZone: 'riverside' }))).toBeNull();
  });

  it('prefers the saved world pose inside the chunk', () => {
    const start = resolveSeamlessStart(campaign({ currentZone: 'meadow', lastSpawnPoint: { x: 45, z: 0 } }, { position: [48, 1.5], facingY: 1.2 }));
    expect(start).toEqual({ zoneId: 'meadow', spawn: { x: 48, y: 0, z: 1.5, facing: 1.2 } });
  });

  it('converts a zone-local spawn from a fade-travel save', () => {
    const start = resolveSeamlessStart(campaign({ currentZone: 'meadow', lastSpawnPoint: { x: -8, z: 0 } }, { position: [10, 10] }));
    expect(start.spawn).toEqual({ x: 43, y: 0, z: -1 });
  });
});

describe('seamlessTravelRedirect', () => {
  it('sends travel into a chunk zone through the Village with a world spawn', () => {
    expect(seamlessTravelRedirect('meadow', { x: 8, z: 0 }, 'riverside')).toEqual({ zoneId: 'village', spawnPoint: { x: 59, y: 0, z: -1 } });
    expect(seamlessTravelRedirect('meadow', null, 'village')).toBeNull();
    expect(seamlessTravelRedirect('riverside', null, 'meadow')).toBeNull();
  });
});
