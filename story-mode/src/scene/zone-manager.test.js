import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';

import { Actions } from '../game/store.js';
import { ZoneManager, DEFAULT_ZONE_GATES, buildZoneGateRequirements } from './zone-manager.js';

beforeEach(() => {
  vi.useFakeTimers();
  const body = {
    appendChild: vi.fn(),
  };
  vi.stubGlobal('document', {
    body,
    createElement() {
      return {
        style: {},
        remove: vi.fn(),
      };
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ZoneManager', () => {
  it('applies the current portrait viewport to newly entered zones without another resize event', async () => {
    const manager = new ZoneManager({ render: vi.fn() }, { dispatch: vi.fn() }, { disposeAll: vi.fn() });
    manager.resize(390, 844);
    const first = { aspect: 16 / 9, updateProjectionMatrix: vi.fn() };
    const second = { aspect: 16 / 9, updateProjectionMatrix: vi.fn() };
    manager.registerZone('player_plot', () => ({ scene: {}, camera: first }));
    manager.registerZone('village', () => ({ scene: {}, camera: second }));
    for (const zone of ['player_plot', 'village']) {
      const transition = manager.transitionTo(zone);
      await vi.runAllTimersAsync();
      await transition;
      expect(manager.getActiveZoneInstance().camera.aspect).toBeCloseTo(390 / 844);
    }
    expect(second.updateProjectionMatrix).toHaveBeenCalled();
  });

  it('fits a newly entered zone camera to the current viewport, including portrait', async () => {
    const manager = new ZoneManager({ render: vi.fn() }, { dispatch: vi.fn() }, { disposeAll: vi.fn() });
    manager.resize(390, 844);
    const fitted = [];
    manager.registerZone('camera_fit_zone', () => ({
      scene: {},
      camera: { aspect: 16 / 9, updateProjectionMatrix: vi.fn() },
      fitCamera(aspect) { fitted.push(aspect); },
    }));
    const transition = manager.transitionTo('camera_fit_zone');
    await vi.runAllTimersAsync();
    await transition;
    expect(fitted.at(-1)).toBeCloseTo(390 / 844);
    manager.resize(1440, 900);
    expect(fitted.at(-1)).toBeCloseTo(1440 / 900);
  });

  it('uses the actual canvas viewport when a zone activates before the first resize callback', async () => {
    const manager = new ZoneManager({ domElement: { clientWidth: 375, clientHeight: 812 }, render: vi.fn() }, { dispatch: vi.fn() });
    const camera = { aspect: 16 / 9, updateProjectionMatrix: vi.fn() };
    manager.registerZone('village', () => ({ scene: {}, camera }));
    const transition = manager.transitionTo('village');
    await vi.runAllTimersAsync();
    await transition;
    expect(camera.aspect).toBeCloseTo(375 / 812);
  });

  it('registers zones and reports the active zone after transition', async () => {
    const renderer = { render: vi.fn() };
    const store = { dispatch: vi.fn() };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);

    const disposeA = vi.fn();
    const disposeB = vi.fn();
    manager.registerZone('player_plot', () => ({ scene: {}, camera: {}, dispose: disposeA }));
    manager.registerZone('neighborhood', () => ({ scene: {}, camera: {}, dispose: disposeB }));

    const promise = manager.transitionTo('player_plot');
    await vi.runAllTimersAsync();
    await promise;

    expect(manager.getActiveZone()).toBe('player_plot');
    expect(store.dispatch).toHaveBeenCalled();

    const second = manager.transitionTo('neighborhood', { x: 1, z: 2 });
    await vi.runAllTimersAsync();
    await second;

    expect(disposeA).toHaveBeenCalled();
    expect(tracker.disposeAll).toHaveBeenCalled();
    expect(manager.getActiveZone()).toBe('neighborhood');
  });

  it('gives each zone its own resource tracker and frees only the one it leaves', async () => {
    const trackers = [];
    const manager = new ZoneManager({ render: vi.fn() }, { dispatch: vi.fn() }, { disposeAll: vi.fn() });
    manager.setTrackerFactory(() => {
      const tracker = { disposeAll: vi.fn() };
      trackers.push(tracker);
      return tracker;
    });
    const received = [];
    manager.registerZone('player_plot', (context) => { received.push(context); return { scene: {}, camera: {} }; });
    manager.registerZone('neighborhood', (context) => { received.push(context); return { scene: {}, camera: {} }; });

    const first = manager.transitionTo('player_plot');
    await vi.runAllTimersAsync();
    await first;
    expect(received[0]).toMatchObject({ zoneId: 'player_plot', tracker: trackers[0] });
    expect(manager.getActiveZoneTracker()).toBe(trackers[0]);
    expect(trackers[0].disposeAll).not.toHaveBeenCalled();

    const second = manager.transitionTo('neighborhood');
    await vi.runAllTimersAsync();
    await second;
    expect(received[1]).toMatchObject({ zoneId: 'neighborhood', tracker: trackers[1] });
    expect(trackers).toHaveLength(2);
    expect(trackers[1]).not.toBe(trackers[0]);
    expect(trackers[0].disposeAll).toHaveBeenCalledTimes(1);
    expect(trackers[1].disposeAll).not.toHaveBeenCalled();

    manager.dispose();
    expect(trackers[1].disposeAll).toHaveBeenCalledTimes(1);
    expect(trackers[0].disposeAll).toHaveBeenCalledTimes(1);
  });

  it('really keeps one zone\'s geometry alive while another zone\'s tracker is freed', async () => {
    const { ResourceTracker } = await import('./resource-tracker.js');
    const a = new ResourceTracker();
    const b = new ResourceTracker();
    const geometryA = { dispose: vi.fn() };
    const geometryB = { dispose: vi.fn() };
    a.track(geometryA);
    b.track(geometryB);
    a.disposeAll();
    expect(geometryA.dispose).toHaveBeenCalledTimes(1);
    expect(geometryB.dispose).not.toHaveBeenCalled();
    expect(b.count).toBe(1);
  });

  it('waits for an active transition before starting the next requested zone', async () => {
    const renderer = { render: vi.fn() };
    const store = {
      dispatch: vi.fn(),
      getState: () => ({ campaign: {}, season: { season: 'spring' } }),
    };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);

    manager.registerZone('player_plot', () => ({ scene: {}, camera: {} }));
    manager.registerZone('neighborhood', () => ({ scene: {}, camera: {} }));

    const start = manager.transitionTo('player_plot');
    const queued = manager.transitionTo('neighborhood', { x: 1, y: 0, z: 2 });
    await vi.runAllTimersAsync();
    await Promise.all([start, queued]);

    expect(manager.getActiveZone()).toBe('neighborhood');
    expect(store.dispatch).toHaveBeenCalledWith({
      type: Actions.ZONE_CHANGED,
      payload: {
        fromZone: 'player_plot',
        toZone: 'neighborhood',
        spawnPoint: { x: 1, y: 0, z: 2 },
      },
    });
  });

  it('registers active zone interactables and unregisters them on the next transition', async () => {
    const renderer = { render: vi.fn() };
    const store = {
      dispatch: vi.fn(),
      getState: () => ({ campaign: {}, season: { season: 'spring' } }),
    };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);
    const register = vi.fn((id) => id);
    const unregister = vi.fn();

    manager.setInteractableRegistry({ register, unregister });
    manager.registerZone('player_plot', () => ({
      scene: {},
      camera: {},
      registerInteractables(callback) {
        callback({
          id: 'npc_old_gus',
          type: 'npc',
          label: 'Old Gus',
          position: { x: 1, y: 0, z: 2 },
          radius: 1,
        });
      },
      dispose: vi.fn(),
    }));
    manager.registerZone('neighborhood', () => ({
      scene: {},
      camera: {},
      registerInteractables(callback) {
        callback({
          id: 'stall_seeds',
          type: 'custom',
          label: 'Seed Stall',
          position: { x: -2, y: 0, z: 0 },
          radius: 1,
        });
      },
      dispose: vi.fn(),
    }));

    const first = manager.transitionTo('player_plot');
    await vi.runAllTimersAsync();
    await first;

    expect(register).toHaveBeenCalledWith(
      'active-zone:player_plot:npc_old_gus',
      expect.objectContaining({ label: 'Old Gus' }),
    );

    const second = manager.transitionTo('neighborhood');
    await vi.runAllTimersAsync();
    await second;

    expect(unregister).toHaveBeenCalledWith('active-zone:player_plot:npc_old_gus');
    expect(register).toHaveBeenCalledWith(
      'active-zone:neighborhood:stall_seeds',
      expect.objectContaining({ label: 'Seed Stall' }),
    );
  });

  it('renders the active zone through the configured renderer', async () => {
    const renderer = { render: vi.fn(), domElement: { clientWidth: 100, clientHeight: 80 } };
    const store = {
      dispatch: vi.fn(),
      getState: () => ({ campaign: {}, season: { season: 'spring' } }),
    };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);
    const scene = {};
    const camera = {};

    manager.registerZone('player_plot', () => ({ scene, camera }));

    const transition = manager.transitionTo('player_plot');
    await vi.runAllTimersAsync();
    await transition;

    expect(manager.render()).toBe(true);
    expect(renderer.render).toHaveBeenCalledWith(scene, camera);
  });

  it('transitions when the live player position enters an exit during update', async () => {
    const renderer = { render: vi.fn() };
    const store = {
      dispatch: vi.fn(),
      getState: () => ({ campaign: {}, season: { season: 'spring' } }),
    };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);
    const nextSpawn = { x: 0, y: 0, z: 7.5 };

    manager.registerZone('player_plot', () => ({ scene: {}, camera: {} }));
    manager.registerZone('neighborhood', () => ({ scene: {}, camera: {} }));
    manager.addZoneExit(
      'player_plot',
      { minX: -1, maxX: 1, minZ: -9, maxZ: -8 },
      'neighborhood',
      nextSpawn,
    );

    const transition = manager.transitionTo('player_plot');
    await vi.runAllTimersAsync();
    await transition;

    manager.update(1 / 60, { position: { x: 0, y: 0, z: 2 } });
    manager.update(1 / 60, { position: { x: 0, y: 0, z: -8.5 } });
    await vi.runAllTimersAsync();

    expect(manager.getActiveZone()).toBe('neighborhood');
    expect(store.dispatch).toHaveBeenCalledWith({
      type: Actions.ZONE_CHANGED,
      payload: { fromZone: 'player_plot', toZone: 'neighborhood', spawnPoint: nextSpawn },
    });
  });

  it('does not bounce through a return exit while standing on the destination spawn', async () => {
    const renderer = { render: vi.fn() };
    const store = {
      dispatch: vi.fn(),
      getState: () => ({ campaign: {}, season: { season: 'spring' } }),
    };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);

    manager.registerZone('player_plot', () => ({ scene: {}, camera: {} }));
    manager.registerZone('neighborhood', () => ({ scene: {}, camera: {} }));
    manager.addZoneExit(
      'player_plot',
      { minX: -1, maxX: 1, minZ: -9, maxZ: -8 },
      'neighborhood',
      { x: 0, y: 0, z: 7.5 },
    );
    manager.addZoneExit(
      'neighborhood',
      { minX: -1, maxX: 1, minZ: 7, maxZ: 8 },
      'player_plot',
      { x: 0, y: 0, z: 2 },
    );

    const transition = manager.transitionTo('player_plot');
    await vi.runAllTimersAsync();
    await transition;

    manager.update(1 / 60, { position: { x: 0, y: 0, z: 2 } });
    manager.update(1 / 60, { position: { x: 0, y: 0, z: -8.5 } });
    await vi.runAllTimersAsync();

    expect(manager.getActiveZone()).toBe('neighborhood');

    manager.update(1 / 60, { position: { x: 0, y: 0, z: 7.5 } });
    await vi.runAllTimersAsync();

    expect(manager.getActiveZone()).toBe('neighborhood');

    manager.update(1 / 60, { position: { x: 0, y: 0, z: 0 } });
    manager.update(1 / 60, { position: { x: 0, y: 0, z: 7.5 } });
    await vi.runAllTimersAsync();

    expect(manager.getActiveZone()).toBe('player_plot');
  });

  it('blocks gated zones until requirements are met', () => {
    const renderer = { render: vi.fn() };
    const store = {
      dispatch: vi.fn(),
      getState: () => ({
        campaign: {
          reputation: { old_gus: 25 },
          skills: { crafting: { level: 1 }, foraging: { level: 1 }, social: { level: 1 } },
          questLog: {},
          activeFestival: null,
        },
        season: {},
      }),
    };
    const tracker = { disposeAll: vi.fn() };
    const manager = new ZoneManager(renderer, store, tracker);

    expect(manager.canEnterZone('forest_edge').allowed).toBe(false);
    expect(manager.canEnterZone('meadow').allowed).toBe(false);
    expect(manager.canEnterZone('festival_grounds').allowed).toBe(false);
  });

  it('derives the default zone gate map from WORLD_MAP.json', () => {
    expect(DEFAULT_ZONE_GATES).toEqual(buildZoneGateRequirements(WORLD_MAP));
    expect(Object.keys(DEFAULT_ZONE_GATES).sort()).toEqual(Object.keys(WORLD_MAP.zones).sort());
    expect(DEFAULT_ZONE_GATES.player_plot).toEqual({});
    expect(DEFAULT_ZONE_GATES.village).toEqual({});
    expect(DEFAULT_ZONE_GATES.meadow).toEqual({
      message: WORLD_MAP.zones.meadow.gate.blockerMessage,
      skills: { foraging: 2 },
    });
    expect(DEFAULT_ZONE_GATES.riverside).toEqual({
      message: WORLD_MAP.zones.riverside.gate.blockerMessage,
      quests: ['gus_river_path'],
    });
    expect(DEFAULT_ZONE_GATES.forest_edge).toEqual({
      message: WORLD_MAP.zones.forest_edge.gate.blockerMessage,
      reputation: { old_gus: 'friend' },
    });
    expect(DEFAULT_ZONE_GATES.greenhouse).toEqual({
      message: WORLD_MAP.zones.greenhouse.gate.blockerMessage,
      skills: { crafting: 5 },
    });
    expect(DEFAULT_ZONE_GATES.market_square).toEqual({
      message: WORLD_MAP.zones.market_square.gate.blockerMessage,
      skills: { social: 2 },
    });
    expect(DEFAULT_ZONE_GATES.festival_grounds).toEqual({
      message: WORLD_MAP.zones.festival_grounds.gate.blockerMessage,
      festival: true,
    });
  });
});

