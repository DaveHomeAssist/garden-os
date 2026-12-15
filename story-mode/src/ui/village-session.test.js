// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createGameState, createSandboxState } from '../game/state.js';
import { loadCampaign, saveCampaign } from '../game/save.js';
import { setOneWorldEnabled } from '../game/one-world.js';
import { QuestEngine } from '../game/quest-engine.js';
import { getCropsForChapter } from '../data/crops.js';
import { resolveNpcPresence } from '../scene/npc-presence.js';
import { deliveryZoneForTalk } from './quest-controller.js';
import { Actions, Store } from '../game/store.js';
import { Inventory } from '../game/inventory.js';
import { SkillSystem } from '../game/skills.js';
import { CraftingSystem } from '../game/crafting.js';
import { createMockTriggerEmitter } from '../game/village/village-trigger-adapter.js';
import { distanceToPath, getVillageLayout, pathRibbonHalfWidth, pointInsideBlocker } from '../scene/village/village-layout.js';
import { OFF_STREET_MARGIN, clampToStreet, createVillageSession, getHomePlotExit, isGardenInputBlocked, resolveVillageRestorePose } from './village-session.js';
import { NPC_GREET_EVENT } from './npc-greet.js';

const layout = getVillageLayout();
const sessions = [];
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; });
afterEach(() => {
  setOneWorldEnabled(undefined);
  while (sessions.length) sessions.pop()?.dispose();
});

/** ZoneManager + ui-binder travelToZone stand-in: swaps a fresh village instance in on every visit. */
function makeWorld(state) {
  const store = new Store(state);
  const instances = [];
  let active = state.campaign.worldState?.currentZone ?? 'player_plot';
  let instance = null;
  const zoneManager = {
    getActiveZone: () => active,
    getActiveZoneInstance: () => instance,
  };
  function arrive(zoneId, spawnPoint) {
    active = zoneId;
    instance = null;
    if (zoneId === 'village') {
      instance = createMockTriggerEmitter({ pose: { x: spawnPoint?.x ?? 0, z: spawnPoint?.z ?? 0, facingY: 0 } });
      instance.setTapToMoveEnabled = vi.fn();
      instances.push(instance);
    }
    store.dispatch({ type: Actions.ZONE_CHANGED, payload: { toZone: zoneId, spawnPoint } });
  }
  const travelToZone = vi.fn(async (zoneId, { spawnPoint = null } = {}) => {
    await Promise.resolve();
    arrive(zoneId, spawnPoint);
    return true;
  });
  const inventory = new Inventory(store);
  const craftingSystem = new CraftingSystem(store, inventory, new SkillSystem(store));
  return { store, zoneManager, travelToZone, arrive, instances, inventory, craftingSystem, current: () => instance };
}

function start(world) {
  const session = createVillageSession({
    store: world.store,
    zoneManager: world.zoneManager,
    travelToZone: world.travelToZone,
    container: document.getElementById('app'),
    inventory: world.inventory,
    craftingSystem: world.craftingSystem,
    saveIntervalMs: 0,
  });
  if (session) sessions.push(session);
  return session;
}

const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
const homeTrigger = () => {
  const t = layout.interactables.find((i) => i.id === 'plot_home');
  return { id: t.id, type: t.type, prompt: t.prompt, exit: t.exit };
};

