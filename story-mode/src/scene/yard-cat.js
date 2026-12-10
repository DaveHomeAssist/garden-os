/**
 * ARIA, the calico cat of Mom's Garden (backlog: "Add ARIA ! (Calico Cat) to
 * Mom's Garden", Dec 2026).
 *
 * She lives in the yard full time, unlike Calvin who trots in and out. She
 * walks a fixed loop of favourite spots around the cedar bed and does one
 * thing at each: naps in the sun, grooms by the rain barrel, watches the
 * birdhouse, loafs on the porch. The loop, the hold times and every motion
 * come from elapsed time only (no Math.random), so the same moment always
 * looks the same. Her route stays outside the cedar bed footprint from
 * WORLD_MAP.json (x -2.28..2.28, z -1.42..1.42).
 *
 * Pure Three.js primitives: white coat with orange and black patches, the
 * calico look, built from spheres and capsules. No textures to load.
 */
import * as THREE from 'three';

/**
 * Favourite spots, visited in order. pose: walk-through spots have holdMs 0.
 *
 * The long holds (the two naps, grooming, the porch loaf) sit in the strip a
 * phone camera sees from the gardener's start, behind the bed at |x| <= ~1.3,
 * so she is on screen on a phone without the player hunting for her. The
 * birdhouse and wheelbarrow visits take her round the wider yard that tablets
 * and desktops show.
 */
export const ARIA_ROUTE = Object.freeze([
  Object.freeze({ id: 'sun_patch', x: 1.0, z: -2.9, rot: -1.3, pose: 'nap', holdMs: 26000, label: 'Napping in the sun behind the bed' }),
  Object.freeze({ id: 'birdhouse', x: 3.0, z: -3.9, rot: 0.2, pose: 'sit', holdMs: 14000, label: 'Watching the birdhouse' }),
  Object.freeze({ id: 'rain_barrel', x: 0.4, z: -5.3, rot: 0.6, pose: 'groom', holdMs: 12000, label: 'Grooming by the rain barrel' }),
  Object.freeze({ id: 'porch', x: -1.3, z: -5.2, rot: 0.0, pose: 'loaf', holdMs: 18000, label: 'Loafing on the porch step' }),
  Object.freeze({ id: 'wheelbarrow', x: -3.6, z: -2.9, rot: 1.0, pose: 'sit', holdMs: 12000, label: 'Supervising the wheelbarrow' }),
  Object.freeze({ id: 'behind_bed', x: -0.6, z: -2.2, rot: 0.0, pose: 'nap', holdMs: 20000, label: 'Curled up behind the bed' }),
]);

/** Phone-start view strip (see above): the holds that must stay in it. */
export const ARIA_PHONE_STRIP = Object.freeze({ maxAbsX: 1.35, minZ: -5.6, maxZ: -1.9 });

export const ARIA_WALK_SPEED = 0.5; // metres per second: an unhurried cat
const PET_MS = 2600;

function legLength(a, b) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** One lap of the route as timed segments: hold at a spot, then walk to the next. */
export function buildAriaTimeline(route = ARIA_ROUTE, speed = ARIA_WALK_SPEED) {
  const segments = [];
  let t = 0;
  route.forEach((spot, i) => {
    const next = route[(i + 1) % route.length];
    if (spot.holdMs > 0) {
      segments.push({ kind: 'hold', spot, start: t, end: t + spot.holdMs });
      t += spot.holdMs;
    }
    const walkMs = (legLength(spot, next) / speed) * 1000;
    segments.push({ kind: 'walk', from: spot, to: next, start: t, end: t + walkMs });
    t += walkMs;
  });
  return { segments, lapMs: t };
}

const TIMELINE = buildAriaTimeline();

/**
 * Where ARIA is and what she is doing at a time (ms since the yard loaded).
 * Deterministic: same time in, same pose out.
 */
export function ariaPoseAt(timeMs, timeline = TIMELINE) {
  const { segments, lapMs } = timeline;
  const local = ((timeMs % lapMs) + lapMs) % lapMs;
  const segment = segments.find((entry) => local >= entry.start && local < entry.end) ?? segments[0];
  if (segment.kind === 'hold') {
    const { spot } = segment;
    return { x: spot.x, z: spot.z, rot: spot.rot, pose: spot.pose, spotId: spot.id, label: spot.label, walking: false };
  }
  const span = Math.max(1, segment.end - segment.start);
  const k = (local - segment.start) / span;
  const x = segment.from.x + (segment.to.x - segment.from.x) * k;
  const z = segment.from.z + (segment.to.z - segment.from.z) * k;
  const rot = Math.atan2(segment.to.x - segment.from.x, segment.to.z - segment.from.z);
  return { x, z, rot, pose: 'walk', spotId: segment.to.id, label: `Heading to the ${segment.to.id.replace(/_/g, ' ')}`, walking: true };
}

