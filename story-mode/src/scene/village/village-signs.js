/**
 * Readable labels on the Village's plot and street signs, plus a gate sign at
 * each Village exit. The posts, boards, and labels are one unshadowed mesh, so
 * the wide frame does not grow a color pass or a shadow pass for the lettering.
 * Street names come from each path's displayName in village-placements.json.
 */
import * as THREE from 'three';
import WORLD_MAP from 'specs/WORLD_MAP.json';
import VILLAGE_PLACEMENTS from '../../data/village-placements.json';
import { getNPC } from '../../data/npcs.js';
import { PLOT_GARDENER_IDS } from '../../game/village/village-residents.js';
import { evaluateZoneAccess } from '../zone-manager.js';

const BOARD = 0;
const POLE = 1;
const RING = 2;
const SWATCHES = ['#c8b48c', '#5a5148', '#e8c44a'];

function streetDisplayName(id, placements = VILLAGE_PLACEMENTS) {
  const named = (placements.entries ?? []).find((entry) => entry.id === id);
  const name = typeof named?.displayName === 'string' ? named.displayName.trim() : '';
  return name || id;
}

function plotSignGeometry() {
  const post = new THREE.BoxGeometry(0.08, 0.9, 0.08);
  post.translate(0, 0.45, 0);
  const board = new THREE.BoxGeometry(0.5, 0.32, 0.04);
  board.translate(0, 0.86, 0.05);
  return mergeParts([post, board]);
}

/** A taller board for the utility stations, so the name reads from the game camera. */
function stationSignGeometry() {
  const post = new THREE.BoxGeometry(0.08, 0.9, 0.08);
  post.translate(0, 0.45, 0);
  const board = new THREE.BoxGeometry(1.2, 0.46, 0.04);
  board.translate(0, 1.0, 0.05);
  return mergeParts([post, board]);
}

/** A flat ring on the ground, facing up. */
function groundRingGeometry(inner, outer, y = 0.04) {
  const ring = new THREE.RingGeometry(inner, outer, 32);
  ring.rotateX(-Math.PI / 2);
  ring.translate(0, y, 0);
  return ring;
}

function streetSignGeometry() {
  const pole = new THREE.CylinderGeometry(0.04, 0.05, 2.5, 6);
  pole.translate(0, 1.25, 0);
  const a = new THREE.BoxGeometry(0.9, 0.18, 0.03);
  a.translate(0.35, 2.32, 0);
  const b = new THREE.BoxGeometry(0.03, 0.18, 0.9);
  b.translate(0, 2.1, 0.35);
  return mergeParts([pole, a, b]);
}

