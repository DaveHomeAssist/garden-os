/**
 * Lightweight 2D canvas corner minimap for walkable exploration zones
 * (Free Play Village and Story Mode outer zones: Neighborhood, Meadow,
 * Forest Edge, Market Square, Riverside, Greenhouse, Festival Grounds).
 *
 * Uses zero WebGL draw calls so the Village V0 phone budget gate stays
 * untouched, and degrades gracefully in jsdom/headless tests. A click or tap on
 * the map walks the gardener to that spot; the Map button (or M) opens the full
 * World Map, and the - button folds it to a compact corner pill.
 */
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { getVillageLayout, VILLAGE_ZONE_ID } from '../scene/village/village-layout.js';
import {
  COTTAGE_BLOCKERS,
  COTTAGE_BOUNDS,
  COTTAGE_STATIONS,
  COTTAGE_ZONE_ID,
} from '../scene/zones/cottage-interior.js';
import { getZoneExitPoints } from '../scene/zones/world-zone-contract.js';
import { getNPC } from '../data/npcs.js';

const DEFAULT_CANVAS_SIZE = 152;
const VILLAGE_VIEW_HALF_SPAN = 26;
const REDRAW_INTERVAL_MS = 120;
const MAP_PADDING = 9;

const NEIGHBORHOOD_ROADS = Object.freeze([
  { points: [[0, -6], [0, 6]], width: 1.8, sidewalkWidth: 0 },
  { points: [[-6, 1.4], [6, 1.4]], width: 1.8, sidewalkWidth: 0 },
]);

const DEFAULT_OUTER_BOUNDS = Object.freeze({
  minX: -9.5,
  maxX: 9.5,
  minZ: -9.5,
  maxZ: 9.5,
});

/** Letter and name drawn for each Village station (the diamond shows the letter). */
const STATION_MARKS = Object.freeze({
  open_shop: Object.freeze({ initial: 'S', name: 'Seed Stand' }),
  open_seeds: Object.freeze({ initial: 'B', name: 'Seed Box' }),
  open_tools: Object.freeze({ initial: 'T', name: 'Tool Shed' }),
  open_compost: Object.freeze({ initial: 'C', name: 'Compost Bin' }),
});

const COTTAGE_MARKS = Object.freeze({
  crafting: Object.freeze({ initial: 'K', name: 'Kitchen' }),
  keepsakes: Object.freeze({ initial: 'S', name: 'Keepsake shelf' }),
  calvin: Object.freeze({ initial: 'C', name: 'Calvin' }),
  journal: Object.freeze({ initial: 'J', name: 'Garden journal' }),
  profile: Object.freeze({ initial: 'W', name: 'Wardrobe' }),
});

function finiteNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Compute the world-space rectangle displayed on the minimap.
 * Smaller Story Mode zones show the full zone; the larger Free Play Village
 * shows a crisp player-centered local window clamped to the village bounds.
 */
export function resolveMinimapViewport(bounds, playerPosition, { maxSpan = VILLAGE_VIEW_HALF_SPAN * 2 } = {}) {
  const minX = finiteNumber(bounds?.minX, DEFAULT_OUTER_BOUNDS.minX);
  const maxX = finiteNumber(bounds?.maxX, DEFAULT_OUTER_BOUNDS.maxX);
  const minZ = finiteNumber(bounds?.minZ, DEFAULT_OUTER_BOUNDS.minZ);
  const maxZ = finiteNumber(bounds?.maxZ, DEFAULT_OUTER_BOUNDS.maxZ);
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxZ - minZ);

  if (width <= maxSpan && height <= maxSpan) {
    const span = Math.max(width, height);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    return {
      minX: cx - span / 2,
      maxX: cx + span / 2,
      minZ: cz - span / 2,
      maxZ: cz + span / 2,
    };
  }

  const half = maxSpan / 2;
  const px = finiteNumber(playerPosition?.x, (minX + maxX) / 2);
  const pz = finiteNumber(playerPosition?.z, (minZ + maxZ) / 2);
  const cx = width <= maxSpan
    ? (minX + maxX) / 2
    : Math.max(minX + half, Math.min(maxX - half, px));
  const cz = height <= maxSpan
    ? (minZ + maxZ) / 2
    : Math.max(minZ + half, Math.min(maxZ - half, pz));

  return {
    minX: cx - half,
    maxX: cx + half,
    minZ: cz - half,
    maxZ: cz + half,
  };
}

