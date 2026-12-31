/**
 * Village station kit: finished low-poly replacements for the graybox
 * placeholders. Same look as the town props kit (plain boxes, vertex colours,
 * MeshStandardMaterial, no textures, no randomness). Collision, triggers and
 * footprints stay on the placement entries; these builders only draw.
 */
import * as THREE from 'three';
import { bakeVertexColoured } from '../vertex-colour-bake.js';

/** Town-kit palette, reused so the Village stations match Gus / Maya / Lila. */
export const VILLAGE_KIT = Object.freeze({
  wood: 0x9a6438,
  woodDark: 0x6b4a32,
  post: 0x5d3b22,
  lid: 0x8a5a32,
  compost: 0x4a321d,
  compostLit: 0x6b4b30,
  trim: 0xc8b48c,
  cream: 0xf1e3c8,
  latch: 0xd4a832,
  glass: 0xffe7a8,
  foundation: 0x8a8277,
  door: 0x5a3a22,
  soil: 0x6b4b30,
  soilDark: 0x4a321d,
  hedge: 0x3f6b35,
  hedgeLit: 0x5f8f45,
  hedgeDeep: 0x2f5428,
  canopy: 0xd6a648,
  canopyAlt: 0xf7f2ea,
  shopWall: 0xd9c6a0,
  shopRoof: 0x5f7a6a,
  shed: 0x98653a,
  chimney: 0x8c4a36,
  chimneyDark: 0x6e3a2a,
});

/** House looks cycled across the seven graybox houses. Footprint stays 8 x 7. */
export const HOUSE_LOOKS = Object.freeze([
  Object.freeze({ wall: 0xe9dcc4, trim: 0xf1e3c8, roof: 0x9a5b45, doorX: 0, windowShift: 0, chimney: true, siding: 0xdccfb4 }),
  Object.freeze({ wall: 0x9c6b43, trim: 0xf1e3c8, roof: 0x4f3420, doorX: -1.6, windowShift: 0.7, chimney: false, siding: 0x8a5c38 }),
  Object.freeze({ wall: 0x7d93a8, trim: 0xf7f2ea, roof: 0x3f4b57, doorX: 1.6, windowShift: -0.7, chimney: true, siding: 0x6d8498 }),
]);

export const COMPOST_BIN_SIZE = Object.freeze({ w: 1.6, d: 1.2, h: 1.02 });
export const SEED_BOX_SIZE = Object.freeze({ w: 0.9, d: 0.6 });
export const SHED_SIZE = Object.freeze({ w: 2.4, d: 2.0 });
export const STAND_SIZE = Object.freeze({ w: 3.0, d: 2.0 });
export const SHOP_SIZE = Object.freeze({ w: 8.0, d: 7.0 });
export const HOUSE_SIZE = Object.freeze({ w: 8.0, d: 7.0, wallH: 3.0, roofH: 1.7 });
export const LOT_SIZE = Object.freeze({ w: 10.0, d: 10.0, soil: 8.0 });

const ROOF_OVERHANG = 0.28;
const CHAMFER = 0.045;

function boxAt(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** Box with the four vertical edges cut back, so hard corners catch a highlight. */
function chamferBoxAt(w, h, d, x, y, z, chamfer = CHAMFER) {
  const c = Math.min(chamfer, w * 0.22, d * 0.22);
  if (c < 0.012) return boxAt(w, h, d, x, y, z);
  const hw = w / 2;
  const hd = d / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + c, -hd);
  shape.lineTo(hw - c, -hd);
  shape.lineTo(hw, -hd + c);
  shape.lineTo(hw, hd - c);
  shape.lineTo(hw - c, hd);
  shape.lineTo(-hw + c, hd);
  shape.lineTo(-hw, hd - c);
  shape.lineTo(-hw, -hd + c);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(x, y - h / 2, z);
  return geometry;
}

