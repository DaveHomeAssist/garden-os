/**
 * Village session (Free Play only): wires attachVillageHooks() to the live
 * village zone so the village is reachable from the yard and back.
 *
 *   yard (player_plot, the existing Free Play garden screen)
 *     "← Back to village"  -> travel to the village, land on the home plot's exit spot
 *   village
 *     walk to your plot, E / tap "Your garden" -> travel to the yard (garden screen)
 *     shop / seed box / tool shed / compost / neighbour plots -> village-hooks router
 *
 * The ZoneManager builds a fresh village instance on every visit and disposes
 * it when you leave, so the router talks to a stable facade that is re-bound
 * on each ZONE_CHANGED. Story and Free Play both get a session: the Village
 * is the town, and its talk triggers are how you accept a quest. Precise
 * pose saves still wait on the one-world flag.
 *
 * deps: { store, zoneManager, travelToZone(zoneId, { spawnPoint }) -> Promise<boolean>,
 *         getCurrentZoneId(), container, inventory, craftingSystem, toolHUD?, showToast?,
 *         keyTarget?, layout?, saveIntervalMs? }
 */
import { Actions } from '../game/store.js';
import { normalizeVillageState } from '../game/village/village-state.js';
import { getVillageLayout, pathRibbonHalfWidth, pointInsideBlocker, VILLAGE_ZONE_ID } from '../scene/village/village-layout.js';
import { attachVillageHooks, createVillageEngineFacade } from './village-hooks.js';
import { NPC_GREET_EVENT } from './npc-greet.js';

export const GARDEN_ZONE_ID = 'player_plot';
const PLAYER_RADIUS = 0.18;
/** A saved spot farther than this (m) beyond a street's sidewalk edge counts as off-street. */
export const OFF_STREET_MARGIN = 2.5;

/** Nearest point on a path's centre line. */
function nearestOnPath(path, x, z) {
  const points = path?.points ?? [];
  let best = null;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const abx = bx - ax;
    const abz = bz - az;
    const ab2 = (abx * abx) + (abz * abz);
    const t = ab2 === 0 ? 0 : Math.max(0, Math.min(1, (((x - ax) * abx) + ((z - az) * abz)) / ab2));
    const cx = ax + (t * abx);
    const cz = az + (t * abz);
    const dist = Math.hypot(x - cx, z - cz);
    if (!best || dist < best.dist) best = { cx, cz, dist };
  }
  return best;
}

function isOpenGround(layout, x, z) {
  const { bounds } = layout;
  const inBounds = x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
  return inBounds && !layout.blockers.some((b) => pointInsideBlocker(x, z, b, PLAYER_RADIUS));
}

/**
 * Continue should put you on the street, not in the middle of a lawn or a lot.
 * A walkable spot within OFF_STREET_MARGIN of a street (asphalt plus sidewalks)
 * is kept as saved. A spot farther out slides to the sidewalk beside the nearest
 * street, then the road itself, and finally the home plot's exit.
 * Returns { x, z, moved }.
 */
export function clampToStreet(x, z, layout = getVillageLayout()) {
  const paths = (layout.paths ?? []).filter((p) => Array.isArray(p.points) && p.points.length >= 2);
  let nearest = null;
  paths.forEach((path) => {
    const hit = nearestOnPath(path, x, z);
    if (!hit) return;
    const edge = pathRibbonHalfWidth(path, { includeSidewalk: true });
    const gap = hit.dist - edge;
    if (!nearest || gap < nearest.gap) nearest = { path, hit, edge, gap };
  });
  if (!nearest) return { x, z, moved: false };
  if (nearest.gap <= OFF_STREET_MARGIN) return { x, z, moved: false };
  const { path, hit } = nearest;
  const half = pathRibbonHalfWidth(path);
  const sidewalkMid = half + ((path.sidewalkWidth ?? 0) / 2);
  const ux = (x - hit.cx) / (hit.dist || 1);
  const uz = (z - hit.cz) / (hit.dist || 1);
  const candidates = [
    { x: hit.cx + (ux * sidewalkMid), z: hit.cz + (uz * sidewalkMid) },
    { x: hit.cx + (ux * half), z: hit.cz + (uz * half) },
    { x: hit.cx, z: hit.cz },
  ];
  const open = candidates.find((c) => isOpenGround(layout, c.x, c.z));
  if (open) return { x: open.x, z: open.z, moved: true };
  const exit = getHomePlotExit(layout);
  return { x: exit.x, z: exit.z, moved: true };
}

/**
 * Where to put the player in the village for a saved state; invalid spots fall
 * back to spawn. `isWalkable(x, z)` replaces the default Village bounds +
 * blockers check, so a world that streams more than the Village (seamless
 * walking) can accept a saved pose in a neighbouring chunk.
 */
