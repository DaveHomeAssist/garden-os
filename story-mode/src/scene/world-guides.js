/**
 * World guides (Nov 30 town update): the tap-to-walk target ring and the
 * "next thing to do" pointer.
 *
 * - ring: a flat pulsing ring on the ground where a click / tap sent the
 *   gardener; hidden when the walk ends or manual input takes over.
 * - beacon: a bobbing arrow over the objective target (an NPC with a request,
 *   or the exit toward the zone they are in);
 * - compass: a flat chevron on the ground just ahead of the gardener, pointing
 *   at the beacon, so an off-screen target still has a direction.
 *
 * The meshes re-parent themselves to whichever scene is on screen (the yard's
 * root or a zone scene). A few unlit primitives, no shadows, no textures.
 */
import * as THREE from 'three';

const RING_COLOR = 0xe8c84a;
const BEACON_COLOR = 0xf2c230;

function makeRing() {
  const group = new THREE.Group();
  group.name = 'walk-target-ring';
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.2, 0.3, 28),
    new THREE.MeshBasicMaterial({ color: RING_COLOR, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.06, 14),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
  );
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.002;
  group.add(dot);
  group.renderOrder = 5;
  group.visible = false;
  return { group, ring };
}

function makeBeacon() {
  const group = new THREE.Group();
  group.name = 'objective-beacon';
  const material = new THREE.MeshBasicMaterial({ color: BEACON_COLOR, fog: false });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), material);
  cone.rotation.x = Math.PI; // point down
  group.add(cone);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), material);
  stem.position.y = 0.26;
  group.add(stem);
  group.visible = false;
  return group;
}

function makeCompass() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.34);
  shape.lineTo(0.2, 0.04);
  shape.lineTo(0.08, 0.04);
  shape.lineTo(0.08, -0.16);
  shape.lineTo(-0.08, -0.16);
  shape.lineTo(-0.08, 0.04);
  shape.lineTo(-0.2, 0.04);
  shape.lineTo(0, 0.34);
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: BEACON_COLOR, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  const group = new THREE.Group();
  group.name = 'objective-compass';
  group.add(mesh);
  group.visible = false;
  return group;
}

export function createWorldGuides() {
  const ring = makeRing();
  const beacon = makeBeacon();
  const compass = makeCompass();
  const objects = [ring.group, beacon, compass];
  let host = null;
  let time = 0;
  let walkTarget = null;
  let objectiveTarget = null;

  function attach(nextHost) {
    if (nextHost === host) return;
    objects.forEach((object) => object.parent?.remove(object));
    host = nextHost ?? null;
    if (host) objects.forEach((object) => host.add(object));
  }

  /** { x, z } or null. */
  function setWalkTarget(target) {
    walkTarget = target ? { x: target.x, z: target.z } : null;
    if (walkTarget) time = 0;
  }

  /** { x, z, height? } or null. */
  function setObjectiveTarget(target) {
    objectiveTarget = target ? { x: target.x, z: target.z, height: target.height ?? 2.1 } : null;
  }

  function update(dt = 1 / 60, playerPosition = null) {
    time += Math.min(0.1, Math.max(0, dt));
    ring.group.visible = Boolean(host && walkTarget);
    if (ring.group.visible) {
      ring.group.position.set(walkTarget.x, 0.03, walkTarget.z);
      const pulse = 1 + Math.sin(time * 6) * 0.12;
      ring.group.scale.set(pulse, 1, pulse);
    }
    beacon.visible = Boolean(host && objectiveTarget);
    if (beacon.visible) {
      beacon.position.set(objectiveTarget.x, objectiveTarget.height + Math.sin(time * 3) * 0.1, objectiveTarget.z);
      beacon.rotation.y = time * 1.5;
    }
    let showCompass = false;
    if (host && objectiveTarget && playerPosition) {
      const dx = objectiveTarget.x - playerPosition.x;
      const dz = objectiveTarget.z - playerPosition.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 1.8) {
        showCompass = true;
        const ux = dx / distance;
        const uz = dz / distance;
        compass.position.set(playerPosition.x + ux * 0.85, 0.035, playerPosition.z + uz * 0.85);
        // Shape points along local +y, which lies along world -z after the
        // -90° tilt; turn it to face (ux, uz).
        compass.rotation.y = Math.atan2(-ux, -uz);
      }
    }
    compass.visible = showCompass;
  }

  return {
    attach,
    setWalkTarget,
    setObjectiveTarget,
    update,
    getDebugState: () => ({
      attached: Boolean(host),
      walkTarget: walkTarget ? { ...walkTarget } : null,
      objectiveTarget: objectiveTarget ? { ...objectiveTarget } : null,
      ringVisible: ring.group.visible,
      beaconVisible: beacon.visible,
      compassVisible: compass.visible,
    }),
    dispose() {
      attach(null);
      objects.forEach((object) => object.traverse((child) => {
        child.geometry?.dispose?.();
        child.material?.dispose?.();
      }));
    },
  };
}

/** Ground point under a screen position for any camera (y = 0 plane). */
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hit = new THREE.Vector3();
export function raycastGroundPlane(camera, element, clientX, clientY) {
  const rect = element?.getBoundingClientRect?.();
  if (!camera || !rect || !rect.width || !rect.height) return null;
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const point = raycaster.ray.intersectPlane(groundPlane, hit);
  return point ? { x: point.x, z: point.z } : null;
}