/** Seconds for one sleep Z to rise from her head and fade out. */
export const SLEEP_Z_CYCLE_S = 2.4;

/** Where Z number i is in its rise, 0 (at her head) to 1 (gone). Staggered thirds. */
export function sleepZPhase(seconds, index) {
  const t = seconds / SLEEP_Z_CYCLE_S + index / 3;
  return ((t % 1) + 1) % 1;
}

/** Fade in quickly, then fade out as the Z drifts up. */
export function sleepZOpacity(phase) {
  if (phase < 0.15) return (phase / 0.15) * 0.95;
  return Math.max(0, (1 - phase) / 0.85) * 0.95;
}

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });
}

function blob(radius, material, [sx, sy, sz] = [1, 1, 1]) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 9), material);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  return mesh;
}

/** The calico model. Faces +z, feet on y = 0, about 0.45 m nose to tail base. */
function buildCatModel() {
  const white = mat(0xf6f1e7);
  const orange = mat(0xd9822b);
  const black = mat(0x2b2420);
  const pink = mat(0xe79aa0);
  const eye = mat(0x9bc24a, { emissive: 0x4a6a1a, emissiveIntensity: 0.35, roughness: 0.4 });

  const root = new THREE.Group();
  root.name = 'aria-calico';
  root.scale.setScalar(1.25); // readable on a tablet next to the gardener

  // Body pivot sits over the hips so sitting tilts the chest up.
  const body = new THREE.Group();
  body.name = 'aria-body';
  body.position.set(0, 0.13, -0.08);
  root.add(body);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.2, 6, 12), white);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0, 0.1);
  torso.castShadow = true;
  body.add(torso);
  // Calico patches: an orange saddle, a black flank, an orange rump spot.
  const saddle = blob(0.06, orange, [1.15, 0.55, 1.4]);
  saddle.position.set(0.02, 0.05, 0.12);
  body.add(saddle);
  const flank = blob(0.05, black, [0.6, 0.9, 1.3]);
  flank.position.set(-0.055, 0.015, 0.05);
  body.add(flank);
  const rump = blob(0.04, orange, [0.7, 0.8, 0.9]);
  rump.position.set(0.05, 0.02, -0.04);
  body.add(rump);

  const head = new THREE.Group();
  head.name = 'aria-head';
  head.position.set(0, 0.07, 0.27);
  body.add(head);
  head.add(blob(0.068, white, [1.05, 0.95, 0.95]));
  const mask = blob(0.05, orange, [1.0, 0.7, 0.8]);
  mask.position.set(-0.03, 0.03, 0.0);
  head.add(mask);
  const cap = blob(0.04, black, [1.0, 0.6, 0.9]);
  cap.position.set(0.035, 0.04, -0.01);
  head.add(cap);
  const ears = [];
  [[-1, orange], [1, black]].forEach(([side, material]) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 4), material);
    ear.position.set(side * 0.04, 0.07, -0.005);
    ear.rotation.z = -side * 0.25;
    ear.castShadow = true;
    head.add(ear);
    ears.push(ear);
  });
  [-1, 1].forEach((side) => {
    const e = blob(0.011, eye);
    e.position.set(side * 0.027, 0.015, 0.058);
    head.add(e);
  });
  const nose = blob(0.009, pink);
  nose.position.set(0, -0.005, 0.068);
  head.add(nose);

  // Legs: front pair under the chest, back pair under the hips.
  const legs = [];
  [[-0.04, 0.2], [0.04, 0.2], [-0.045, -0.01], [0.045, -0.01]].forEach(([x, z], i) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.13, z - 0.08);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.13, 6), i === 3 ? black : white);
    shin.position.y = -0.065;
    shin.castShadow = true;
    leg.add(shin);
    const paw = blob(0.018, white, [1, 0.6, 1.3]);
    paw.position.set(0, -0.125, 0.006);
    leg.add(paw);
    root.add(leg);
    legs.push(leg);
  });

  // Tail: three segments that sway; the tip is black.
  const tail = new THREE.Group();
  tail.name = 'aria-tail';
  tail.position.set(0, 0.05, -0.08);
  body.add(tail);
  const tailParts = [];
  let parent = tail;
  [[orange, 0.016], [white, 0.014], [black, 0.012]].forEach(([material, radius]) => {
    const seg = new THREE.Group();
    const piece = new THREE.Mesh(new THREE.CapsuleGeometry(radius, 0.07, 4, 8), material);
    piece.position.y = 0.045;
    piece.castShadow = true;
    seg.add(piece);
    seg.rotation.x = -0.5;
    parent.add(seg);
    if (parent !== tail) seg.position.y = 0.09;
    tailParts.push(seg);
    parent = seg;
  });

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.2, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.005;
  shadow.scale.set(0.8, 1.35, 1);
  root.add(shadow);

  // Sleep "Z"s for naps: three letter Zs that rise from her head, grow and
  // fade, one after another. Each Z is three thin bars (top, diagonal,
  // bottom), so it reads as a letter, not a dot, with no texture to load.
  const zzz = new THREE.Group();
  zzz.name = 'aria-zzz';
  zzz.position.set(0, 0.24, 0.2); // just above her head in the nap pose
  zzz.visible = false;
  const zGlyphs = [0, 1, 2].map((i) => {
    const glyph = new THREE.Group();
    glyph.name = `aria-z-${i}`;
    const material = new THREE.MeshBasicMaterial({ color: 0x2f4f8a, transparent: true, opacity: 0, depthWrite: false });
    const size = 0.1;
    const thick = 0.022;
    const bar = (w, x, y, rotZ = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, thick, thick), material);
      mesh.position.set(x, y, 0);
      mesh.rotation.z = rotZ;
      mesh.renderOrder = 2;
      glyph.add(mesh);
    };
    bar(size, 0, size / 2);
    bar(size, 0, -size / 2);
    bar(Math.hypot(size, size) * 0.98, 0, 0, Math.PI / 4);
    zzz.add(glyph);
    return { glyph, material };
  });
  root.add(zzz);

  // A small heart that pops up when she is petted.
  const heart = blob(0.03, mat(0xe0607e, { emissive: 0x7a1f33, emissiveIntensity: 0.4 }), [1.2, 1, 0.5]);
  heart.position.set(0, 0.45, 0.2);
  heart.visible = false;
  root.add(heart);

  return { root, body, head, ears, legs, tail, tailParts, shadow, zzz, zGlyphs, heart, torso };
}

