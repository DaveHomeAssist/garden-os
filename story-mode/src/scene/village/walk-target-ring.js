/**
 * Village click / tap-to-walk target ring (12-04 list #10).
 *
 * A gold ground ring with a soft halo and a white centre dot, matching the
 * yard's walk-target ring (world-guides.js). It sits on the destination while
 * the village tap-to-move walker has a path, pulses gently, and fades out when
 * the walk arrives, stalls, is cancelled (keys / stick / panel) or is
 * retargeted (a retarget restarts the ring at the new spot).
 *
 * One group holding one merged mesh, built once per village scene and reused for every
 * click: nothing is allocated per tap. Hidden until the first tap, so the
 * spawn frame budget does not change.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const WALK_RING_NAME = 'village-walk-target-ring';
const RING_COLOR = 0xe8c84a;
const FADE_IN_SECONDS = 0.12;
const FADE_OUT_SECONDS = 0.28;
const BASE_OPACITY = 0.95;

export function createWalkTargetRing({ reducedMotion = false } = {}) {
  const group = new THREE.Group();
  group.name = WALK_RING_NAME;
  group.visible = false;
  group.renderOrder = 6;

  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: BASE_OPACITY, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  // One geometry, one mesh: the gold ring, a wider pale-gold halo band and the
  // white centre dot, told apart by vertex colours.
  const gold = new THREE.Color(RING_COLOR);
  const pale = gold.clone().lerp(new THREE.Color(0xffffff), 0.45);
  const white = new THREE.Color(0xffffff);
  const paint = (geometry, color) => {
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) color.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  };
  const haloGeometry = new THREE.RingGeometry(0.4, 0.56, 36);
  haloGeometry.rotateX(-Math.PI / 2);
  const ringGeometry = new THREE.RingGeometry(0.26, 0.4, 36);
  ringGeometry.rotateX(-Math.PI / 2);
  const dotGeometry = new THREE.CircleGeometry(0.08, 16);
  dotGeometry.rotateX(-Math.PI / 2);
  dotGeometry.translate(0, 0.003, 0);
  const geometry = mergeGeometries([
    paint(haloGeometry.toNonIndexed(), pale),
    paint(ringGeometry.toNonIndexed(), gold),
    paint(dotGeometry.toNonIndexed(), white),
  ], false);
  haloGeometry.dispose();
  ringGeometry.dispose();
  dotGeometry.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = WALK_RING_NAME;
  mesh.renderOrder = 6;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);

  let target = null; // { x, z } while a walk is on
  let fade = 0; // 0 hidden .. 1 shown
  let time = 0;
  let serial = 0;

  /** Show the ring at { x, z } (a new tap or a retarget), or null to fade it out. */
  function setTarget(next) {
    if (next && Number.isFinite(next.x) && Number.isFinite(next.z)) {
      const moved = !target || Math.hypot(target.x - next.x, target.z - next.z) > 0.01;
      target = { x: next.x, z: next.z };
      if (moved) {
        serial += 1;
        time = 0;
        group.position.set(next.x, 0.12, next.z);
      }
    } else {
      target = null;
    }
  }

  function update(dt = 1 / 60) {
    const step = Math.min(0.1, Math.max(0, dt));
    time += step;
    if (target) fade = Math.min(1, fade + step / FADE_IN_SECONDS);
    else fade = Math.max(0, fade - step / FADE_OUT_SECONDS);
    group.visible = fade > 0.001;
    if (!group.visible) return;
    const pulse = reducedMotion ? 1 : 1 + Math.sin(time * 6) * 0.1;
    // Pop in from a little larger, settle to the pulse.
    const pop = target && !reducedMotion ? 1 + (1 - fade) * 0.35 : 1;
    group.scale.set(pulse * pop, 1, pulse * pop);
    material.opacity = BASE_OPACITY * fade;
  }

  return {
    group,
    setTarget,
    update,
    getDebugState: () => ({
      visible: group.visible,
      active: Boolean(target),
      target: target ? { ...target } : null,
      position: { x: group.position.x, z: group.position.z },
      fade: Number(fade.toFixed(3)),
      serial,
    }),
    dispose() {
      group.parent?.remove(group);
      geometry.dispose();
      material.dispose();
    },
  };
}