function gableRoofGeometry(w, d, rise) {
  const halfD = d / 2 + ROOF_OVERHANG;
  const shape = new THREE.Shape();
  shape.moveTo(-halfD, 0);
  shape.lineTo(halfD, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const length = w + ROOF_OVERHANG * 2;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  geometry.translate(0, 0, -length / 2);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

function openLid(w, d, hingeY, hingeZ, angle) {
  const lidD = d - 0.06;
  const g = new THREE.BoxGeometry(w - 0.04, 0.05, lidD);
  g.translate(0, 0.025, lidD / 2);
  g.rotateX(angle);
  g.translate(0, hingeY, hingeZ);
  return g;
}

function addWindow(add, x, y, z, ww, wh, axis, trim) {
  if (axis === 'z') {
    add(boxAt(ww, wh, 0.05, x, y, z), VILLAGE_KIT.glass);
    add(boxAt(ww + 0.12, 0.07, 0.07, x, y - wh / 2 - 0.03, z + 0.015), trim);
    add(boxAt(ww + 0.12, 0.06, 0.06, x, y + wh / 2 + 0.025, z + 0.01), trim);
    add(boxAt(0.06, wh + 0.08, 0.06, x - ww / 2 - 0.03, y, z + 0.01), trim);
    add(boxAt(0.06, wh + 0.08, 0.06, x + ww / 2 + 0.03, y, z + 0.01), trim);
    add(boxAt(0.035, wh - 0.08, 0.03, x, y, z + 0.03), trim);
    add(boxAt(ww - 0.08, 0.035, 0.03, x, y, z + 0.03), trim);
  } else {
    const sx = Math.sign(x) || 1;
    add(boxAt(0.05, wh, ww, x, y, z), VILLAGE_KIT.glass);
    add(boxAt(0.07, 0.07, ww + 0.12, x + sx * 0.015, y - wh / 2 - 0.03, z), trim);
    add(boxAt(0.06, 0.06, ww + 0.12, x + sx * 0.01, y + wh / 2 + 0.025, z), trim);
    add(boxAt(0.06, wh + 0.08, 0.06, x + sx * 0.01, y, z - ww / 2 - 0.03), trim);
    add(boxAt(0.06, wh + 0.08, 0.06, x + sx * 0.01, y, z + ww / 2 + 0.03), trim);
  }
}

function addWindows(add, w, d, wallH, shift, trim) {
  const frontZ = d / 2 + 0.03;
  const y = 0.12 + wallH * 0.58;
  [-w * 0.28 + shift, w * 0.28 + shift].forEach((x) => {
    addWindow(add, x, y, frontZ, 0.7, 0.62, 'z', trim);
  });
  [-1, 1].forEach((sx) => {
    addWindow(add, sx * (w / 2 + 0.03), y, 0, 0.62, 0.55, 'x', trim);
  });
}

function addDoorFrame(add, x, y, z, dw, dh, trim) {
  add(boxAt(dw, dh, 0.07, x, y, z), VILLAGE_KIT.door);
  add(boxAt(0.08, dh + 0.1, 0.08, x - dw / 2 - 0.03, y, z + 0.015), trim);
  add(boxAt(0.08, dh + 0.1, 0.08, x + dw / 2 + 0.03, y, z + 0.015), trim);
  add(boxAt(dw + 0.22, 0.09, 0.09, x, y + dh / 2 + 0.04, z + 0.02), trim);
  add(boxAt(0.08, 0.08, 0.05, x + dw * 0.32, y, z + 0.05), VILLAGE_KIT.latch);
}

function addRoofTrim(add, w, d, rise, trim, roof) {
  const length = w + ROOF_OVERHANG * 2;
  const halfD = d / 2 + ROOF_OVERHANG;
  add(boxAt(length + 0.04, 0.07, 0.08, 0, 0.02, halfD - 0.02), trim);
  add(boxAt(length + 0.04, 0.07, 0.08, 0, 0.02, -(halfD - 0.02)), trim);
  add(boxAt(0.08, 0.08, d + ROOF_OVERHANG * 2, -(w / 2 + ROOF_OVERHANG - 0.02), rise * 0.48, 0), trim);
  add(boxAt(0.08, 0.08, d + ROOF_OVERHANG * 2, w / 2 + ROOF_OVERHANG - 0.02, rise * 0.48, 0), trim);
  add(boxAt(length * 0.92, 0.06, 0.1, 0, rise - 0.02, 0), roof);
}

/**
 * Slatted cedar compost bin sized to the 1.6 x 1.2 m station footprint.
 * One merged vertex-coloured geometry, origin at the footprint centre, y = 0
 * on the ground. Used as authored-size InstancedMesh geometry (no extra scale).
 */
export function compostBinGeometry(w = COMPOST_BIN_SIZE.w, d = COMPOST_BIN_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  const post = 0.09;
  const wallH = 0.86;
  const inset = 0.015;
  const px = w / 2 - post / 2 - inset;
  const pz = d / 2 - post / 2 - inset;

  add(chamferBoxAt(w - 0.04, 0.06, d - 0.04, 0, 0.03, 0, 0.02), VILLAGE_KIT.woodDark);
  add(boxAt(w - 0.16, wallH - 0.08, d - 0.16, 0, 0.08 + (wallH - 0.08) / 2, 0), VILLAGE_KIT.compost);

  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    add(chamferBoxAt(post, wallH, post, sx * px, wallH / 2, sz * pz, 0.018), VILLAGE_KIT.post);
  });

  const slatH = 0.09;
  const gap = 0.055;
  const slatT = 0.045;
  for (let i = 0; i < 4; i += 1) {
    const y = 0.12 + i * (slatH + gap) + slatH / 2;
    const tone = i % 2 ? VILLAGE_KIT.wood : VILLAGE_KIT.woodDark;
    add(boxAt(w - post * 2 - 0.02, slatH, slatT, 0, y, pz), tone);
    add(boxAt(w - post * 2 - 0.02, slatH, slatT, 0, y, -pz), tone);
    add(boxAt(slatT, slatH, d - post * 2 - 0.02, px, y, 0), tone);
    add(boxAt(slatT, slatH, d - post * 2 - 0.02, -px, y, 0), tone);
    add(boxAt(w - post * 2 - 0.08, 0.012, slatT + 0.01, 0, y + slatH / 2 + 0.01, pz), VILLAGE_KIT.post);
    add(boxAt(w - post * 2 - 0.08, 0.012, slatT + 0.01, 0, y + slatH / 2 + 0.01, -pz), VILLAGE_KIT.post);
  }

  add(boxAt(w - 0.28, 0.22, d - 0.28, 0, wallH - 0.08, 0), VILLAGE_KIT.compostLit);

  const hingeY = wallH;
  const hingeZ = -pz;
  add(openLid(w, d, hingeY, hingeZ, -0.28), VILLAGE_KIT.lid);
  add(boxAt(w - 0.18, 0.012, 0.04, 0, wallH + 0.07, -0.08), VILLAGE_KIT.woodDark);
  add(boxAt(w - 0.18, 0.012, 0.04, 0, wallH + 0.05, 0.1), VILLAGE_KIT.woodDark);
  add(boxAt(w - 0.1, 0.035, 0.06, 0, wallH + 0.08, d / 2 - 0.12), VILLAGE_KIT.trim);
  add(boxAt(0.08, 0.05, 0.04, 0, wallH - 0.04, d / 2 - 0.01), VILLAGE_KIT.latch);

  return bakeVertexColoured(parts);
}