/**
 * @param {{ track?: (obj: THREE.Object3D) => void }} [tracker] resource tracker for disposal
 * @param {{ startMs?: number }} [options] where on the loop she starts (deterministic)
 */
export function createYardCat(tracker = null, { startMs = 0 } = {}) {
  const parts = buildCatModel();
  const { root } = parts;
  tracker?.track?.(root);
  let clockMs = startMs;
  let petMs = 0;
  let petFacing = null;
  let suppressed = false;
  let viewFrom = null;
  let current = ariaPoseAt(clockMs);

  // Face the Zs to the camera (world +z, the yard's default view, when the
  // scene does not pass one) whatever way her body points.
  function faceZsToCamera() {
    const yaw = viewFrom
      ? Math.atan2(viewFrom.x - root.position.x, viewFrom.z - root.position.z)
      : 0;
    parts.zzz.rotation.y = yaw - root.rotation.y;
  }

  function animateSleepZs(seconds) {
    faceZsToCamera();
    parts.zGlyphs.forEach(({ glyph, material }, i) => {
      const phase = sleepZPhase(seconds, i);
      glyph.position.set(0.05 * phase + Math.sin(phase * Math.PI * 2) * 0.025, phase * 0.32, 0);
      glyph.scale.setScalar(0.55 + phase * 0.75);
      material.opacity = sleepZOpacity(phase);
    });
  }

  function applyPose(pose, seconds) {
    const { body, head, ears, legs, tailParts, zzz, heart, torso } = parts;
    root.position.set(pose.x, 0, pose.z);
    root.rotation.y = petFacing ?? pose.rot;

    body.rotation.set(0, 0, 0);
    body.position.y = 0.13;
    head.rotation.set(0, 0, 0);
    torso.scale.set(1, 1, 1);
    legs.forEach((leg) => { leg.rotation.set(0, 0, 0); leg.visible = true; leg.scale.set(1, 1, 1); });
    zzz.visible = false;

    const sway = Math.sin(seconds * 1.6);
    tailParts.forEach((seg, i) => { seg.rotation.set(-0.5 + i * 0.1, 0, sway * 0.25 * (i + 1)); });
    // Ear twitch: a short flick every few seconds, from the clock.
    const flick = (seconds % 4.3) < 0.18 ? 0.35 : 0;
    ears[0].rotation.x = -flick;
    ears[1].rotation.x = (seconds % 5.7) < 0.15 ? -0.3 : 0;

    const mode = petMs > 0 && pose.pose !== 'walk' ? 'sit' : pose.pose;
    if (mode === 'walk') {
      const step = Math.sin(seconds * 9);
      legs[0].rotation.x = step * 0.45;
      legs[3].rotation.x = step * 0.45;
      legs[1].rotation.x = -step * 0.45;
      legs[2].rotation.x = -step * 0.45;
      body.position.y = 0.13 + Math.abs(step) * 0.006;
      tailParts.forEach((seg, i) => { seg.rotation.x = -1.0 + i * 0.25; });
    } else if (mode === 'sit') {
      body.rotation.x = -0.55;
      body.position.y = 0.1;
      legs[2].visible = false;
      legs[3].visible = false;
      legs[0].rotation.x = -0.15;
      legs[1].rotation.x = -0.15;
      head.rotation.x = 0.45 + Math.sin(seconds * 0.7) * 0.05;
      head.rotation.y = Math.sin(seconds * 0.45) * 0.35;
      tailParts.forEach((seg, i) => { seg.rotation.set(-1.45, 0, 0.5 + i * 0.35 + sway * 0.08); });
    } else if (mode === 'groom') {
      body.rotation.x = -0.55;
      body.position.y = 0.1;
      legs[2].visible = false;
      legs[3].visible = false;
      const lick = Math.sin(seconds * 6);
      legs[0].rotation.x = -1.1 - lick * 0.15;
      head.rotation.x = 0.9 + lick * 0.08;
      head.rotation.y = -0.25;
    } else if (mode === 'loaf') {
      body.position.y = 0.075;
      legs.forEach((leg) => { leg.visible = false; });
      head.rotation.x = Math.sin(seconds * 0.5) * 0.04;
      tailParts.forEach((seg, i) => { seg.rotation.set(-1.5, 0, 0.6 + i * 0.4); });
    } else if (mode === 'nap') {
      body.position.y = 0.065;
      legs.forEach((leg) => { leg.visible = false; });
      head.rotation.set(-0.25, 0.9, 0.2);
      const breath = 1 + Math.sin(seconds * 1.4) * 0.035;
      torso.scale.set(breath, 1, breath);
      tailParts.forEach((seg, i) => { seg.rotation.set(-1.55, 0, 0.9 + i * 0.45); });
      zzz.visible = true;
      animateSleepZs(seconds);
    }

    heart.visible = petMs > 0;
    if (heart.visible) heart.position.y = 0.45 + (1 - petMs / PET_MS) * 0.12;
  }

  function update(dt = 0, { cutsceneActive = false, camera = null } = {}) {
    const ms = Math.max(0, dt) * 1000;
    const camPos = camera?.position;
    viewFrom = camPos && Number.isFinite(camPos.x) && Number.isFinite(camPos.z) ? { x: camPos.x, z: camPos.z } : null;
    // She keeps to her loop between scenes; a cutscene or a pet holds her in
    // place, so scripted shots never have a cat wandering through them.
    if (!cutsceneActive && petMs <= 0) clockMs += ms;
    if (petMs > 0) {
      petMs = Math.max(0, petMs - ms);
      if (petMs === 0) petFacing = null;
    }
    current = ariaPoseAt(clockMs);
    applyPose(current, clockMs / 1000);
    root.visible = !suppressed;
  }

  applyPose(current, clockMs / 1000);

  return {
    group: root,
    update,
    setVisible(visible) {
      suppressed = !visible;
      root.visible = Boolean(visible);
    },
    /** Pet her: she sits up, turns to you, and a heart pops. Pauses her loop. */
    pet(playerPosition = null) {
      if (!root.visible) return false;
      petMs = PET_MS;
      if (playerPosition && Number.isFinite(playerPosition.x) && Number.isFinite(playerPosition.z)) {
        const dx = playerPosition.x - root.position.x;
        const dz = playerPosition.z - root.position.z;
        if (Math.hypot(dx, dz) > 0.05) petFacing = Math.atan2(dx, dz);
      }
      applyPose(current, clockMs / 1000);
      return true;
    },
    getState() {
      return {
        visible: root.visible,
        petting: petMs > 0,
        pose: petMs > 0 && current.pose !== 'walk' ? 'sit' : current.pose,
        spotId: current.spotId,
        activity: current.label,
        sleeping: parts.zzz.visible,
        position: { x: root.position.x, y: 0, z: root.position.z },
      };
    },
  };
}
