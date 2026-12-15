/**
 * One-material vertex-colour baking for cheap stylised props and figures.
 *
 * Same technique as the gardener rig (player-character.js): every part under
 * one animated joint is merged into a single BufferGeometry whose colour lives
 * in a per-vertex 'color' attribute, and every baked mesh shares one
 * MeshStandardMaterial with vertexColors on. A figure then costs one draw per
 * joint instead of one per part, and all figures share one shader program.
 */
import * as THREE from 'three';

let sharedMaterial = null;

/** The shared vertex-coloured material (one program for every baked figure and bed). */
export function getVertexColourMaterial() {
  if (!sharedMaterial) {
    sharedMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    sharedMaterial.name = 'baked-vertex-colour';
  }
  return sharedMaterial;
}

const scratch = new THREE.Color();

/**
 * Merge [geometry, hex] pairs into one non-indexed geometry with position,
 * normal and colour (linear, like every three.js colour attribute). Source
 * geometries are disposed.
 * @param {Array<[THREE.BufferGeometry, number]>} parts
 */
export function bakeVertexColoured(parts) {
  const list = parts.filter((p) => p && p[0]);
  const flat = list.map(([g]) => (g.index ? g.toNonIndexed() : g));
  const count = flat.reduce((sum, g) => sum + g.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  let offset = 0;
  flat.forEach((g, i) => {
    const n = g.attributes.position.count;
    position.set(g.attributes.position.array, offset * 3);
    if (!g.attributes.normal) g.computeVertexNormals();
    normal.set(g.attributes.normal.array, offset * 3);
    scratch.setHex(list[i][1]);
    for (let v = 0; v < n; v += 1) {
      color[(offset + v) * 3] = scratch.r;
      color[(offset + v) * 3 + 1] = scratch.g;
      color[(offset + v) * 3 + 2] = scratch.b;
    }
    offset += n;
  });
  flat.forEach((g, i) => {
    if (g !== list[i][0]) g.dispose();
    list[i][0].dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(color, 3));
  merged.computeBoundingSphere();
  return merged;
}

/** A box with its bottom face dropped (10 triangles): for parts that sit on the ground. */
export function openBottomBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z; 6 indices per face.
  const index = Array.from(g.index.array);
  index.splice(18, 6);
  g.setIndex(index);
  g.clearGroups();
  return g;
}
