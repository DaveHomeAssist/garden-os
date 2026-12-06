/**
 * Town props kit: houses, the wildflower corner bed, the mailbox row and the
 * curb stones, built once and placed in any zone (backlog: "Improve
 * Neighborhood 3D models", 2026-12-05).
 *
 * Nothing in here knows which zone it is in. A house takes its footprint
 * from a zone's blocker (townHouseFromBlocker), a prop takes its position
 * from a forage spot, and buildTownDressing() turns a small placement table
 * into meshes. The Neighborhood is the first zone to use it; the one-world
 * plan (Dec 6) moves Gus's and Maya's houses, Lila's cottage and the forage
 * props into the Village, which only needs its own placement table.
 *
 * Footprints match the blockers exactly, so walking, NPC standing spots and
 * the minimap all agree with what is drawn. Pure Three.js, no textures to
 * load; canvas labels degrade to no label in headless tests. Deterministic:
 * no Math.random anywhere.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWN_STREET_ORIGIN } from '../town-street.js';

/**
 * House looks by resident, independent of where the house stands. Height is
 * a style choice; width and depth come from the blocker it is placed on.
 */
export const TOWN_HOUSE_STYLES = Object.freeze({
  gus: Object.freeze({ owner: 'Gus', h: 1.25, wall: 0x9c6b43, trim: 0xf1e3c8, roof: 0x4f3420 }),
  maya: Object.freeze({ owner: 'Maya', h: 1.35, wall: 0x7d93a8, trim: 0xf7f2ea, roof: 0x3f4b57 }),
  lila: Object.freeze({ owner: 'Lila', h: 1.0, wall: 0xe8dcc4, trim: 0x8b6a4d, roof: 0xa8553a, awning: true }),
});

const ROOF_OVERHANG = 0.14;

/**
 * Shared look for one batch of props. Colour lives in a vertex attribute, so
 * every static part of every prop can share these two materials instead of
 * owning one each. Create one per zone/chunk (buildTownDressing does) and
 * track it with that zone's ResourceTracker; never keep one at module level,
 * because disposeAll() on a zone change would free it under a neighbour.
 */
export function createTownKit() {
  return {
    opaque: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.4, metalness: 0, emissive: 0xf2c25c, emissiveIntensity: 0.35,
    }),
  };
}

const _relative = new THREE.Matrix4();
const _rootInverse = new THREE.Matrix4();