/** Map a world (x, z) point to 2D minimap canvas pixels (+x right, +z down). */
export function worldToMinimap(x, z, viewport, size = DEFAULT_CANVAS_SIZE, padding = 8) {
  const inner = Math.max(1, size - padding * 2);
  const spanX = Math.max(1e-4, viewport.maxX - viewport.minX);
  const spanZ = Math.max(1e-4, viewport.maxZ - viewport.minZ);
  const scale = inner / Math.max(spanX, spanZ);
  const offsetX = padding + (inner - spanX * scale) / 2;
  const offsetY = padding + (inner - spanZ * scale) / 2;
  return {
    x: offsetX + (x - viewport.minX) * scale,
    y: offsetY + (z - viewport.minZ) * scale,
    scale,
  };
}

/** Inverse of worldToMinimap, kept inside the drawn world: a rim click walks to the edge. */
export function minimapToWorld(px, py, viewport, size = DEFAULT_CANVAS_SIZE, padding = 8) {
  const origin = worldToMinimap(viewport.minX, viewport.minZ, viewport, size, padding);
  const x = viewport.minX + (px - origin.x) / origin.scale;
  const z = viewport.minZ + (py - origin.y) / origin.scale;
  return {
    x: Math.min(viewport.maxX, Math.max(viewport.minX, x)),
    z: Math.min(viewport.maxZ, Math.max(viewport.minZ, z)),
  };
}