describe('ZoneManager seamless hooks', () => {
  it('filters exits and redirects travel only after the requested zone passes its gate', async () => {
    const manager = new ZoneManager({ render: vi.fn() }, { dispatch: vi.fn() }, { disposeAll: vi.fn() });
    manager.registerZone('village', () => ({ scene: {}, camera: { updateProjectionMatrix: vi.fn() } }));
    manager.registerZone('meadow', () => ({ scene: {}, camera: { updateProjectionMatrix: vi.fn() } }));
    manager.registerZone('riverside', () => ({ scene: {}, camera: { updateProjectionMatrix: vi.fn() } }));
    let open = false;
    manager.canEnterZone = (zoneId) => ({ allowed: zoneId !== 'meadow' || open, blockers: open ? [] : ['Need foraging 2'] });
    const redirect = vi.fn((zoneId) => (zoneId === 'meadow' ? { zoneId: 'village', spawnPoint: { x: 59, y: 0, z: -1 } } : null));
    manager.setTravelRedirect(redirect);

    let transition = manager.transitionTo('riverside');
    await vi.runAllTimersAsync();
    await transition;
    expect(manager.activeZoneId).toBe('riverside');

    transition = manager.transitionTo('meadow');
    await vi.runAllTimersAsync();
    expect(await transition).toMatchObject({ blocked: true });
    expect(redirect.mock.calls.map(([zoneId]) => zoneId)).toEqual(['riverside']);

    open = true;
    transition = manager.transitionTo('meadow');
    await vi.runAllTimersAsync();
    await transition;
    expect(manager.activeZoneId).toBe('village');

    manager.addZoneExit('village', { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }, 'meadow', null);
    manager.addZoneExit('village', { minX: 5, maxX: 6, minZ: 0, maxZ: 1 }, 'riverside', null);
    manager.setExitFilter((zoneId, exit) => exit.toZone !== 'meadow');
    expect(manager.getActiveExits().map((exit) => exit.toZone)).toEqual(['riverside']);
    expect(manager.isInsideAnyExit({ x: 0.5, z: 0.5 })).toBe(false);
    manager.setExitFilter(null);
    expect(manager.isInsideAnyExit({ x: 0.5, z: 0.5 })).toBe(true);
  });
});