/** Lidded seed crate with a few packet blocks, sized to the 0.9 x 0.6 m footprint. */
export function seedBoxGeometry(w = SEED_BOX_SIZE.w, d = SEED_BOX_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(chamferBoxAt(w, 0.08, d, 0, 0.04, 0, 0.02), VILLAGE_KIT.woodDark);
  add(boxAt(w - 0.06, 0.42, 0.05, 0, 0.29, d / 2 - 0.03), VILLAGE_KIT.wood);
  add(boxAt(w - 0.06, 0.42, 0.05, 0, 0.29, -(d / 2 - 0.03)), VILLAGE_KIT.wood);
  add(boxAt(0.05, 0.42, d - 0.06, w / 2 - 0.03, 0.29, 0), VILLAGE_KIT.woodDark);
  add(boxAt(0.05, 0.42, d - 0.06, -(w / 2 - 0.03), 0.29, 0), VILLAGE_KIT.woodDark);
  for (let i = 0; i < 3; i += 1) {
    const y = 0.16 + i * 0.12;
    add(boxAt(w - 0.1, 0.012, 0.02, 0, y, d / 2 - 0.01), VILLAGE_KIT.post);
    add(boxAt(w - 0.1, 0.012, 0.02, 0, y, -(d / 2 - 0.01)), VILLAGE_KIT.post);
  }
  add(boxAt(w - 0.14, 0.08, d - 0.14, 0, 0.46, 0), VILLAGE_KIT.compost);
  add(openLid(w, d, 0.5, -(d / 2 - 0.04), -0.35), VILLAGE_KIT.lid);
  add(boxAt(w - 0.16, 0.012, 0.035, 0, 0.56, -0.04), VILLAGE_KIT.woodDark);
  [[-0.18, 0xe8c84a], [0.0, 0x5aab6b], [0.18, 0xc45c4a]].forEach(([x, color]) => {
    add(chamferBoxAt(0.14, 0.1, 0.1, x, 0.55, 0.04, 0.015), color);
  });
  add(boxAt(0.1, 0.04, 0.04, 0, 0.52, d / 2 - 0.02), VILLAGE_KIT.latch);
  return bakeVertexColoured(parts);
}