function colouredGeometry(mesh, relative) {
  const source = mesh.geometry;
  const geometry = (source.index ? source.toNonIndexed() : source.clone());
  geometry.deleteAttribute('uv');
  geometry.clearGroups();
  geometry.applyMatrix4(relative);
  const count = geometry.attributes.position.count;
  const colours = new Float32Array(count * 3);
  const { r, g, b } = mesh.material.color;
  for (let i = 0; i < count; i += 1) {
    colours[i * 3] = r;
    colours[i * 3 + 1] = g;
    colours[i * 3 + 2] = b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/**
 * Collapse a built prop into two meshes (opaque + lit glass) on the kit's
 * shared materials. Textured parts (name plaques) stay separate meshes.
 * Position, userData and name of `root` are untouched, so callers still place
 * and find it exactly as before. Visual difference: small metal highlights
 * (door knob) render as plain colour.
 */
export function bakeTownProp(root, kit) {
  root.updateMatrixWorld(true);
  _rootInverse.copy(root.matrixWorld).invert();
  const opaque = [];
  const glass = [];
  const keep = [];
  const meshes = [];
  root.traverse((child) => { if (child.isMesh) meshes.push(child); });
  meshes.forEach((mesh) => {
    const material = mesh.material;
    if (!material?.isMeshStandardMaterial) {
      keep.push(mesh);
      return;
    }
    _relative.multiplyMatrices(_rootInverse, mesh.matrixWorld);
    const geometry = colouredGeometry(mesh, _relative);
    (material.emissive.getHex() !== 0 ? glass : opaque).push(geometry);
  });
  keep.forEach((mesh) => root.attach(mesh));
  meshes.forEach((mesh) => {
    if (keep.includes(mesh)) return;
    mesh.parent?.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
  [...root.children].forEach((child) => { if (!child.isMesh) root.remove(child); });
  [[opaque, kit.opaque, 'opaque'], [glass, kit.glass, 'glass']].forEach(([list, material, label]) => {
    if (!list.length) return;
    const merged = mergeGeometries(list, false);
    list.forEach((geometry) => geometry.dispose());
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `${root.name}:${label}`;
    root.add(mesh);
  });
  return root;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, ...extra });
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Gabled roof whose ridge runs along x, sized to cover a w x d footprint. */
function gableRoof(w, d, rise, material) {
  const halfD = d / 2 + ROOF_OVERHANG;
  const shape = new THREE.Shape();
  shape.moveTo(-halfD, 0);
  shape.lineTo(halfD, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const length = w + ROOF_OVERHANG * 2;
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geometry.translate(0, 0, -length / 2);
  const roof = new THREE.Mesh(geometry, material);
  roof.rotation.y = Math.PI / 2;
  return roof;
}

/** Canvas-texture plaque; returns null where 2D canvas is unavailable. */
export function makeNamePlaque(text, { width = 0.9, height = 0.24, bg = '#5d3b22', fg = '#f7f2ea' } = {}) {
  const canvas = globalThis.document?.createElement?.('canvas');
  let context = null;
  try { context = canvas?.getContext?.('2d') ?? null; } catch { context = null; }
  if (!context) return null;
  canvas.width = 256;
  canvas.height = Math.round(256 * (height / width));
  context.fillStyle = bg;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = fg;
  context.font = `bold ${Math.round(canvas.height * 0.58)}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture }));
  plaque.name = `plaque:${text}`;
  return plaque;
}

// Face offsets: where a door/plaque sits and which way it looks. 'front' is
// the +z face, the one the zone camera looks at.
function faceFrame(side, w, d) {
  switch (side) {
    case 'east': return { x: w / 2, z: 0, rotY: Math.PI / 2, span: d };
    case 'west': return { x: -w / 2, z: 0, rotY: -Math.PI / 2, span: d };
    case 'north': return { x: 0, z: -d / 2, rotY: Math.PI, span: w };
    default: return { x: 0, z: d / 2, rotY: 0, span: w };
  }
}

export function makeTownHouse(def) {
  const { w, d, h } = def.size;
  const group = new THREE.Group();
  group.name = `town-house:${def.id}`;
  group.userData.townProp = 'house';
  group.userData.owner = def.owner;

  const wallMat = mat(def.wall);
  const trimMat = mat(def.trim);
  const roofMat = mat(def.roof);
  const glassMat = mat(0xffe7a8, { emissive: 0xf2c25c, emissiveIntensity: 0.35, roughness: 0.4 });
  const doorMat = mat(0x5a3a22);

  // Foundation + walls.
  group.add(box(w + 0.08, 0.12, d + 0.08, mat(0x8a8277), 0, 0.06, 0));
  group.add(box(w, h, d, wallMat, 0, 0.12 + h / 2, 0));
  // Corner trim boards.
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    group.add(box(0.07, h, 0.07, trimMat, sx * (w / 2), 0.12 + h / 2, sz * (d / 2)));
  });

  const roofY = 0.12 + h;
  const roof = gableRoof(w, d, Math.min(0.9, d * 0.55), roofMat);
  roof.position.y = roofY;
  group.add(roof);
  // Chimney on the back half, so it never hides the door from the camera.
  group.add(box(0.22, 0.6, 0.22, mat(0x8c4a36), w * 0.28, roofY + 0.35, -d * 0.18));

  // Door, step and plaque on the street side.
  const door = faceFrame(def.door, w, d);
  const doorGroup = new THREE.Group();
  doorGroup.position.set(door.x, 0, door.z);
  doorGroup.rotation.y = door.rotY;
  doorGroup.add(box(0.36, 0.7, 0.04, doorMat, 0, 0.12 + 0.35, 0.02));
  doorGroup.add(box(0.46, 0.06, 0.05, trimMat, 0, 0.12 + 0.72, 0.03));
  doorGroup.add(box(0.03, 0.03, 0.03, mat(0xd4a832, { metalness: 0.4 }), 0.12, 0.12 + 0.36, 0.05));
  doorGroup.add(box(0.6, 0.08, 0.26, mat(0x9a9186), 0, 0.04, 0.15));
  const plaque = def.labels === false ? null : makeNamePlaque(`${def.owner}'s`, { width: 0.5, height: 0.15 });
  if (plaque) {
    plaque.position.set(0, 0.12 + 0.95, 0.045);
    doorGroup.add(plaque);
  }
  group.add(doorGroup);

  // Two lit windows on the face toward the camera (+z) and one per side.
  const frontZ = d / 2 + 0.021;
  const windowXs = def.door === 'front' ? [-w * 0.3, w * 0.3] : [-w * 0.22, w * 0.22];
  windowXs.forEach((x) => {
    group.add(box(0.34, 0.3, 0.02, glassMat, x, 0.12 + h * 0.58, frontZ));
    group.add(box(0.42, 0.05, 0.03, trimMat, x, 0.12 + h * 0.58 - 0.18, frontZ + 0.005));
  });
  [-1, 1].forEach((sx) => {
    if ((sx > 0 && def.door === 'east') || (sx < 0 && def.door === 'west')) return;
    const side = box(0.02, 0.28, 0.3, glassMat, sx * (w / 2 + 0.021), 0.12 + h * 0.58, 0);
    group.add(side);
  });

  if (def.awning) {
    // Food-stall awning and counter over the left half of the front, clear
    // of the spot the stall keeper stands on (right of the door).
    const stripes = 5;
    const span = w * 0.42;
    const left = -w * 0.47;
    const stripeW = span / stripes;
    for (let i = 0; i < stripes; i++) {
      const stripe = box(stripeW, 0.04, 0.4, mat(i % 2 ? 0xf7f2ea : 0xc44536), left + stripeW * (i + 0.5), 0.12 + h * 0.88, d / 2 + 0.19);
      stripe.rotation.x = 0.3;
      group.add(stripe);
    }
    group.add(box(span * 0.9, 0.34, 0.28, mat(0x8a5a32), left + span / 2, 0.17, d / 2 + 0.2));
    group.add(box(span * 0.9, 0.04, 0.32, mat(0xe8dcc4), left + span / 2, 0.36, d / 2 + 0.2));
  }

  group.position.set(def.center.x, 0, def.center.z);
  return group;
}

/** The corner bed forage spot: a low cedar frame full of wildflowers. */
export function makeCornerBed({ x, z }, { w = 2.8, d = 2.4, labels = true } = {}) {
  const group = new THREE.Group();
  group.name = 'town-corner-bed';
  group.userData.townProp = 'corner_bed';
  const wood = mat(0x9a6438);
  const t = 0.12;
  const h = 0.22;
  group.add(box(w, h, t, wood, 0, h / 2, -d / 2 + t / 2));
  group.add(box(w, h, t, wood, 0, h / 2, d / 2 - t / 2));
  group.add(box(t, h, d, wood, -w / 2 + t / 2, h / 2, 0));
  group.add(box(t, h, d, wood, w / 2 - t / 2, h / 2, 0));
  group.add(box(w - t * 2, 0.04, d - t * 2, mat(0x4a321d), 0, h - 0.04, 0));
  const stem = mat(0x4f8f3e);
  const petals = [0xe8c84a, 0xe86a8a, 0xf7f2ea, 0x9a7ce0, 0xf08a3c].map((c) => mat(c));
  // Deterministic scatter (no Math.random: same bed every visit).
  for (let i = 0; i < 22; i++) {
    const u = ((i * 37) % 22) / 22;
    const v = ((i * 53) % 22) / 22;
    const px = -w / 2 + 0.3 + u * (w - 0.6);
    const pz = -d / 2 + 0.3 + v * (d - 0.6);
    const tall = 0.16 + ((i * 7) % 5) * 0.03;
    group.add(box(0.025, tall, 0.025, stem, px, h + tall / 2, pz));
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), petals[i % petals.length]);
    bloom.position.set(px, h + tall + 0.03, pz);
    group.add(bloom);
  }
  const plaque = labels ? makeNamePlaque('Corner Bed', { width: 0.7, height: 0.18, bg: '#3d7a4f' }) : null;
  if (plaque) {
    plaque.position.set(-w / 2 + 0.5, 0.42, d / 2 + 0.02);
    group.add(plaque);
    group.add(box(0.04, 0.34, 0.04, wood, -w / 2 + 0.5, 0.17, d / 2 + 0.01));
  }
  group.position.set(x, 0, z);
  return group;
}

/** Row of mailboxes with the mint patch at their feet (mailbox mint forage). */
export function makeMailboxRow({ x, z }) {
  const group = new THREE.Group();
  group.name = 'town-mailboxes';
  group.userData.townProp = 'mailbox_row';
  const post = mat(0x5d3b22);
  const colors = [0x3f4b57, 0xc44536, 0x3d7a4f, 0x9c6b43];
  colors.forEach((color, i) => {
    const dz = (i - 1.5) * 0.36;
    group.add(box(0.06, 0.8, 0.06, post, 0, 0.4, dz));
    group.add(box(0.34, 0.2, 0.22, mat(color), 0, 0.88, dz));
    group.add(box(0.02, 0.12, 0.04, mat(0xd94a36), 0.16, 0.98, dz + 0.08));
  });
  const mint = mat(0x5fbf63);
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), mint);
    leaf.scale.set(1, 0.6, 1);
    leaf.position.set(0.35 + (i % 3) * 0.14, 0.06, -0.3 + Math.floor(i / 3) * 0.3);
    group.add(leaf);
  }
  group.position.set(x, 0, z);
  return group;
}

