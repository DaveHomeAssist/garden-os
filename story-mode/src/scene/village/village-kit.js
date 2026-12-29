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
  latch: 0xd4a832,
});

/** Authored compost-bin size, matching compost_bin's placement footprint. */
export const COMPOST_BIN_SIZE = Object.freeze({ w: 1.6, d: 1.2, h: 1.02 });

function boxAt(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/**
 * Lid hinged on the back edge, tipped open so the compost reads from the
 * street camera. Stays inside the authored footprint in XZ.
 */
function openLid(w, d, hingeY, hingeZ, angle) {
  const lidD = d - 0.06;
  const g = new THREE.BoxGeometry(w - 0.04, 0.05, lidD);
  g.translate(0, 0.025, lidD / 2);
  g.rotateX(angle);
  g.translate(0, hingeY, hingeZ);
  return g;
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

  add(boxAt(w - 0.04, 0.06, d - 0.04, 0, 0.03, 0), VILLAGE_KIT.woodDark);
  // Inner liner so the sidewalk does not show through the slat gaps.
  add(boxAt(w - 0.16, wallH - 0.08, d - 0.16, 0, 0.08 + (wallH - 0.08) / 2, 0), VILLAGE_KIT.compost);

  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    add(boxAt(post, wallH, post, sx * px, wallH / 2, sz * pz), VILLAGE_KIT.post);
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
  }

  add(boxAt(w - 0.28, 0.22, d - 0.28, 0, wallH - 0.08, 0), VILLAGE_KIT.compostLit);

  const hingeY = wallH;
  const hingeZ = -pz;
  add(openLid(w, d, hingeY, hingeZ, -0.28), VILLAGE_KIT.lid);
  add(boxAt(w - 0.1, 0.035, 0.06, 0, wallH + 0.08, d / 2 - 0.12), VILLAGE_KIT.trim);
  add(boxAt(0.08, 0.05, 0.04, 0, wallH - 0.04, d / 2 - 0.01), VILLAGE_KIT.latch);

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