export function shedWallsGeometry(w = SHED_SIZE.w, d = SHED_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  const h = 2.0;
  add(chamferBoxAt(w + 0.08, 0.1, d + 0.08, 0, 0.05, 0, 0.03), VILLAGE_KIT.foundation);
  add(chamferBoxAt(w, h, d, 0, 0.1 + h / 2, 0), VILLAGE_KIT.shed);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    add(boxAt(0.08, h, 0.08, sx * (w / 2), 0.1 + h / 2, sz * (d / 2)), VILLAGE_KIT.trim);
  });
  add(boxAt(w + 0.04, 0.07, 0.08, 0, 0.1 + h - 0.02, d / 2 + 0.01), VILLAGE_KIT.trim);
  add(boxAt(w + 0.04, 0.07, 0.08, 0, 0.1 + h - 0.02, -(d / 2 + 0.01)), VILLAGE_KIT.trim);
  addDoorFrame(add, 0, 0.1 + 0.68, d / 2 + 0.03, 0.7, 1.35, VILLAGE_KIT.trim);
  addWindow(add, w / 2 + 0.03, 0.1 + h * 0.62, 0, 0.42, 0.36, 'x', VILLAGE_KIT.trim);
  add(boxAt(0.86, 0.08, 0.28, 0, 0.04, d / 2 + 0.16), VILLAGE_KIT.foundation);
  return bakeVertexColoured(parts);
}

export function shedRoofGeometry(w = SHED_SIZE.w, d = SHED_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(gableRoofGeometry(w, d, 0.8), VILLAGE_KIT.woodDark);
  addRoofTrim(add, w, d, 0.8, VILLAGE_KIT.trim, VILLAGE_KIT.woodDark);
  return bakeVertexColoured(parts);
}

/** Market stand: counter, posts and a striped canopy, inside the 3.0 x 2.0 m footprint. */
export function marketStandGeometry(w = STAND_SIZE.w, d = STAND_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(chamferBoxAt(w, 0.9, d * 0.55, 0, 0.45, d * 0.12, 0.03), VILLAGE_KIT.wood);
  add(boxAt(w + 0.04, 0.06, d * 0.58, 0, 0.93, d * 0.12), VILLAGE_KIT.cream);
  for (let i = 0; i < 4; i += 1) {
    add(boxAt(w - 0.08, 0.014, 0.02, 0, 0.18 + i * 0.18, d * 0.12 + d * 0.275), VILLAGE_KIT.woodDark);
  }
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    add(chamferBoxAt(0.08, 2.15, 0.08, sx * (w / 2 - 0.08), 1.08, sz * (d / 2 - 0.08), 0.016), VILLAGE_KIT.post);
  });
  const stripes = 6;
  const stripeW = (w + 0.1) / stripes;
  for (let i = 0; i < stripes; i += 1) {
    const x = -w / 2 + stripeW * (i + 0.5);
    add(boxAt(stripeW - 0.01, 0.08, d + 0.08, x, 2.22, 0), i % 2 ? VILLAGE_KIT.canopyAlt : VILLAGE_KIT.canopy);
  }
  add(boxAt(w + 0.14, 0.05, 0.06, 0, 2.16, d / 2 + 0.02), VILLAGE_KIT.trim);
  [[-0.7, 0xc45c4a], [0, 0xe8c84a], [0.7, 0x5aab6b]].forEach(([x, color]) => {
    add(chamferBoxAt(0.28, 0.16, 0.22, x, 1.04, d * 0.12, 0.02), color);
  });
  return bakeVertexColoured(parts);
}

