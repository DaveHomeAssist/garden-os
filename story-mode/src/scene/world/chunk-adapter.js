/**
 * Slice-1 adapter: turn an existing outer-zone instance (a zone factory's
 * output) into a world chunk without rewriting the zone. The zone's content
 * moves into one Group placed at the chunk offset; its own lights, fog,
 * background and camera are left behind and never drawn, so the host scene's
 * light rig, fog and tone mapping cover the chunk too (no line at the seam).
 *
 * Also hidden, still freed with the chunk:
 *   - the zone's ground plane: the Village ground runs under every chunk, so a
 *     second plane would z-fight and draw a colour edge at the seam;
 *   - exit markers for the zones across a seam (that edge is walked now);
 *   - the zone's gardener: the Village draws the one that walks the whole world.
 */
import * as THREE from 'three';

function planeArea(mesh) {
  const p = mesh.geometry?.parameters ?? {};
  return (p.width ?? 0) * (p.height ?? 0);
}

function shift(point, offset) {
  return point ? { ...point, x: (point.x ?? 0) + offset.x, z: (point.z ?? 0) + offset.z } : point;
}

export function adaptZoneAsChunk(instance, {
  zoneId, offset, seamPeers = [], tracker = null, castShadow = false,
} = {}) {
  if (!instance?.scene) throw new Error(`chunk ${zoneId}: zone factory returned no scene`);
  const root = new THREE.Group();
  root.name = `world-chunk-${zoneId}`;
  root.userData.worldChunk = zoneId;
  root.position.set(offset.x, 0, offset.z);
  [...instance.scene.children].filter((child) => !child.isLight).forEach((child) => root.add(child));

  let ground = null;
  root.traverse((o) => {
    if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && (!ground || planeArea(o) > planeArea(ground))) ground = o;
  });
  if (ground) {
    ground.visible = false;
    ground.userData.hiddenByChunk = 'ground';
  }

  const all = instance.interactables ?? [];
  const seamExit = (entry) => entry?.type === 'exit' && seamPeers.includes(entry.destination);
  const hiddenExits = all.filter(seamExit);
  root.traverse((o) => {
    if (!o.isMesh || o.geometry?.type !== 'CylinderGeometry') return;
    if (hiddenExits.some((e) => Math.abs(o.position.x - e.position.x) < 1e-3 && Math.abs(o.position.z - e.position.z) < 1e-3)) {
      o.visible = false;
      o.userData.hiddenByChunk = 'seam-exit';
    }
  });
  const gardener = root.getObjectByName('player-character');
  if (gardener) {
    gardener.visible = false;
    gardener.userData.hiddenByChunk = 'gardener';
  }
  root.traverse((o) => { if (o.isMesh) o.castShadow = Boolean(castShadow && o.visible); });
  root.updateMatrixWorld(true);

  const localInteractables = all.filter((entry) => !seamExit(entry));
  const interactables = localInteractables.map((entry) => ({ ...entry, position: shift(entry.position, offset) }));
  let disposed = false;
  return {
    zoneId,
    root,
    offset: { ...offset },
    instance,
    /** Zone-local definitions (minimap); world-space copies for the interaction system. */
    localInteractables,
    interactables,
    setSeason(season) { instance.setSeason?.(season); },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      instance.dispose?.();
      tracker?.disposeAll?.();
    },
  };
}