/** Build static geometry + static landmarks for a walkable zone. */
export function buildMinimapSceneData(zoneId, {
  activeZone = null,
  worldMap = WORLD_MAP,
  villageLayout = null,
} = {}) {
  if (!zoneId || zoneId === 'player_plot') return null;

  if (zoneId === VILLAGE_ZONE_ID) {
    const layout = villageLayout ?? getVillageLayout();
    const roads = [];
    const buildings = [];
    const plots = [];

    (layout.entries ?? []).forEach((entry) => {
      if (entry.kind === 'path' && Array.isArray(entry.points) && entry.points.length >= 2) {
        roads.push({
          points: entry.points,
          width: finiteNumber(entry.width, 5),
          sidewalkWidth: finiteNumber(entry.sidewalkWidth, 1.2),
        });
      } else if (entry.kind === 'building' && entry.footprint) {
        buildings.push({
          x: entry.x,
          z: entry.z,
          w: entry.footprint.w,
          d: entry.footprint.d,
          rotation: finiteNumber(entry.rotation, 0),
        });
      } else if (entry.kind === 'plot' && entry.footprint) {
        plots.push({
          id: entry.id,
          plotId: entry.plotId ?? entry.id,
          isHome: entry.plotId === 'home',
          x: entry.x,
          z: entry.z,
          w: entry.footprint.w,
          d: entry.footprint.d,
          rotation: finiteNumber(entry.rotation, 0),
        });
      }
    });

    const stations = (layout.interactables ?? [])
      .filter((item) => item?.position && (
        item.type === 'open_shop'
        || item.type === 'open_seeds'
        || item.type === 'open_tools'
        || item.type === 'open_compost'
      ))
      .map((item) => ({
        id: item.id,
        label: item.prompt ?? item.id,
        kind: item.type,
        name: STATION_MARKS[item.type]?.name ?? null,
        initial: STATION_MARKS[item.type]?.initial ?? null,
        x: item.position.x,
        z: item.position.z,
      }));

    return {
      zoneId,
      zoneName: 'The Village',
      bounds: { ...layout.bounds },
      roads,
      buildings,
      plots,
      trees: [],
      stations,
      exits: getZoneExitPoints(zoneId, worldMap).map((exit) => ({
        id: exit.id,
        label: worldMap?.zones?.[exit.destination]?.name ?? exit.destination ?? null,
        x: exit.position.x,
        z: exit.position.z,
      })),
    };
  }

  if (zoneId === COTTAGE_ZONE_ID) {
    const buildings = COTTAGE_BLOCKERS.map((blocker) => ({
      x: (blocker.minX + blocker.maxX) / 2,
      z: (blocker.minZ + blocker.maxZ) / 2,
      w: Math.max(0.4, blocker.maxX - blocker.minX),
      d: Math.max(0.4, blocker.maxZ - blocker.minZ),
      rotation: 0,
    }));
    const stations = COTTAGE_STATIONS
      .filter((entry) => entry.kind !== 'exit')
      .map((entry) => ({
        id: entry.id,
        label: entry.label,
        kind: entry.kind,
        name: COTTAGE_MARKS[entry.kind]?.name ?? entry.label,
        initial: COTTAGE_MARKS[entry.kind]?.initial ?? String(entry.label ?? '?').trim().charAt(0).toUpperCase(),
        x: entry.position.x,
        z: entry.position.z,
      }));
    const exits = COTTAGE_STATIONS
      .filter((entry) => entry.kind === 'exit')
      .map((entry) => ({
        id: entry.id,
        label: entry.label,
        x: entry.position.x,
        z: entry.position.z,
      }));
    return {
      zoneId,
      zoneName: 'Your Cottage',
      bounds: {
        minX: COTTAGE_BOUNDS.minX - 0.7,
        maxX: COTTAGE_BOUNDS.maxX + 0.7,
        minZ: COTTAGE_BOUNDS.minZ - 1.0,
        maxZ: COTTAGE_BOUNDS.maxZ + 0.8,
      },
      roads: [],
      buildings,
      trees: [],
      plots: [],
      stations,
      exits,
    };
  }

  const zoneDef = worldMap?.zones?.[zoneId] ?? null;
  const rawBounds = zoneDef?.bounds ?? DEFAULT_OUTER_BOUNDS;
  const bounds = {
    minX: finiteNumber(rawBounds.minX, DEFAULT_OUTER_BOUNDS.minX) - 1,
    maxX: finiteNumber(rawBounds.maxX, DEFAULT_OUTER_BOUNDS.maxX) + 1,
    minZ: finiteNumber(rawBounds.minZ, DEFAULT_OUTER_BOUNDS.minZ) - 1,
    maxZ: finiteNumber(rawBounds.maxZ, DEFAULT_OUTER_BOUNDS.maxZ) + 1,
  };

  // Blockers are not all buildings: tree trunks drew as brown house squares
  // and the gate posts as two more (backlog: minimap inconsistencies).
  // Trees and bushes become green dots; gate posts are part of the exit marker.
  const blockerList = zoneDef?.blockers ?? [];
  const isTree = (blocker) => /^(tree|bush)[_-]/.test(blocker.id ?? '');
  const isGatePost = (blocker) => /^gate[_-]?post/.test(blocker.id ?? '');
  const buildings = blockerList.filter((blocker) => !isTree(blocker) && !isGatePost(blocker)).map((blocker) => ({
    id: blocker.id ?? null,
    x: (blocker.minX + blocker.maxX) / 2,
    z: (blocker.minZ + blocker.maxZ) / 2,
    w: Math.max(0.4, blocker.maxX - blocker.minX),
    d: Math.max(0.4, blocker.maxZ - blocker.minZ),
    rotation: 0,
  }));
  const trees = blockerList.filter(isTree).map((blocker) => ({
    id: blocker.id,
    x: (blocker.minX + blocker.maxX) / 2,
    z: (blocker.minZ + blocker.maxZ) / 2,
  }));

  const exits = getZoneExitPoints(zoneId, worldMap).map((exit) => ({
    id: exit.id,
    label: exit.destination,
    x: exit.position.x,
    z: exit.position.z,
  }));

  const stations = (activeZone?.interactables ?? [])
    .filter((entry) => entry?.position && (entry.type === 'forage' || entry.type === 'custom'))
    .map((entry) => ({
      id: entry.id,
      label: entry.label ?? entry.id,
      kind: entry.type,
      x: entry.position.x,
      z: entry.position.z,
    }));

  return {
    zoneId,
    zoneName: zoneDef?.name ?? zoneId.replace(/_/g, ' '),
    bounds,
    roads: zoneId === 'neighborhood' ? NEIGHBORHOOD_ROADS : [],
    buildings,
    trees,
    plots: [],
    stations,
    exits,
  };
}