export function resolveVillageRestorePose(village, layout = getVillageLayout(), { isWalkable = null } = {}) {
  const spawn = { x: layout.spawn.x, z: layout.spawn.z, facingY: layout.spawn.facing ?? 0 };
  const state = normalizeVillageState(village, spawn);
  const [x, z] = state.position;
  let walkable;
  if (typeof isWalkable === 'function') {
    walkable = Boolean(isWalkable(x, z));
  } else {
    const { bounds } = layout;
    const inBounds = x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
    walkable = inBounds && !layout.blockers.some((b) => pointInsideBlocker(x, z, b, PLAYER_RADIUS));
  }
  if (!walkable) return { ...spawn, insidePlot: state.insidePlot };
  // The default check accepts any open grass, so a pose saved far from the
  // street used to resume mid-lawn. Slide it onto the street. A custom
  // isWalkable (seamless walking) owns its own world and is left alone.
  if (typeof isWalkable !== 'function' && !state.insidePlot) {
    const onStreet = clampToStreet(x, z, layout);
    if (onStreet.moved) return { x: onStreet.x, z: onStreet.z, facingY: state.facingY, insidePlot: state.insidePlot };
  }
  return { x, z, facingY: state.facingY, insidePlot: state.insidePlot };
}

export function getHomePlotExit(layout = getVillageLayout()) {
  const home = layout.interactables.find((t) => t.type === 'enter_plot' && t.plotId === 'home')
    ?? layout.interactables.find((t) => t.type === 'enter_plot');
  if (home?.exit) return { ...home.exit };
  return { x: layout.spawn.x, z: layout.spawn.z, facingY: layout.spawn.facing ?? 0 };
}

/**
 * True where the garden's phase input (Enter / Start Season / Plant) must not
 * act: the village has no bed, so nothing there advances a phase.
 */
export function isGardenInputBlocked(zoneId) {
  return zoneId === VILLAGE_ZONE_ID;
}