/** Curb stones forage spot: a tidy pile of rounded stones on the verge. */
export function makeCurbStones({ x, z }) {
  const group = new THREE.Group();
  group.name = 'town-curb-stones';
  group.userData.townProp = 'curb_stones';
  const tones = [0x9a9186, 0x7f786f, 0xb3aa9c].map((c) => mat(c));
  [[0, 0, 0.2], [0.28, 0.1, 0.16], [-0.24, 0.12, 0.15], [0.08, -0.22, 0.14], [0.06, 0.04, 0.12]].forEach(([dx, dz, r], i) => {
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), tones[i % tones.length]);
    stone.scale.set(1, 0.65, 1);
    stone.position.set(dx, r * 0.55 + (i === 4 ? 0.16 : 0), dz);
    stone.rotation.y = i * 0.9;
    group.add(stone);
  });
  group.position.set(x, 0, z);
  return group;
}

/** Prop builders by kind, so placement tables stay plain data. */
export const TOWN_PROP_BUILDERS = Object.freeze({
  corner_bed: makeCornerBed,
  mailbox_row: makeMailboxRow,
  curb_stones: makeCurbStones,
});

/**
 * A house definition from a zone blocker ({ id, minX, maxX, minZ, maxZ }) and
 * a style id from TOWN_HOUSE_STYLES. Returns null for an unknown blocker or
 * style, so a missing spec entry leaves a gap instead of a misplaced house.
 */