/** Forage spots for the live zone, as minimap markers (the legend's "Spot"). */
export function forageSpotMarkers(spots = []) {
  return (Array.isArray(spots) ? spots : [])
    .filter((spot) => spot?.position && Number.isFinite(spot.position.x) && Number.isFinite(spot.position.z))
    .map((spot) => ({
      id: spot.id,
      x: spot.position.x,
      z: spot.position.z,
      available: spot.available !== false,
    }));
}

function collectLiveNpcs(activeZone) {
  if (!activeZone) return [];
  if (Array.isArray(activeZone.npcFigures) && activeZone.npcFigures.length > 0) {
    return activeZone.npcFigures.map((figure) => {
      const pos = figure.getPosition?.() ?? figure.home ?? { x: 0, z: 0 };
      return {
        npcId: figure.npcId,
        x: finiteNumber(pos.x, 0),
        z: finiteNumber(pos.z, 0),
        marker: figure.getMarker?.() ?? null,
      };
    });
  }
  return (activeZone.interactables ?? [])
    .filter((entry) => entry?.position && entry.npcId)
    .map((entry) => ({
      npcId: entry.npcId,
      x: finiteNumber(entry.position.x, 0),
      z: finiteNumber(entry.position.z, 0),
      marker: null,
    }));
}

function drawRotatedRect(ctx, cx, cy, w, h, rotation, fill, stroke = null) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rotation) ctx.rotate(-rotation);
  ctx.fillStyle = fill;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