export function shopWallsGeometry(w = SHOP_SIZE.w, d = SHOP_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  const h = 3.4;
  add(chamferBoxAt(w + 0.1, 0.12, d + 0.1, 0, 0.06, 0, 0.03), VILLAGE_KIT.foundation);
  add(chamferBoxAt(w, h, d, 0, 0.12 + h / 2, 0), VILLAGE_KIT.shopWall);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    add(boxAt(0.1, h, 0.1, sx * (w / 2), 0.12 + h / 2, sz * (d / 2)), VILLAGE_KIT.cream);
  });
  add(boxAt(w + 0.06, 0.08, 0.08, 0, 0.12 + h - 0.02, d / 2 + 0.01), VILLAGE_KIT.cream);
  addDoorFrame(add, 0, 0.12 + 1.05, d / 2 + 0.04, 1.1, 2.1, VILLAGE_KIT.cream);
  addWindows(add, w, d, h, 0, VILLAGE_KIT.cream);
  add(boxAt(1.4, 0.1, 0.42, 0, 0.05, d / 2 + 0.24), VILLAGE_KIT.foundation);
  add(boxAt(1.15, 0.08, 0.28, 0, 0.12, d / 2 + 0.16), VILLAGE_KIT.foundation);
  const stripes = 7;
  const span = w * 0.55;
  const stripeW = span / stripes;
  for (let i = 0; i < stripes; i += 1) {
    add(boxAt(stripeW - 0.01, 0.05, 0.55, -w * 0.18 + stripeW * (i + 0.5), 0.12 + h * 0.78, d / 2 + 0.22), i % 2 ? VILLAGE_KIT.canopyAlt : 0xc44536);
  }
  add(boxAt(span + 0.08, 0.05, 0.06, -w * 0.18 + span / 2, 0.12 + h * 0.78 - 0.04, d / 2 + 0.48), VILLAGE_KIT.woodDark);
  return bakeVertexColoured(parts);
}

export function shopRoofGeometry(w = SHOP_SIZE.w, d = SHOP_SIZE.d) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(chamferBoxAt(w + 0.4, 0.28, d + 0.4, 0, 0.14, 0, 0.04), VILLAGE_KIT.shopRoof);
  add(boxAt(w + 0.5, 0.08, d + 0.5, 0, 0.3, 0), VILLAGE_KIT.woodDark);
  add(boxAt(w + 0.54, 0.06, 0.08, 0, 0.08, d / 2 + 0.24), VILLAGE_KIT.trim);
  add(boxAt(w + 0.54, 0.06, 0.08, 0, 0.08, -(d / 2 + 0.24)), VILLAGE_KIT.trim);
  add(chamferBoxAt(0.32, 0.85, 0.32, w * 0.3, 0.62, -d * 0.16, 0.03), VILLAGE_KIT.chimney);
  add(boxAt(0.38, 0.07, 0.38, w * 0.3, 1.06, -d * 0.16), VILLAGE_KIT.chimneyDark);
  return bakeVertexColoured(parts);
}

export function houseWallsGeometry(variant = 0, w = HOUSE_SIZE.w, d = HOUSE_SIZE.d) {
  const look = HOUSE_LOOKS[variant % HOUSE_LOOKS.length];
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  const h = HOUSE_SIZE.wallH;
  add(chamferBoxAt(w + 0.1, 0.12, d + 0.1, 0, 0.06, 0, 0.03), VILLAGE_KIT.foundation);
  add(chamferBoxAt(w, h, d, 0, 0.12 + h / 2, 0), look.wall);
  add(boxAt(w - 0.18, 0.05, 0.04, 0, 0.12 + h * 0.34, d / 2 + 0.015), look.siding);
  add(boxAt(w - 0.18, 0.05, 0.04, 0, 0.12 + h * 0.68, d / 2 + 0.015), look.siding);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    add(boxAt(0.1, h, 0.1, sx * (w / 2), 0.12 + h / 2, sz * (d / 2)), look.trim);
  });
  add(boxAt(w + 0.06, 0.08, 0.08, 0, 0.12 + h - 0.02, d / 2 + 0.01), look.trim);
  add(boxAt(w + 0.06, 0.08, 0.08, 0, 0.12 + h - 0.02, -(d / 2 + 0.01)), look.trim);
  addDoorFrame(add, look.doorX, 0.12 + 0.95, d / 2 + 0.04, 0.95, 1.9, look.trim);
  addWindows(add, w, d, h, look.windowShift, look.trim);
  add(boxAt(1.35, 0.08, 0.36, look.doorX, 0.04, d / 2 + 0.28), VILLAGE_KIT.foundation);
  add(boxAt(1.15, 0.08, 0.26, look.doorX, 0.11, d / 2 + 0.16), VILLAGE_KIT.foundation);
  return bakeVertexColoured(parts);
}