describe('village session (yard <-> village travel)', () => {
  it('opens for a story save, so the street quests can be talked to', () => {
    const world = makeWorld(createGameState());
    expect(start(world)).not.toBeNull();
  });

  it('yard shows Back to village; it travels to the village on the home plot exit', async () => {
    const world = makeWorld(createSandboxState());
    const session = start(world);
    const back = document.getElementById('village-back');
    expect(back).not.toBeNull();
    back.click();
    await flush();
    const exit = getHomePlotExit(layout);
    expect(world.travelToZone).toHaveBeenLastCalledWith('village', { spawnPoint: { x: exit.x, y: 0, z: exit.z, facing: exit.facingY } });
    expect(world.current().getPlayerPose()).toEqual({ x: exit.x, z: exit.z, facingY: exit.facingY });
    expect(document.getElementById('village-back')).toBeNull();
    expect(world.store.getState().campaign.village.insidePlot).toBe(false);
    expect(session.getDebugState()).toMatchObject({ zone: 'village', bound: true, insidePlot: false });
  });

  it('walking out of the yard (no button) drops Back to village in the Village', async () => {
    // HUD declutter (Dec 2026): the 390x844 Village shot still showed the
    // yard's "Back to village" after walking out through the gate.
    const world = makeWorld(createSandboxState());
    const session = start(world);
    expect(document.getElementById('village-back')).not.toBeNull();
    world.arrive('village', { x: 1, z: 2 });
    await flush();
    expect(document.getElementById('village-back')).toBeNull();
    expect(session.getDebugState()).toMatchObject({ zone: 'village', insidePlot: false });
    expect(world.store.getState().campaign.village.insidePlot).toBe(false);
    // The gate still works afterwards.
    world.current().enter(homeTrigger());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    await flush();
    expect(session.getDebugState()).toMatchObject({ zone: 'player_plot', insidePlot: true });
    expect(document.querySelectorAll('#village-back')).toHaveLength(1);
  });

  it('returning from the cottage to the yard shows Back to village again', async () => {
    // Phone playtest (Grow Light, Dec 6): the button showed on the first yard
    // load, then vanished after cottage → yard, because leaving the cottage
    // also ran leftPlot and nothing put the button back.
    const world = makeWorld(createSandboxState());
    const session = start(world);
    expect(document.getElementById('village-back')).not.toBeNull();
    world.arrive('cottage_interior');
    await flush();
    expect(document.getElementById('village-back')).toBeNull();
    expect(session.getDebugState()).toMatchObject({ zone: 'cottage_interior', insidePlot: false });
    world.arrive('player_plot');
    await flush();
    expect(document.getElementById('village-back')).not.toBeNull();
    expect(session.getDebugState()).toMatchObject({ zone: 'player_plot', insidePlot: true });
    expect(world.store.getState().campaign.village.insidePlot).toBe(true);
  });

  it('enter_plot in the village travels to the yard and back, 10 times, with no stale prompt', async () => {
    const world = makeWorld(createSandboxState());
    const session = start(world);
    for (let i = 0; i < 10; i += 1) {
      document.getElementById('village-back').click();
      await flush();
      const prompt = document.getElementById('village-prompt');
      expect(prompt.hidden).toBe(true); // landed on the exit spot, outside the plot trigger
      world.current().enter(homeTrigger());
      expect(prompt.hidden).toBe(false);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
      await flush();
      expect(session.getDebugState()).toMatchObject({ zone: 'player_plot', bound: false, insidePlot: true, activeTrigger: null });
      expect(document.querySelectorAll('#village-back')).toHaveLength(1);
    }
    expect(world.instances).toHaveLength(10);
    world.instances.slice(0, -1).forEach((inst) => expect(inst.listenerCount()).toBe(0));
  });

  it('a shop panel locks movement and tap-to-move until it closes', async () => {
    const world = makeWorld(createSandboxState());
    const session = start(world);
    document.getElementById('village-back').click();
    await flush();
    world.current().enter({ id: 'shop_stand', type: 'open_shop' });
    expect(session.isMovementLocked()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    expect(session.isMovementLocked()).toBe(true);
    expect(world.current().setTapToMoveEnabled).toHaveBeenLastCalledWith(false);
    document.querySelector('#shop-dismiss').click();
    expect(session.isMovementLocked()).toBe(false);
    expect(world.current().setTapToMoveEnabled).toHaveBeenLastCalledWith(true);
  });

  it('saves the village pose and restores it on the next load', async () => {
    const world = makeWorld(createSandboxState());
    const session = start(world);
    document.getElementById('village-back').click();
    await flush();
    world.current().setPlayerPose({ x: -20, z: 10, facingY: 1.2 });
    expect(session.savePosition()).toBe(true);
    const saved = world.store.getState();
    expect(saved.campaign.village).toEqual({ position: [-20, 10], facingY: 1.2, insidePlot: false });
    expect(saved.campaign.worldState.currentZone).toBe('village');
    session.dispose();
    sessions.length = 0;
    document.body.innerHTML = '<div id="app"></div>';

    // Reload: main.js transitions to the saved zone after bindUI.
    const reloaded = makeWorld(JSON.parse(JSON.stringify(saved)));
    const next = start(reloaded);
    expect(document.getElementById('village-back')).toBeNull();
    reloaded.arrive('village', saved.campaign.worldState.lastSpawnPoint);
    expect(reloaded.current().getPlayerPose()).toEqual({ x: -20, z: 10, facingY: 1.2 });
    expect(next.getDebugState()).toMatchObject({ zone: 'village', insidePlot: false });
  });

  it('a save made inside the garden reopens the garden', async () => {
    const state = createSandboxState();
    state.campaign.worldState = { ...state.campaign.worldState, currentZone: 'village' };
    state.campaign.village = { position: [-20, 10], facingY: 0, insidePlot: true };
    const world = makeWorld(state);
    start(world);
    await flush();
    expect(world.travelToZone).toHaveBeenCalledWith('player_plot');
    expect(document.getElementById('village-back')).not.toBeNull();
  });

  it('restore falls back to the village spawn for out-of-bounds or blocked saves', () => {
    const spawn = { x: layout.spawn.x, z: layout.spawn.z, facingY: layout.spawn.facing };
    expect(resolveVillageRestorePose({ position: [9999, 0], facingY: 0 }, layout)).toMatchObject(spawn);
    const shop = layout.blockers.find((b) => b.id === 'shop_stand');
    const cx = (shop.minX + shop.maxX) / 2;
    const cz = (shop.minZ + shop.maxZ) / 2;
    expect(resolveVillageRestorePose({ position: [cx, cz], facingY: 0 }, layout)).toMatchObject(spawn);
    expect(resolveVillageRestorePose(undefined, layout)).toMatchObject({ insidePlot: false });
  });

  it('an isWalkable override replaces the Village bounds check (a saved pose in the next chunk)', () => {
    const spawn = { x: layout.spawn.x, z: layout.spawn.z, facingY: layout.spawn.facing };
    const meadowPose = { position: [50, -1], facingY: 1.2, insidePlot: false };
    // Default: x = 50 is past the Village east edge (41), so it falls back to spawn.
    expect(resolveVillageRestorePose(meadowPose, layout)).toMatchObject(spawn);
    const calls = [];
    const isWalkable = (x, z) => { calls.push([x, z]); return x <= 61; };
    expect(resolveVillageRestorePose(meadowPose, layout, { isWalkable })).toEqual({ x: 50, z: -1, facingY: 1.2, insidePlot: false });
    expect(calls).toEqual([[50, -1]]);
    // The override decides, even for a spot the Village bounds would accept.
    expect(resolveVillageRestorePose({ position: [0, 0], facingY: 0 }, layout, { isWalkable: () => false })).toMatchObject(spawn);
  });

  it('stays bound and keeps saving while the village hosts a zone whose id reads meadow', async () => {
    const world = makeWorld(createSandboxState());
    const session = start(world);
    document.getElementById('village-back').click();
    await flush();
    const host = world.current();
    host.id = 'village';
    expect(session.getDebugState().bound).toBe(true);

    // A seamless crossing: the active zone id changes, the active instance does not.
    world.zoneManager.getActiveZone = () => 'meadow';
    host.setPlayerPose({ x: 45, z: -1, facingY: 0.5 });
    world.store.dispatch({ type: Actions.ZONE_CHANGED, payload: { toZone: 'meadow', spawnPoint: null, seamless: true } });
    expect(session.getDebugState()).toMatchObject({ zone: 'meadow', bound: true });
    expect(session.savePosition({ force: true })).toBe(true);
    expect(world.store.getState().campaign.village.position).toEqual([45, -1]);
  });

  it('does not bind an instance that is not the village', async () => {
    const world = makeWorld(createSandboxState());
    const session = start(world);
    document.getElementById('village-back').click();
    await flush();
    const host = world.current();
    host.id = 'meadow';
    world.store.dispatch({ type: Actions.ZONE_CHANGED, payload: { toZone: 'meadow', spawnPoint: null } });
    expect(session.getDebugState().bound).toBe(false);
  });

  it('Story Mode state is untouched by SET_VILLAGE_STATE', () => {
    const store = new Store(createGameState());
    const before = store.getState().campaign.village;
    store.dispatch({ type: Actions.SET_VILLAGE_STATE, payload: { position: [1, 2], facingY: 0, insidePlot: true } });
    expect(store.getState().campaign.village).toEqual(before);
  });
});

describe('story save in the village (one-world flag)', () => {
  beforeEach(() => {
    localStorage.clear();
    setOneWorldEnabled(true);
  });

  it('still opens while the one-world flag is off', () => {
    setOneWorldEnabled(false);
    expect(start(makeWorld(createGameState()))).not.toBeNull();
  });

  it('travels to the village and back without free-play unlocks', async () => {
    const world = makeWorld(createGameState());
    const session = start(world);
    expect(session).not.toBeNull();
    const before = world.store.getState();
    expect(before.campaign.sandbox).toBe(false);
    expect(before.campaign.currentChapter).toBe(1);

    document.getElementById('village-back').click();
    await flush();
    const there = world.store.getState();
    expect(there.campaign.worldState.currentZone).toBe('village');
    expect(there.campaign.sandbox).toBe(false);
    expect(there.campaign.currentChapter).toBe(1);

    const engine = new QuestEngine(world.store);
    const lateQuest = engine.questDeck.find((quest) => quest.id === 'town_jo_block_party');
    expect(engine.meetsPrerequisites(lateQuest, there)).toBe(false);
    expect(engine.getAvailableQuests().some((quest) => quest.id === 'town_jo_block_party')).toBe(false);
    expect(resolveNpcPresence('old_gus', there).zone).toBe('village');
    const zonedQuest = engine.questDeck.find((quest) => quest.id === 'gus_mushroom_logs');
    expect(deliveryZoneForTalk(zonedQuest, 'village', there)).toBe('village');
    expect(deliveryZoneForTalk(zonedQuest, 'village', createSandboxState())).toBe('forest_edge');
    expect(getCropsForChapter(there.campaign.currentChapter).length).toBeLessThan(getCropsForChapter(99).length);

    world.current().enter(homeTrigger());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    await flush();
    expect(world.store.getState().campaign.worldState.currentZone).toBe('player_plot');
    expect(document.getElementById('village-back')).not.toBeNull();
    expect(world.store.getState().campaign.sandbox).toBe(false);
  });

  it('round-trips the village pose through the story save', async () => {
    const world = makeWorld(createGameState());
    const session = start(world);
    document.getElementById('village-back').click();
    await flush();
    world.current().setPlayerPose({ x: -20, z: 10, facingY: 1.2 });
    expect(session.savePosition()).toBe(true);

    const written = saveCampaign(world.store.getState().campaign, 0);
    expect(written).toMatchObject({
      sandbox: false,
      currentChapter: 1,
      worldState: { currentZone: 'village' },
      village: { position: [-20, 10], facingY: 1.2, insidePlot: false },
    });

    const loaded = loadCampaign(0);
    expect(loaded.worldState.currentZone).toBe('village');
    expect(loaded.village).toEqual(written.village);
    expect(loaded.sandbox).toBe(false);
    expect(loaded.currentChapter).toBe(1);
    expect(loaded.version).toBe(written.version);

    session.dispose();
    sessions.length = 0;
    document.body.innerHTML = '<div id="app"></div>';
    const nextState = createGameState();
    nextState.campaign = loaded;
    const reloaded = makeWorld(nextState);
    const next = start(reloaded);
    reloaded.arrive('village', { x: -20, z: 10 });
    expect(reloaded.current().getPlayerPose()).toEqual({ x: -20, z: 10, facingY: 1.2 });
    expect(next.getDebugState()).toMatchObject({ zone: 'village', insidePlot: false, bound: true });
    expect(reloaded.store.getState().campaign.currentChapter).toBe(1);
    expect(reloaded.store.getState().campaign.sandbox).toBe(false);
  });
});

describe('garden phase input in the village', () => {
  it('is blocked only in the village', () => {
    expect(isGardenInputBlocked('village')).toBe(true);
    expect(isGardenInputBlocked('player_plot')).toBe(false);
    expect(isGardenInputBlocked('neighborhood')).toBe(false);
  });
});

describe('Continue lands on the street, not mid-lawn', () => {
  const layout = getVillageLayout();
  const street = layout.paths.find((p) => p.id === 'street_a');
  const onRoad = { x: -20.5, z: 10.5 };

  it('keeps a spot that is on a street or sidewalk, or just beside one', () => {
    expect(clampToStreet(onRoad.x, onRoad.z, layout).moved).toBe(false);
    const pose = resolveVillageRestorePose({ position: [onRoad.x, onRoad.z], facingY: 1.1 }, layout);
    expect(pose).toMatchObject({ x: onRoad.x, z: onRoad.z, facingY: 1.1 });
  });

  it('slides a lawn spot far from any street onto the sidewalk beside the nearest one', () => {
    // The open grass spot (no blocker) farthest from every sidewalk.
    const gapAt = (x, z) => Math.min(...layout.paths.map((p) => distanceToPath(p, x, z) - pathRibbonHalfWidth(p, { includeSidewalk: true })));
    let far = null;
    for (let x = layout.bounds.minX + 1; x < layout.bounds.maxX; x += 1) {
      for (let z = layout.bounds.minZ + 1; z < layout.bounds.maxZ; z += 1) {
        if (layout.blockers.some((b) => pointInsideBlocker(x, z, b, 0.5))) continue;
        const gap = gapAt(x, z);
        if (!far || gap > far.gap) far = { x, z, gap };
      }
    }
    expect(far.gap).toBeGreaterThan(OFF_STREET_MARGIN + 1);
    const snapped = clampToStreet(far.x, far.z, layout);
    expect(snapped.moved).toBe(true);
    const gap = Math.min(...layout.paths.map((p) => distanceToPath(p, snapped.x, snapped.z) - pathRibbonHalfWidth(p, { includeSidewalk: true })));
    expect(gap).toBeLessThanOrEqual(0.01); // on the sidewalk or road
    expect(layout.blockers.some((b) => pointInsideBlocker(snapped.x, snapped.z, b, 0.18))).toBe(false);
    const pose = resolveVillageRestorePose({ position: [far.x, far.z], facingY: 0.4 }, layout);
    expect(pose).toMatchObject({ x: snapped.x, z: snapped.z, facingY: 0.4, insidePlot: false });
  });

  it('never moves a pose when a custom isWalkable (seamless walking) decides', () => {
    const pose = resolveVillageRestorePose({ position: [-8, -14], facingY: 0 }, layout, { isWalkable: () => true });
    expect(pose).toMatchObject({ x: -8, z: -14 });
    expect(street).toBeTruthy();
  });
});

describe('the gardener waves when a neighbour talk opens', () => {
  it('plays wave on the live zone for the greet event, and stops listening on dispose', async () => {
    const world = makeWorld(createSandboxState());
    const playPlayerAction = vi.fn();
    world.zoneManager.getActiveZoneInstance = () => ({ id: 'village', playPlayerAction });
    const session = start(world);
    document.dispatchEvent(new CustomEvent(NPC_GREET_EVENT, { detail: { npcId: 'maya' } }));
    expect(playPlayerAction).toHaveBeenCalledWith('wave');
    session.dispose();
    document.dispatchEvent(new CustomEvent(NPC_GREET_EVENT, { detail: { npcId: 'maya' } }));
    expect(playPlayerAction).toHaveBeenCalledTimes(1);
  });
});