/** A little house: roof over a body, drawn centred on (x, y). */
function drawHouse(ctx, x, y, size, fill, stroke) {
  const half = size / 2;
  ctx.beginPath();
  ctx.moveTo(x - half - 1, y - 0.5);
  ctx.lineTo(x, y - half - 2.5);
  ctx.lineTo(x + half + 1, y - 0.5);
  ctx.lineTo(x + half - 0.5, y - 0.5);
  ctx.lineTo(x + half - 0.5, y + half);
  ctx.lineTo(x - half + 0.5, y + half);
  ctx.lineTo(x - half + 0.5, y - 0.5);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** A station diamond carrying its initial. */
function drawLetterDiamond(ctx, x, y, radius, initial) {
  drawDiamond(ctx, x, y, radius, '#e8c44a', '#4a3418');
  ctx.fillStyle = '#2f200e';
  ctx.font = '800 8px "DM Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initial, x, y + 0.5);
}

function drawDiamond(ctx, x, y, radius, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x + radius, y);
  ctx.lineTo(x, y + radius);
  ctx.lineTo(x - radius, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

// HUD declutter (Dec 2026): on phones the minimap starts collapsed to its
// corner pill (zone name, Map for the World Map, + to open). One tap on + opens
// it; the choice is remembered. Larger screens start open as before.
export const MINIMAP_COLLAPSED_KEY = 'gos-minimap-collapsed';
export const MINIMAP_PHONE_QUERY = '(max-width: 430px) and (orientation: portrait), (orientation: landscape) and (max-height: 500px)';

/** Saved choice ('1' collapsed / '0' open) wins; otherwise collapsed on phones. */
export function initialMinimapCollapsed({ storage = globalThis.localStorage, matchMedia = globalThis.matchMedia } = {}) {
  try {
    const saved = storage?.getItem?.(MINIMAP_COLLAPSED_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch { /* private mode */ }
  try {
    return Boolean(typeof matchMedia === 'function' && matchMedia(MINIMAP_PHONE_QUERY)?.matches);
  } catch { return false; }
}

export function createMinimap({
  container = globalThis.document?.getElementById?.('app') ?? globalThis.document?.body,
  onOpenWorldMap = null,
  onNavigate = null,
  worldMap = WORLD_MAP,
  villageLayout = null,
  getForageSpots = null,
} = {}) {
  if (!container || typeof document === 'undefined') {
    return {
      element: null,
      update() {},
      setCollapsed() {},
      isCollapsed: () => false,
      getDebugState: () => ({ visible: false, zoneId: null, npcCount: 0 }),
      dispose() {},
    };
  }

  const root = document.createElement('aside');
  root.id = 'hud-minimap';
  root.className = 'hud-minimap';
  root.setAttribute('aria-label', 'Zone minimap');
  root.hidden = true;

  const header = document.createElement('div');
  header.className = 'hud-minimap__header';

  const titleEl = document.createElement('span');
  titleEl.className = 'hud-minimap__title';
  titleEl.textContent = 'Map';

  const actions = document.createElement('div');
  actions.className = 'hud-minimap__actions';

  const worldMapBtn = document.createElement('button');
  worldMapBtn.type = 'button';
  worldMapBtn.className = 'hud-minimap__btn hud-minimap__btn--map';
  worldMapBtn.textContent = 'Map';
  worldMapBtn.setAttribute('aria-label', 'Map: open the full World Map (M)');
  worldMapBtn.title = 'Open World Map (M)';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'hud-minimap__btn hud-minimap__btn--toggle';
  toggleBtn.textContent = '−';
  toggleBtn.setAttribute('aria-label', 'Collapse minimap');
  toggleBtn.setAttribute('aria-expanded', 'true');
  toggleBtn.title = 'Collapse minimap';

  actions.append(worldMapBtn, toggleBtn);
  header.append(titleEl, actions);

  // Pointer-only, so not a button: a focused one would swallow E / Space / Enter
  // after a click. Keyboard players walk with WASD and open the World Map with M.
  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'hud-minimap__canvas-wrap';
  canvasWrap.setAttribute('role', 'img');
  canvasWrap.setAttribute('aria-label', 'Map of this place. Click or tap a spot to walk there.');
  canvasWrap.title = 'Click a spot to walk there';

  const canvas = document.createElement('canvas');
  canvas.className = 'hud-minimap__canvas';
  canvas.width = DEFAULT_CANVAS_SIZE;
  canvas.height = DEFAULT_CANVAS_SIZE;
  canvasWrap.appendChild(canvas);

  const legend = document.createElement('div');
  legend.className = 'hud-minimap__legend';
  legend.setAttribute('aria-hidden', 'true');
  legend.innerHTML = [
    '<span class="hud-minimap__key"><i class="hud-minimap__dot hud-minimap__dot--player"></i>You</span>',
    '<span class="hud-minimap__key"><i class="hud-minimap__dot hud-minimap__dot--npc"></i>NPC</span>',
    '<span class="hud-minimap__key"><i class="hud-minimap__dot hud-minimap__dot--poi"></i>Spot</span>',
    '<span class="hud-minimap__key"><i class="hud-minimap__dot hud-minimap__dot--exit"></i>Exit</span>',
  ].join('');

  // Hover name tag (pointer devices only): sits above the panel so the canvas
  // wrap's clipping never cuts it, and never takes a tap or click.
  const tipEl = document.createElement('div');
  tipEl.className = 'hud-minimap__tip';
  tipEl.setAttribute('aria-hidden', 'true');
  tipEl.hidden = true;

  root.append(header, canvasWrap, legend, tipEl);
  container.appendChild(root);

  let collapsed = false;
  let cachedZoneId = null;
  let cachedSceneData = null;
  let lastDrawAt = -Infinity;
  let lastPoseKey = '';
  let lastNpcCount = 0;
  let lastForageCount = 0;
  let marks = [];
  let drawnViewport = null;
  const wrapTitle = canvasWrap.title;

  function setCollapsed(next) {
    collapsed = Boolean(next);
    root.classList.toggle('is-collapsed', collapsed);
    toggleBtn.textContent = collapsed ? '+' : '−';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    toggleBtn.setAttribute('aria-label', collapsed ? 'Expand minimap' : 'Collapse minimap');
    toggleBtn.title = collapsed ? 'Expand minimap' : 'Collapse minimap';
  }

  const handleOpenMap = () => {
    if (typeof onOpenWorldMap === 'function') onOpenWorldMap();
  };
  const handleToggle = () => {
    setCollapsed(!collapsed);
    // Draw straight away on open rather than waiting for the player to move.
    if (!collapsed) { lastPoseKey = ''; lastDrawAt = -Infinity; }
    try { globalThis.localStorage?.setItem(MINIMAP_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* private mode */ }
  };
  setCollapsed(initialMinimapCollapsed());

  function hideTip() {
    tipEl.hidden = true;
    canvasWrap.title = wrapTitle;
  }
  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * DEFAULT_CANVAS_SIZE,
      y: ((event.clientY - rect.top) / rect.height) * DEFAULT_CANVAS_SIZE,
    };
  }
  function nearestMark(point, accept = () => true) {
    let hit = null;
    marks.forEach((mark) => {
      const d = Math.hypot(mark.x - point.x, mark.y - point.y);
      if (d <= mark.r && accept(mark) && (!hit || d < hit.d)) hit = { d, mark };
    });
    return hit?.mark ?? null;
  }
  // Walk to the clicked spot, or to the station, exit, forage spot or neighbour under it.
  const handleNavigate = (event) => {
    const point = canvasPoint(event);
    if (!point || !drawnViewport || typeof onNavigate !== 'function') return;
    const mark = nearestMark(point, (entry) => entry.at);
    onNavigate(mark ? { ...mark.at } : minimapToWorld(point.x, point.y, drawnViewport, DEFAULT_CANVAS_SIZE, MAP_PADDING));
  };
  // Mouse and pen only: a finger has no hover.
  const handleTipMove = (event) => {
    if (event.pointerType === 'touch' || !marks.length) { hideTip(); return; }
    const point = canvasPoint(event);
    const hit = point ? nearestMark(point) : null;
    if (!hit) { hideTip(); return; }
    tipEl.textContent = hit.text;
    tipEl.hidden = false;
    // The native title would stack on top of the name tag.
    canvasWrap.title = '';
  };
  const handleTipLeave = () => hideTip();

  worldMapBtn.addEventListener('click', handleOpenMap);
  canvasWrap.addEventListener('click', handleNavigate);
  canvasWrap.addEventListener('pointermove', handleTipMove);
  canvasWrap.addEventListener('pointerleave', handleTipLeave);
  toggleBtn.addEventListener('click', handleToggle);

  function renderCanvas(sceneData, playerState, npcs, objectiveTarget, forage = []) {
    const viewport = resolveMinimapViewport(sceneData.bounds, playerState?.position);
    drawnViewport = viewport;
    let ctx = null;
    try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
    if (!ctx || typeof ctx.fillRect !== 'function') return;

    const dpr = Math.min(2, globalThis.window?.devicePixelRatio || 1);
    const pixelSize = Math.round(DEFAULT_CANVAS_SIZE * dpr);
    if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
      canvas.width = pixelSize;
      canvas.height = pixelSize;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    const nextMarks = [];

    const size = DEFAULT_CANVAS_SIZE;
    const project = (x, z) => worldToMinimap(x, z, viewport, size, MAP_PADDING);

    // 1. Ground fill
    ctx.fillStyle = sceneData.zoneId === COTTAGE_ZONE_ID
      ? '#dfd0b4'
      : (sceneData.zoneId === VILLAGE_ZONE_ID ? '#cfd9b8' : '#d8dec4');
    ctx.fillRect(0, 0, size, size);

    // Subtle field-kit grid lines
    ctx.strokeStyle = 'rgba(54, 70, 44, 0.08)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let g = step; g < size; g += step) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }

    // 2. Plots (Village)
    sceneData.plots.forEach((plot) => {
      const p = project(plot.x, plot.z);
      drawRotatedRect(
        ctx,
        p.x,
        p.y,
        Math.max(4, plot.w * p.scale),
        Math.max(4, plot.d * p.scale),
        plot.rotation,
        plot.isHome ? 'rgba(61, 122, 79, 0.72)' : 'rgba(130, 166, 98, 0.45)',
        plot.isHome ? '#f7f1de' : 'rgba(54, 78, 42, 0.35)',
      );
      if (plot.isHome) {
        drawHouse(ctx, p.x, p.y, 7, '#fff5dc', '#3b2a16');
        nextMarks.push({ x: p.x, y: p.y, r: 10, text: 'Your garden (home)' });
      } else {
        nextMarks.push({ x: p.x, y: p.y, r: Math.max(6, Math.min(plot.w, plot.d) * p.scale * 0.4), text: "A neighbour's garden" });
      }
    });

    // 3. Roads & paths
    sceneData.roads.forEach((road) => {
      if (!road.points?.length) return;
      const sample = project(0, 0);
      const scale = sample.scale;

      const traceRoad = () => {
        ctx.beginPath();
        road.points.forEach(([rx, rz], index) => {
          const pt = project(rx, rz);
          if (index === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
      };

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (road.sidewalkWidth > 0) {
        traceRoad();
        ctx.strokeStyle = '#ebe1c8';
        ctx.lineWidth = Math.max(4, (road.width + road.sidewalkWidth * 2) * scale);
        ctx.stroke();
      }
      traceRoad();
      ctx.strokeStyle = sceneData.zoneId === VILLAGE_ZONE_ID ? '#8d867b' : '#c6ab7c';
      ctx.lineWidth = Math.max(3, road.width * scale);
      ctx.stroke();
    });

    // 4. Buildings / blockers
    sceneData.buildings.forEach((b) => {
      const p = project(b.x, b.z);
      drawRotatedRect(
        ctx,
        p.x,
        p.y,
        Math.max(4, b.w * p.scale),
        Math.max(4, b.d * p.scale),
        b.rotation,
        '#956f4d',
        '#5a3f28',
      );
    });

    // 4b. Trees (green dots, not buildings)
    (sceneData.trees ?? []).forEach((tree) => {
      const p = project(tree.x, tree.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = '#5b8f4a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(39, 66, 31, 0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // 5. Exits (teal chevrons/circles)
    sceneData.exits.forEach((exit) => {
      const p = project(exit.x, exit.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#3b8298';
      ctx.fill();
      ctx.strokeStyle = '#fff9ec';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      nextMarks.push({ x: p.x, y: p.y, r: 7, at: { x: exit.x, z: exit.z }, text: exit.label ? `Exit: ${String(exit.label).replace(/_/g, ' ')}` : 'Exit' });
    });

    // 6. Stations / shops / forage spots
    sceneData.stations.forEach((station) => {
      const p = project(station.x, station.z);
      if (station.initial) {
        drawLetterDiamond(ctx, p.x, p.y, 6.2, station.initial);
        nextMarks.push({ x: p.x, y: p.y, r: 9, at: { x: station.x, z: station.z }, text: station.name ?? station.label ?? 'Station' });
      } else {
        drawDiamond(ctx, p.x, p.y, 4.4, '#e8c44a', '#4a3418');
        nextMarks.push({ x: p.x, y: p.y, r: 8, at: { x: station.x, z: station.z }, text: station.label ?? 'Spot' });
      }
    });
    // Live forage spots: the objective counts them, so the map shows them.
    // Spots on cooldown are drawn faded.
    forage.forEach((spot) => {
      const p = project(spot.x, spot.z);
      drawDiamond(ctx, p.x, p.y, 4.4, spot.available ? '#e8c44a' : 'rgba(232, 196, 74, 0.35)', '#4a3418');
      nextMarks.push({ x: p.x, y: p.y, r: 8, at: { x: spot.x, z: spot.z }, text: spot.available ? 'Forage spot' : 'Forage spot (resting)' });
    });

    // 7. Objective pin. Off the window, it sits on the edge as an arrow.
    if (objectiveTarget && Number.isFinite(objectiveTarget.x) && Number.isFinite(objectiveTarget.z)) {
      const p = project(objectiveTarget.x, objectiveTarget.z);
      const margin = 10;
      const x = Math.min(size - margin, Math.max(margin, p.x));
      const y = Math.min(size - margin, Math.max(margin, p.y));
      ctx.beginPath();
      ctx.arc(x, y, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#d99b26';
      ctx.lineWidth = 1.75;
      ctx.stroke();
      if (x !== p.x || y !== p.y) {
        const angle = Math.atan2(p.y - y, p.x - x);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(angle) * 11, y + Math.sin(angle) * 11);
        ctx.lineTo(x + Math.cos(angle + 2.4) * 5, y + Math.sin(angle + 2.4) * 5);
        ctx.lineTo(x + Math.cos(angle - 2.4) * 5, y + Math.sin(angle - 2.4) * 5);
        ctx.closePath();
        ctx.fillStyle = '#d99b26';
        ctx.fill();
      }
    }

    // 8. Live NPCs + quest badges
    npcs.forEach((npc) => {
      const p = project(npc.x, npc.z);
      const isGus = npc.npcId === 'old_gus';
      const radius = isGus ? 4.2 : 3.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = isGus ? '#c4632c' : '#b85c38';
      ctx.fill();
      ctx.strokeStyle = isGus ? '#f4d36c' : '#fff8ea';
      ctx.lineWidth = isGus ? 1.5 : 1.1;
      ctx.stroke();

      nextMarks.push({ x: p.x, y: p.y, r: 7, at: { x: npc.x, z: npc.z }, text: getNPC(npc.npcId)?.name ?? 'Neighbour' });
      if (npc.marker === 'offer' || npc.marker === 'ready') {
        ctx.beginPath();
        ctx.arc(p.x + 3.4, p.y - 3.4, 2.7, 0, Math.PI * 2);
        ctx.fillStyle = npc.marker === 'ready' ? '#3d7a4f' : '#e8c84a';
        ctx.fill();
        ctx.strokeStyle = '#1f160d';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    });

    // 9. Player facing cone & dot
    if (playerState?.position) {
      const p = project(playerState.position.x, playerState.position.z);
      const facing = finiteNumber(playerState.facing, Math.PI);
      const angle = Math.atan2(Math.cos(facing), Math.sin(facing));

      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.arc(p.x, p.y, 13, angle - 0.45, angle + 0.45);
      ctx.closePath();
      ctx.fillStyle = 'rgba(46, 118, 66, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#2d7a47';
      ctx.fill();
      ctx.strokeStyle = '#fffdf6';
      ctx.lineWidth = 1.75;
      ctx.stroke();
      nextMarks.push({ x: p.x, y: p.y, r: 8, text: 'You' });
    }

    // No compass: the map is drawn as the camera sees the zone (+z toward
    // the bottom), and WORLD_MAP.json calls +z "north", so a fixed N at the
    // top pointed the wrong way (backlog: minimap inconsistencies). Exits
    // are labelled by the world map instead.

    ctx.restore();
    marks = nextMarks;
  }

  function update({
    zoneId = null,
    zoneName = null,
    activeZone = null,
    playerState = null,
    objectiveTarget = null,
    now = globalThis.performance?.now?.() ?? Date.now(),
  } = {}) {
    if (!zoneId || zoneId === 'player_plot') {
      root.hidden = true;
      cachedZoneId = null;
      cachedSceneData = null;
      lastNpcCount = 0;
      return;
    }

    root.hidden = false;
    if (cachedZoneId !== zoneId || !cachedSceneData) {
      cachedZoneId = zoneId;
      cachedSceneData = buildMinimapSceneData(zoneId, { activeZone, worldMap, villageLayout });
      lastDrawAt = -Infinity;
      lastPoseKey = '';
      marks = [];
      drawnViewport = null;
    }
    if (!cachedSceneData) {
      root.hidden = true;
      return;
    }

    const rawLabel = zoneName ?? cachedSceneData.zoneName;
    const label = rawLabel.replace(/^The\s+/i, '');
    if (titleEl.textContent !== label) {
      titleEl.textContent = label;
      root.setAttribute('aria-label', `${rawLabel} minimap`);
    }

    if (collapsed) return;

    const px = finiteNumber(playerState?.position?.x, 0);
    const pz = finiteNumber(playerState?.position?.z, 0);
    const facing = finiteNumber(playerState?.facing, Math.PI);
    const poseKey = `${Math.round(px * 20)}:${Math.round(pz * 20)}:${Math.round(facing * 16)}`;
    if (poseKey === lastPoseKey && (now - lastDrawAt) < REDRAW_INTERVAL_MS) return;

    lastPoseKey = poseKey;
    lastDrawAt = now;
    const npcs = collectLiveNpcs(activeZone);
    lastNpcCount = npcs.length;
    let forage = [];
    try { forage = forageSpotMarkers(typeof getForageSpots === 'function' ? getForageSpots(zoneId) : []); } catch { forage = []; }
    lastForageCount = forage.length;
    renderCanvas(cachedSceneData, playerState, npcs, objectiveTarget, forage);
  }

  return {
    element: root,
    update,
    setCollapsed,
    isCollapsed: () => collapsed,
    getDebugState: () => ({
      visible: !root.hidden,
      collapsed,
      zoneId: cachedZoneId,
      npcCount: lastNpcCount,
      forageCount: lastForageCount,
    }),
    dispose() {
      worldMapBtn.removeEventListener('click', handleOpenMap);
      canvasWrap.removeEventListener('pointermove', handleTipMove);
      canvasWrap.removeEventListener('pointerleave', handleTipLeave);
      canvasWrap.removeEventListener('click', handleNavigate);
      toggleBtn.removeEventListener('click', handleToggle);
      root.remove();
    },
  };
}
