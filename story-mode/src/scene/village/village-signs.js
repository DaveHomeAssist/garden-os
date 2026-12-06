/**
 * Readable labels on the Village's blank plot and street signs, plus a gate
 * sign at each Village exit. Posts reuse the street-sign shape. Every label
 * shares one texture, so the whole set is two meshes.
 */
import * as THREE from 'three';
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { getNPC } from '../../data/npcs.js';
import { PLOT_GARDENER_IDS } from '../../game/village/village-residents.js';
import { evaluateZoneAccess } from '../zone-manager.js';

const STREET_NAMES = {
  street_a: 'Oak Lane',
  street_b: 'Garden Row',
  street_c: 'Market Road',
  street_d: 'Meadow Road',
};

function streetSignGeometry() {
  const pole = new THREE.CylinderGeometry(0.04, 0.05, 2.5, 6);
  pole.translate(0, 1.25, 0);
  const blade = new THREE.BoxGeometry(0.9, 0.22, 0.04);
  blade.translate(0, 2.2, 0.04);
  return mergeParts([pole, blade]);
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

function setPlaneUv(geo, index, cols, rows) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  const u0 = col / cols;
  const v1 = 1 - row / rows;
  const u1 = (col + 1) / cols;
  const v0 = 1 - (row + 1) / rows;
  const uv = geo.attributes.uv;
  if (!uv || uv.count < 4) return;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
}

export function plotSignName(entry) {
  if (entry.id === 'sign_plot_home') return 'Your Garden';
  const plotId = String(entry.id ?? '').replace(/^sign_/, '');
  const npcId = PLOT_GARDENER_IDS[plotId];
  const name = npcId ? getNPC(npcId)?.name : null;
  return name ? `${name}'s Garden` : 'Garden';
}

export function streetSignNames(entry) {
  return (entry.labels ?? []).map((id) => STREET_NAMES[id] ?? String(id).replace(/_/g, ' '));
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
  const cols = 4;
  const rows = Math.max(1, Math.ceil(captions.length / cols));
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext?.('2d');
  if (!ctx || typeof ctx.fillRect !== 'function' || typeof ctx.clearRect !== 'function') return null;
  try {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  captions.forEach((caption, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = col * cellW;
    const y = row * cellH;
    ctx.fillStyle = '#f4e7cf';
    ctx.fillRect(x + 4, y + 4, cellW - 8, cellH - 8);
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
  return { texture, cellW, cellH, cols, rows, canvas };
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
  const posts = [];

  function addLabel(caption, x, y, z, rotY, width, height) {
    const index = captions.length;
    captions.push(caption);
    const plane = new THREE.PlaneGeometry(width, height);
    plane.translate(0, 0, 0);
    plane.rotateY(rotY);
    plane.translate(x, y, z);
    planes.push({ geo: plane, index });
  }

  (layout?.entries ?? []).forEach((entry) => {
    if (entry.asset === 'plot_sign_blank') {
      const rot = entry.rotation ?? 0;
      addLabel(plotSignName(entry), entry.x + Math.sin(rot) * 0.08, 0.86, entry.z + Math.cos(rot) * 0.08, rot, 0.46, 0.22);
    }
    if (entry.asset === 'street_sign') {
      const names = streetSignNames(entry);
      const rot = entry.rotation ?? 0;
      if (names[0]) addLabel(names[0], entry.x + Math.sin(rot) * 0.06, 2.32, entry.z + Math.cos(rot) * 0.06, rot, 0.82, 0.16);
      if (names[1]) addLabel(names[1], entry.x + Math.cos(rot) * 0.06, 2.1, entry.z - Math.sin(rot) * 0.06, rot + Math.PI / 2, 0.82, 0.16);
    }
  });

  const exits = WORLD_MAP.zones?.village?.exitPoints ?? [];
  exits.forEach((exit) => {
    const lines = gateSignLines(exit, state);
    const caption = lines.join('\n');
    posts.push({ x: exit.position.x, z: exit.position.z });
    addLabel(caption, exit.position.x, 2.2, exit.position.z + 0.06, 0, 0.86, lines.length > 1 ? 0.34 : 0.18);
  });

  const group = new THREE.Group();
  group.name = 'village-signs';

  if (posts.length) {
    const postGeo = streetSignGeometry();
    const mergedPosts = mergeParts(posts.map((post) => {
      const clone = postGeo.clone();
      clone.translate(post.x, 0, post.z);
      return clone;
    }));
    postGeo.dispose();
    const postMesh = new THREE.Mesh(
      mergedPosts,
      new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.9, metalness: 0 }),
    );
    postMesh.name = 'village-gate-signs';
    postMesh.castShadow = true;
    group.add(postMesh);
  }

  if (planes.length && typeof document !== 'undefined') {
    const atlas = paintAtlas(captions);
    if (atlas) {
    const geos = planes.map((plane) => {
      setPlaneUv(plane.geo, plane.index, atlas.cols, atlas.rows);
      return plane.geo;
    });
    const merged = mergeParts(geos, { uvs: true });
    const mesh = new THREE.Mesh(
      merged,
      new THREE.MeshBasicMaterial({ map: atlas.texture, transparent: true, depthWrite: false }),
    );
    mesh.name = 'village-sign-labels';
    mesh.renderOrder = 2;
    group.add(mesh);
    }
  }

  return { group, captions };
}
