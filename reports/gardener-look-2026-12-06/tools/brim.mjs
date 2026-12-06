// Fraction of eye-surface sample points (facing the camera) with a clear line of
// sight past the hat, gardener facing +z, camera in front at elevation `pitch`
// (orthographic rays: direction from head toward camera). Also brows.
import * as THREE from 'three';
const NEW = await import('../player-character.js');
const OLD = await import('./player-character.old.js');
function analyse(model, pitchDeg) {
  model.rig.updateMatrixWorld(true);
  const head = model.headPivot;
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const toCam = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
  // collect hat meshes / triangles: for NEW, hat is inside head mesh -> use separate build of hat-only by index? Use raycast against everything except the eye/brow itself; record what blocks.
  const meshes = []; model.rig.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const ray = new THREE.Raycaster();
  const res = {};
  for (const [label, centers, r] of [
    ['eyes', [[-0.034, 0.006, 0.086], [0.034, 0.006, 0.086]], 0.0115],
    ['brows', [[-0.035, 0.037, 0.083], [0.035, 0.037, 0.083]], 0.006],
  ]) {
    let vis = 0, tot = 0;
    for (const c of centers) {
      for (let i = 0; i < 200; i += 1) {
        // fibonacci sphere sample, keep only front-facing points toward camera
        const y = 1 - (i / 199) * 2, rad = Math.sqrt(1 - y * y), th = i * 2.39996;
        const n = new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad);
        if (n.dot(toCam) <= 0.05) continue;
        const p = new THREE.Vector3(...c).addScaledVector(n, r * 1.02);
        head.localToWorld(p);
        ray.set(p, toCam); ray.near = 0.0005; ray.far = 5;
        const hits = ray.intersectObjects(meshes, false).filter((h) => h.distance > 0.002);
        tot += 1; if (!hits.length) vis += 1;
      }
    }
    res[label] = +(vis / tot * 100).toFixed(1);
  }
  return res;
}
// critical elevation: lowest pitch where eye centre ray hits the hat
function critical(model) {
  for (let d = 20; d <= 80; d += 0.25) {
    const r = analyse(model, d); if (r.eyes < 50) return d;
  }
  return null;
}
const out = {};
for (const [k, mk] of [['old', () => OLD.buildCharacterModel()], ['new', () => NEW.buildCharacterModel()]]) {
  out[k] = { p45: analyse(mk(), 45), p50: analyse(mk(), 50), p55: analyse(mk(), 55), p60: analyse(mk(), 60), eyesHalfHiddenAt: critical(mk()) };
}
// brim front edge geometry
const m = NEW.buildCharacterModel(); const hm = m.headPivot.children.find((c) => c.isMesh);
console.log(JSON.stringify(out, null, 1));