function mergeParts(geometries, { uvs = false } = {}) {
  const parts = geometries.map((geo) => (geo.index ? geo.toNonIndexed() : geo));
  const count = parts.reduce((sum, geo) => sum + geo.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = uvs ? new Float32Array(count * 2) : null;
  let offset = 0;
  parts.forEach((geo) => {
    const n = geo.attributes.position.count;
    position.set(geo.attributes.position.array, offset * 3);
    if (geo.attributes.normal) normal.set(geo.attributes.normal.array, offset * 3);
    if (uv) {
      const source = geo.attributes.uv?.array;
      if (source) uv.set(source, offset * 2);
    }
    offset += n;
    geo.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

function atlasGrid(cellCount) {
  const cols = 4;
  const rows = Math.max(1, Math.ceil(cellCount / cols));
  return { cols, rows };
}

function cellUv(index, cols, rows) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  return {
    u0: col / cols,
    u1: (col + 1) / cols,
    v1: 1 - row / rows,
    v0: 1 - (row + 1) / rows,
  };
}

function setPlaneUv(geo, index, cols, rows) {
  const { u0, u1, v0, v1 } = cellUv(index, cols, rows);
  const uv = geo.attributes.uv;
  if (!uv || uv.count < 4) return;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
}

/** Every vertex of a post or board reads one solid atlas cell. */
function assignSolidUv(geo, index, cols, rows) {
  const spot = cellUv(index, cols, rows);
  const u = (spot.u0 + spot.u1) / 2;
  const v = (spot.v0 + spot.v1) / 2;
  const count = geo.attributes.position.count;
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function place(geo, x, z, rotY) {
  geo.rotateY(rotY);
  geo.translate(x, 0, z);
  return geo;
}

function yawPoint(x, y, z, rot) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [x * c + z * s, y, -x * s + z * c];
}

export function plotSignName(entry) {
  if (entry.id === 'sign_plot_home') return 'Your Garden';
  const plotId = String(entry.id ?? '').replace(/^sign_/, '');
  const npcId = PLOT_GARDENER_IDS[plotId];
  const name = npcId ? getNPC(npcId)?.name : null;
  return name ? `${name}'s Garden` : 'Garden';
}

/** Caption for each utility station, by its trigger type. */
const STATION_SIGN_NAMES = Object.freeze({
  open_shop: 'Seed Stand',
  open_seeds: 'Seed Box',
  open_tools: 'Tool Shed',
  open_compost: 'Compost Bin',
});

export function stationSignName(entry) {
  return STATION_SIGN_NAMES[entry?.trigger?.type] ?? null;
}

export function streetSignNames(entry, placements = VILLAGE_PLACEMENTS) {
  return (entry.labels ?? []).map((id) => streetDisplayName(id, placements));
}

function lockLine(zoneId, state) {
  if (!state) return '';
  const access = evaluateZoneAccess(zoneId, state);
  if (access.allowed) return '';
  const blocker = access.blockers[0];
  if (!blocker) return '';
  if (blocker.type === 'reputation' || blocker.requirement === 'gus_river_path' || zoneId === 'riverside') {
    return 'Gus must trust you';
  }
  if (blocker.type === 'skill') return 'Practice a little more';
  if (blocker.type === 'festival') return 'Opens for a festival';
  if (blocker.type === 'quest') return 'Not open yet';
  return 'Locked';
}

export function gateSignLines(exit, state) {
  const zone = WORLD_MAP.zones?.[exit.destination];
  const name = zone?.name ?? exit.destination;
  const lock = lockLine(exit.destination, state);
  if (exit.destination === 'meadow') {
    const river = lockLine('riverside', state);
    if (river) return [name, `Riverside: ${river}`];
  }
  return lock ? [`${name}: ${lock}`] : [name];
}

function paintAtlas(captions) {
  const cellW = 256;
  const cellH = 64;
  const { cols, rows } = atlasGrid(SWATCHES.length + captions.length);
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext?.('2d');
  if (!ctx || typeof ctx.fillRect !== 'function' || typeof ctx.clearRect !== 'function') return null;
  try {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    SWATCHES.forEach((color, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      ctx.fillStyle = color;
      ctx.fillRect(col * cellW, row * cellH, cellW, cellH);
    });
    captions.forEach((caption, index) => {
      const cell = index + SWATCHES.length;
      const col = cell % cols;
      const row = Math.floor(cell / cols);
      const x = col * cellW;
      const y = row * cellH;
      ctx.fillStyle = '#f4e7cf';
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeStyle = '#5c3d1e';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 6, y + 6, cellW - 12, cellH - 12);
      ctx.fillStyle = '#1e110a';
      ctx.font = '700 28px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = String(caption).split('\n');
      lines.forEach((line, lineIndex) => {
        const yy = y + cellH / 2 + (lineIndex - (lines.length - 1) / 2) * 30;
        ctx.fillText(line, x + cellW / 2, yy, cellW - 28);
      });
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return { texture, cols, rows, canvas };
  } catch {
    return null;
  }
}

/**
 * @returns {{ group: THREE.Group, captions: string[] }}
 */
export function buildVillageSigns(layout, { state = null } = {}) {
  const captions = [];
  const planes = [];
  const solids = [];

  function addPlane(index, x, y, z, rotY, width, height) {
    const plane = new THREE.PlaneGeometry(width, height);
    plane.rotateY(rotY);
    plane.translate(x, y, z);
    planes.push({ geo: plane, index });
  }

  /**
   * One caption, printed on both faces of its board. The Village camera turns
   * to follow the gardener, so a sign is often seen from behind; the back plane
   * faces the other way (text reads left to right from there too) and shares
   * the caption's atlas cell, in the same mesh, so no draw call is added.
   * `back` is the back face point in world space.
   */
  function addLabel(caption, x, y, z, rotY, width, height, back = null) {
    const index = captions.length;
    captions.push(caption);
    addPlane(index, x, y, z, rotY, width, height);
    if (back) addPlane(index, back[0], back[1], back[2], rotY + Math.PI, width, height);
  }
  const backAt = (entry, local, rot) => {
    const [bx, by, bz] = yawPoint(local[0], local[1], local[2], rot);
    return [entry.x + bx, by, entry.z + bz];
  };

  (layout?.entries ?? []).forEach((entry) => {
    const rot = entry.rotation ?? 0;
    if (entry.asset === 'plot_sign_blank') {
      solids.push({ geo: place(plotSignGeometry(), entry.x, entry.z, rot), cell: BOARD });
      const [lx, ly, lz] = yawPoint(0, 0.86, 0.09, rot);
      addLabel(plotSignName(entry), entry.x + lx, ly, entry.z + lz, rot, 0.46, 0.26, backAt(entry, [0, 0.86, 0.01], rot));
    }
    if (entry.asset === 'street_sign') {
      solids.push({ geo: place(streetSignGeometry(), entry.x, entry.z, rot), cell: POLE });
      const names = streetSignNames(entry);
      if (names[0]) {
        const [lx, ly, lz] = yawPoint(0.35, 2.32, 0.03, rot);
        addLabel(names[0], entry.x + lx, ly, entry.z + lz, rot, 0.82, 0.16, backAt(entry, [0.35, 2.32, -0.03], rot));
      }
      if (names[1]) {
        const [lx, ly, lz] = yawPoint(0.03, 2.1, 0.35, rot);
        addLabel(names[1], entry.x + lx, ly, entry.z + lz, rot + Math.PI / 2, 0.82, 0.16, backAt(entry, [-0.03, 2.1, 0.35], rot));
      }
    }
  });

  // The four utility stations (Seed Stand, Seed Box, Tool Shed, Compost Bin):
  // a lettered sign beside each and a ring on the ground where its E prompt
  // opens. Same merged mesh and atlas as the signs above, so no draw call is added.
  (layout?.entries ?? []).forEach((entry) => {
    const name = stationSignName(entry);
    if (!name || !entry.footprint) return;
    const rot = entry.rotation ?? 0;
    const [ox, , oz] = yawPoint((entry.footprint.w / 2) + 0.6, 0, (entry.footprint.d / 2) + 0.25, rot);
    const sx = entry.x + ox;
    const sz = entry.z + oz;
    solids.push({ geo: place(stationSignGeometry(), sx, sz, rot), cell: BOARD });
    const [fx, fy, fz] = yawPoint(0, 1.0, 0.076, rot);
    const [bx, by, bz] = yawPoint(0, 1.0, 0.024, rot);
    addLabel(name, sx + fx, fy, sz + fz, rot, 1.12, 0.38, [sx + bx, by, sz + bz]);
    const trigger = (layout.interactables ?? []).find((item) => item.id === entry.id);
    if (trigger?.position) {
      const outer = Math.min(trigger.radius ?? 1.2, 1.4) * 0.78;
      solids.push({ geo: place(groundRingGeometry(outer - 0.12, outer), trigger.position.x, trigger.position.z, 0), cell: RING });
    }
  });

  const exits = WORLD_MAP.zones?.village?.exitPoints ?? [];
  exits.forEach((exit) => {
    const lines = gateSignLines(exit, state);
    solids.push({ geo: place(streetSignGeometry(), exit.position.x, exit.position.z, 0), cell: POLE });
    const [lx, ly, lz] = yawPoint(0.35, 2.32, 0.03, 0);
    addLabel(lines.join('\n'), exit.position.x + lx, ly, exit.position.z + lz, 0, 0.86, lines.length > 1 ? 0.34 : 0.18,
      backAt(exit.position, [0.35, 2.32, -0.03], 0));
  });

  const group = new THREE.Group();
  group.name = 'village-signs';
  if (!solids.length && !planes.length) return { group, captions };
  const { cols, rows } = atlasGrid(SWATCHES.length + captions.length);
  const atlas = typeof document === 'undefined' ? null : paintAtlas(captions);
  if (!atlas) {
    planes.forEach((plane) => plane.geo.dispose());
    solids.forEach((solid) => solid.geo.dispose());
    return { group, captions };
  }
  const pieces = [];
  solids.forEach((solid) => {
    assignSolidUv(solid.geo, solid.cell, cols, rows);
    pieces.push(solid.geo);
  });
  planes.forEach((plane) => {
    setPlaneUv(plane.geo, plane.index + SWATCHES.length, cols, rows);
    pieces.push(plane.geo);
  });
  const mesh = new THREE.Mesh(
    mergeParts(pieces, { uvs: true }),
    new THREE.MeshStandardMaterial({ map: atlas.texture, roughness: 0.9, metalness: 0 }),
  );
  mesh.name = 'village-sign-labels';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);
  return { group, captions };
}