describe('ZoneManager hosted exits (seamless)', () => {
  it('adds a streamed zone\'s exits in host coordinates, minus the way back across the seam', () => {
    const manager = new ZoneManager({ render: vi.fn() }, { dispatch: vi.fn() }, { disposeAll: vi.fn() });
    manager.addZoneExit('meadow', { minX: 9, maxX: 10, minZ: -1, maxZ: 1 }, 'riverside', { x: -6, z: 0 });
    manager.addZoneExit('meadow', { minX: -10, maxX: -9, minZ: -1, maxZ: 1 }, 'village', null);
    manager.addZoneExit('village', { minX: -6, maxX: -5, minZ: 5, maxZ: 6 }, 'meadow', null);
    manager.setExitFilter((zoneId, exit) => exit.toZone !== 'meadow');
    let loaded = false;
    manager.activeZoneId = 'village';
    manager.activeZoneInstance = {
      world: {
        getChunks: () => [{ zoneId: 'meadow' }],
        getHostedZone: () => (loaded ? { zoneId: 'meadow', offset: { x: 51, z: -1 }, seam: { from: 'village' } } : null),
      },
    };
    expect(manager.getActiveExits()).toEqual([]);
    loaded = true;
    const exits = manager.getActiveExits();
    expect(exits.map((exit) => exit.toZone)).toEqual(['riverside']);
    expect(exits[0].triggerBounds).toEqual({ minX: 60, maxX: 61, minZ: -2, maxZ: 0 });
    expect(manager.isInsideAnyExit({ x: 60.5, z: -1 })).toBe(true);
    expect(manager.isInsideAnyExit({ x: 41.5, z: -1 })).toBe(false);
  });
});