export function createVillageSession({
  store,
  zoneManager,
  travelToZone,
  getCurrentZoneId = () => store.getState().campaign.worldState?.currentZone ?? GARDEN_ZONE_ID,
  container = globalThis.document?.getElementById?.('app') ?? globalThis.document?.body,
  inventory,
  craftingSystem,
  toolHUD = null,
  showToast = () => {},
  keyTarget = globalThis.document,
  layout = getVillageLayout(),
  saveIntervalMs = 10000,
} = {}) {
  if (typeof travelToZone !== 'function') return null;

  const facade = createVillageEngineFacade();
  let panelLock = false;
  let travelling = false;
  let pendingPose = null;
  let lastSaved = null;
  let disposed = false;

  const startZone = getCurrentZoneId();
  const saved = store.getState().campaign.village;
  let initialVillage;
  if (startZone === VILLAGE_ZONE_ID) {
    const pose = resolveVillageRestorePose(saved, layout);
    initialVillage = { position: [pose.x, pose.z], facingY: pose.facingY, insidePlot: pose.insidePlot };
    if (!pose.insidePlot) pendingPose = { x: pose.x, z: pose.z, facingY: pose.facingY };
  } else if (startZone === GARDEN_ZONE_ID) {
    // In the yard you are "inside" your plot; leaving puts you on its exit spot.
    const exit = getHomePlotExit(layout);
    initialVillage = { position: [exit.x, exit.z], facingY: exit.facingY, insidePlot: true };
  } else {
    initialVillage = { ...normalizeVillageState(saved), insidePlot: false };
  }

  async function enterGardenScreen() {
    if (getCurrentZoneId() === GARDEN_ZONE_ID) return true;
    travelling = true;
    try {
      const ok = await travelToZone(GARDEN_ZONE_ID);
      if (!ok) showToast('Could not open your garden. Try again.', 1800, 'info');
      return ok;
    } finally {
      travelling = false;
    }
  }

  async function exitGardenScreen({ pose = null } = {}) {
    const target = pose ?? getHomePlotExit(layout);
    pendingPose = { ...target };
    travelling = true;
    try {
      return await travelToZone(VILLAGE_ZONE_ID, {
        spawnPoint: { x: target.x, y: 0, z: target.z, facing: target.facingY },
      });
    } finally {
      travelling = false;
    }
  }

  const hooks = attachVillageHooks({
    engine: facade,
    store,
    keyTarget,
    placements: layout.interactables,
    initialVillage,
    // Esc in the yard keeps closing sheets / opening pause; the button leaves.
    escapeExitsPlot: false,
    container,
    inventory,
    craftingSystem,
    toolHUD,
    showToast,
    setMovementEnabled: (enabled) => {
      panelLock = !enabled;
      facade.setTapToMoveEnabled(enabled);
    },
    enterGardenScreen: () => { void enterGardenScreen(); },
    exitGardenScreen: (opts) => { void exitGardenScreen(opts); },
  });
  if (!hooks) return null;
  const { router } = hooks;

  // Talking to a neighbour opens with a wave, from the empty hand.
  const onGreet = () => {
    try { zoneManager?.getActiveZoneInstance?.()?.playPlayerAction?.('wave'); } catch { /* cosmetic */ }
  };
  globalThis.document?.addEventListener?.(NPC_GREET_EVENT, onGreet);

  // The village instance is the one to bind, whatever zone id the player is
  // standing in: when the village hosts a seamless world, `currentZone` can
  // read "meadow" while the active instance is still the village. An instance
  // without an id (older zone factories, test doubles) falls back to the zone id.
  function activeVillageInstance() {
    const instance = zoneManager?.getActiveZoneInstance?.() ?? null;
    if (!instance) return null;
    if (instance.id !== undefined) return instance.id === VILLAGE_ZONE_ID ? instance : null;
    const zoneId = zoneManager?.getActiveZone?.() ?? getCurrentZoneId();
    return zoneId === VILLAGE_ZONE_ID ? instance : null;
  }

  function bindActiveZone() {
    const instance = activeVillageInstance();
    facade.bind(instance);
    if (instance && pendingPose) {
      // After ui-binder's ZONE_CHANGED handler (pose handler installed, walk sim
      // reset to the spawn point) so the facing lands too.
      facade.setPlayerPose(pendingPose);
      pendingPose = null;
    }
    if (instance) lastSaved = facade.getPlayerPose();
  }

  const unsubscribe = store.subscribe((_next, action) => {
    if (action?.type !== Actions.ZONE_CHANGED) return;
    // Recompute "Back to village" from the zone we just landed in, not the
    // one we left. Walking out of the yard (gate or map) still drops the
    // button; coming back from the cottage (or anywhere else) puts it back.
    bindActiveZone();
    const zone = getCurrentZoneId();
    if (zone === GARDEN_ZONE_ID) router.enteredYard();
    else if (!travelling && router.isInsidePlot()) router.leftPlot();
  });

  if (startZone === GARDEN_ZONE_ID || startZone === VILLAGE_ZONE_ID) {
    if (initialVillage.insidePlot) router.restore();
  }
  if (activeVillageInstance()) bindActiveZone();

  function savePosition({ force = false } = {}) {
    if (disposed || travelling || !facade.isBound() || router.isInsidePlot()) return false;
    const pose = facade.getPlayerPose();
    if (!pose) return false;
    const moved = !lastSaved
      || Math.hypot(pose.x - lastSaved.x, pose.z - lastSaved.z) > 0.25
      || Math.abs((pose.facingY ?? 0) - (lastSaved.facingY ?? 0)) > 0.2;
    if (!moved && !force) return false;
    router.savePosition();
    lastSaved = { ...pose };
    return true;
  }

  const interval = saveIntervalMs > 0 ? setInterval(() => savePosition(), saveIntervalMs) : null;
  const onHidden = () => {
    if (globalThis.document?.visibilityState === 'hidden') savePosition({ force: true });
  };
  const onPageHide = () => savePosition({ force: true });
  globalThis.document?.addEventListener?.('visibilitychange', onHidden);
  globalThis.addEventListener?.('pagehide', onPageHide);

  return {
    router,
    facade,
    hooks,
    /** True only while a village panel (shop, seeds, tools, compost) is open. */
    isMovementLocked: () => panelLock && Boolean(router.getOpenPanel()),
    isVillageActive: () => getCurrentZoneId() === VILLAGE_ZONE_ID,
    savePosition,
    enterVillage: () => (router.isInsidePlot() ? router.exitPlot() : false),
    getDebugState: () => ({
      zone: getCurrentZoneId(),
      bound: facade.isBound(),
      travelling,
      insidePlot: router.isInsidePlot(),
      openPanel: router.getOpenPanel(),
      activeTrigger: router.getActiveTrigger()?.id ?? null,
      pose: facade.getPlayerPose(),
      village: store.getState().campaign.village,
    }),
    dispose() {
      if (disposed) return;
      disposed = true;
      if (interval) clearInterval(interval);
      globalThis.document?.removeEventListener?.('visibilitychange', onHidden);
      globalThis.removeEventListener?.('pagehide', onPageHide);
      globalThis.document?.removeEventListener?.(NPC_GREET_EVENT, onGreet);
      unsubscribe?.();
      hooks.dispose();
      facade.dispose();
    },
  };
}