export function houseRoofGeometry(variant = 0, w = HOUSE_SIZE.w, d = HOUSE_SIZE.d) {
  const look = HOUSE_LOOKS[variant % HOUSE_LOOKS.length];
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(gableRoofGeometry(w, d, HOUSE_SIZE.roofH), look.roof);
  addRoofTrim(add, w, d, HOUSE_SIZE.roofH, look.trim, look.roof);
  if (look.chimney) {
    add(chamferBoxAt(0.28, 0.7, 0.28, w * 0.28, 0.35, -d * 0.18, 0.03), VILLAGE_KIT.chimney);
    add(boxAt(0.34, 0.07, 0.34, w * 0.28, 0.72, -d * 0.18), VILLAGE_KIT.chimneyDark);
  }
  return bakeVertexColoured(parts);
}

/** Unit hedge: stacked foliage boxes, scaled by the placement footprint. */
export function hedgeGeometry() {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(chamferBoxAt(1.0, 0.42, 0.96, 0, 0.22, 0, 0.08), VILLAGE_KIT.hedge);
  add(chamferBoxAt(0.78, 0.36, 0.7, 0.1, 0.52, -0.08, 0.07), VILLAGE_KIT.hedgeLit);
  add(chamferBoxAt(0.62, 0.32, 0.66, -0.12, 0.58, 0.1, 0.07), VILLAGE_KIT.hedgeDeep);
  add(chamferBoxAt(0.5, 0.28, 0.48, 0.06, 0.82, 0.04, 0.06), VILLAGE_KIT.hedge);
  add(chamferBoxAt(0.38, 0.22, 0.4, -0.08, 0.98, -0.05, 0.05), VILLAGE_KIT.hedgeLit);
  add(boxAt(0.28, 0.18, 0.26, 0.16, 0.4, 0.18), VILLAGE_KIT.hedgeLit);
  add(boxAt(0.24, 0.16, 0.22, -0.18, 0.36, -0.16), VILLAGE_KIT.hedgeDeep);
  return bakeVertexColoured(parts);
}

export function lotEdgingGeometry(w = LOT_SIZE.w, d = LOT_SIZE.d, t = 0.14, h = 0.16) {
  const parts = [];
  const add = (sx, sz, x, z, color) => { parts.push([boxAt(sx, h, sz, x, h / 2, z), color]); };
  add(w, t, 0, -d / 2 + t / 2, VILLAGE_KIT.wood);
  add(w, t, 0, d / 2 - t / 2, VILLAGE_KIT.wood);
  add(t, d - 2 * t, -w / 2 + t / 2, 0, VILLAGE_KIT.woodDark);
  add(t, d - 2 * t, w / 2 - t / 2, 0, VILLAGE_KIT.woodDark);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    parts.push([chamferBoxAt(0.18, 0.28, 0.18, sx * (w / 2 - 0.09), 0.14, sz * (d / 2 - 0.09), 0.025), VILLAGE_KIT.post]);
  });
  return bakeVertexColoured(parts);
}

export function lotSoilGeometry(s = LOT_SIZE.soil) {
  const parts = [];
  const add = (geo, color) => { parts.push([geo, color]); };
  add(boxAt(s, 0.05, s, 0, 0.025, 0), VILLAGE_KIT.soil);
  for (let i = 0; i < 5; i += 1) {
    const z = -s / 2 + 0.9 + i * 1.5;
    add(boxAt(s - 0.6, 0.04, 0.18, 0, 0.06, z), i % 2 ? VILLAGE_KIT.soilDark : VILLAGE_KIT.compostLit);
  }
  return bakeVertexColoured(parts);
}

/** Shared town-kit material for vertex-coloured Village station meshes. */
export function createVillageKitMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
  });
}