describe('ZoneManager camera handoff', () => {
  it('seeds the Village follow camera from the outer-zone camera on return', async () => {
    const manager = new ZoneManager({ render: vi.fn() }, { dispatch: vi.fn() }, { disposeAll: vi.fn() });
    const seeded = [];
    manager.registerZone('outer_follow', () => ({
      scene: {},
      camera: { position: { x: 0, y: 8.6, z: 3.6 }, aspect: 16 / 9, updateProjectionMatrix: vi.fn() },
      getCameraAzimuth: () => 0.4,
      getPlayerPosition: () => ({ x: 0, y: 0, z: 10 }),
      setSpawnPoint: vi.fn(),
    }));
    manager.registerZone('village', () => ({
      scene: {},
      camera: { aspect: 16 / 9, updateProjectionMatrix: vi.fn() },
      setSpawnPoint: vi.fn(),
      seedCameraHandoff: (handoff) => seeded.push(handoff),
    }));
    const enter = manager.transitionTo('outer_follow', { x: 0, z: 10 });
    await vi.runAllTimersAsync();
    await enter;
    const back = manager.transitionTo('village', { x: -9, z: -4.5 });
    await vi.runAllTimersAsync();
    await back;
    expect(seeded).toHaveLength(1);
    expect(seeded[0]).toMatchObject({
      yaw: 0.4,
      position: { x: 0, y: 8.6, z: 3.6 },
      player: { x: 0, y: 0, z: 10 },
    });
  });
});