export function townHouseFromBlocker(blocker, styleId, { door = 'front' } = {}) {
  const style = TOWN_HOUSE_STYLES[styleId];
  if (!style || !blocker) return null;
  const { minX, maxX, minZ, maxZ } = blocker;
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite)) return null;
  const { h, ...look } = style;
  return {
    ...look,
    id: blocker.id,
    style: styleId,
    center: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 },
    size: { w: maxX - minX, d: maxZ - minZ, h },
    door,
  };
}

/**
 * Neighbourhood street, copied into the Village. The shift sits it just
 * south of the home plot, in front of the spawn camera, and west of the
 * straight walk from that spawn (-18.46, 14.18) to the meadow seam at x = 41.
 * That walk's length does not change.
 */
export const VILLAGE_TOWN_ORIGIN = TOWN_STREET_ORIGIN;

/** Same blockers and forage spots, moved by `origin`. Does not edit the source zone. */
export function villageTownZoneDef(zoneDef, origin = VILLAGE_TOWN_ORIGIN) {
  return {
    blockers: (zoneDef?.blockers ?? []).map((blocker) => ({
      ...blocker,
      minX: blocker.minX + origin.x,
      maxX: blocker.maxX + origin.x,
      minZ: blocker.minZ + origin.z,
      maxZ: blocker.maxZ + origin.z,
    })),
    foraging: {
      spots: (zoneDef?.foraging?.spots ?? []).map((spot) => ({
        ...spot,
        position: {
          x: spot.position.x + origin.x,
          z: spot.position.z + origin.z,
        },
      })),
    },
  };
}

/**
 * Meshes for one zone's placement table.
 * @param {{ houses?: Array<{ blocker: string, style: string, door?: string }>,
 *           props?: Array<{ kind: string, spot: string, fallback?: {x:number,z:number} }> }} layout
 * @param {{ blockers?: object[], foraging?: { spots?: object[] } }} zoneDef  the zone's WORLD_MAP entry
 * @param {{ kit?: ReturnType<typeof createTownKit>, bake?: boolean, labels?: boolean, merge?: boolean }} [options]
 *   bake (default true) merges each prop into one opaque and one glass mesh on
 *   a shared kit; pass the zone's own kit to share materials across calls.
 *   merge folds every prop into one opaque mesh and one glass mesh.
 *   labels (default true) adds the canvas name plaques.
 * @returns {THREE.Object3D[]}
 */
export function buildTownDressing(layout = {}, zoneDef = {}, { kit = null, bake = true, labels = true, merge = false } = {}) {
  const sharedKit = (bake || merge) ? (kit ?? createTownKit()) : null;
  const finish = (prop) => (bake && !merge ? bakeTownProp(prop, sharedKit) : prop);
  const blockers = zoneDef?.blockers ?? [];
  const spots = zoneDef?.foraging?.spots ?? [];
  const out = [];
  (layout.houses ?? []).forEach(({ blocker, style, door }) => {
    const def = townHouseFromBlocker(blockers.find((entry) => entry.id === blocker), style, { door });
    if (def) out.push(finish(makeTownHouse({ ...def, labels })));
  });
  (layout.props ?? []).forEach(({ kind, spot, fallback }) => {
    const build = TOWN_PROP_BUILDERS[kind];
    const position = spots.find((entry) => entry.id === spot)?.position ?? fallback;
    if (build && position) out.push(finish(build(position, { labels })));
  });
  if (!merge || !out.length) return out;
  const root = new THREE.Group();
  root.name = 'town-dressing';
  out.forEach((prop) => root.add(prop));
  return [bakeTownProp(root, sharedKit)];
}
