import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildCharacterModel, createPlayerCharacter, HAT_TILT, CHARACTER_TEMPLATE } from './player-character.js';
import { getPlayerProfilePalette, PLAYER_PROFILE_OPTIONS } from '../data/player-profile.js';
import { YARD_PALETTE } from './yard-art/yard-palette.js';

const triangles = (root) => {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    n += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return n;
};

// WCAG 2 relative luminance of an sRGB hex colour.
const luminance = (hex) => {
  const c = new THREE.Color(hex); // linear working space
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('gardener model (one mesh per joint)', () => {
  it('bakes 46 parts into 8 joint meshes with the same 9,724 triangles and one material', () => {
    const model = buildCharacterModel();
    const meshes = [];
    model.rig.traverse((o) => { if (o.isMesh) meshes.push(o); });
    expect(meshes).toHaveLength(8);
    expect(new Set(meshes.map((m) => m.material)).size).toBe(1);
    expect(triangles(model.rig)).toBe(9724);
    expect(meshes.every((m) => m.castShadow)).toBe(true);
    // Every joint still owns exactly one baked mesh, so the rig animates as before.
    const joints = [model.torsoPivot, model.headPivot, ...model.armPivots, ...model.legPivots, ...model.kneePivots];
    joints.forEach((joint) => {
      expect(joint.children.filter((c) => c.isMesh)).toHaveLength(1);
    });
    expect(model.torso.parent).toBe(model.torsoPivot);
  });

  it('keeps the eye glints unlit and per-part roughness in the surface attribute', () => {
    const model = buildCharacterModel();
    const head = model.headPivot.children.find((c) => c.isMesh);
    const surface = head.geometry.attributes.surface;
    let glowVerts = 0;
    for (let i = 0; i < surface.count; i += 1) if (surface.getY(i) === 1) glowVerts += 1;
    // Two glint spheres, SphereGeometry(r, 8, 6): (8 + 1) * (6 + 1) vertices each.
    expect(glowVerts).toBe(2 * 9 * 7);
    expect(model.partNames.filter((n) => n === 'gardener-eye-glint')).toHaveLength(2);
  });

  it('stores vertex colours in linear space and retints them from a palette', () => {
    const model = buildCharacterModel();
    const torso = model.torso;
    const color = torso.geometry.attributes.color;
    const shirt = new THREE.Color(CHARACTER_TEMPLATE.palette.shirt);
    let found = false;
    for (let i = 0; i < color.count && !found; i += 1) {
      found = Math.abs(color.getX(i) - shirt.r) < 1e-6 && Math.abs(color.getY(i) - shirt.g) < 1e-6;
    }
    expect(found).toBe(true);
    model.applyPalette({ shirt: 0x3366aa });
    const blue = new THREE.Color(0x3366aa);
    let retinted = false;
    for (let i = 0; i < color.count && !retinted; i += 1) {
      retinted = Math.abs(color.getX(i) - blue.r) < 1e-6 && Math.abs(color.getZ(i) - blue.b) < 1e-6;
    }
    expect(retinted).toBe(true);
  });

  it('tilts the hat brim front-up so the eyes and brows clear a 50 degree camera', () => {
    expect(THREE.MathUtils.radToDeg(HAT_TILT)).toBeCloseTo(20, 5);
    const flat = buildCharacterModel({ hatTilt: 0 });
    const tilted = buildCharacterModel();
    const frontTop = (model) => {
      const head = model.headPivot.children.find((c) => c.isMesh);
      head.geometry.computeBoundingBox();
      // Highest point of the hat within 1 cm of the front brim edge.
      const pos = head.geometry.attributes.position;
      let y = -Infinity;
      for (let i = 0; i < pos.count; i += 1) if (pos.getZ(i) > 0.135) y = Math.max(y, pos.getY(i));
      return y;
    };
    expect(frontTop(tilted)).toBeGreaterThan(frontTop(flat) + 0.025);
  });

  it('keeps at least 80% of brow samples clear of the brim at 50 degrees', () => {
    const model = buildCharacterModel();
    model.rig.updateMatrixWorld(true);
    const head = model.headPivot;
    const toCam = new THREE.Vector3(0, Math.sin(THREE.MathUtils.degToRad(50)), Math.cos(THREE.MathUtils.degToRad(50)));
    const meshes = [];
    model.rig.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const ray = new THREE.Raycaster();
    const centers = [[-0.035, 0.037, 0.083], [0.035, 0.037, 0.083]];
    let vis = 0;
    let tot = 0;
    for (const c of centers) {
      for (let i = 0; i < 80; i += 1) {
        const y = 1 - (i / 79) * 2;
        const rad = Math.sqrt(1 - y * y);
        const th = i * 2.39996;
        const n = new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad);
        if (n.dot(toCam) <= 0.05) continue;
        const p = new THREE.Vector3(...c).addScaledVector(n, 0.006 * 1.02);
        head.localToWorld(p);
        ray.set(p, toCam);
        ray.near = 0.0005;
        ray.far = 5;
        tot += 1;
        if (!ray.intersectObjects(meshes, false).some((h) => h.distance > 0.002)) vis += 1;
      }
    }
    expect(tot).toBeGreaterThan(20);
    expect(vis / tot).toBeGreaterThanOrEqual(0.8);
  });

  it('default shirt has at least 3:1 luminance contrast on the spring lawn', () => {
    const shirt = getPlayerProfilePalette({}).shirt;
    expect(shirt).toBe(CHARACTER_TEMPLATE.palette.shirt);
    expect(contrast(shirt, YARD_PALETTE.spring.grassMid)).toBeGreaterThanOrEqual(3);
  });

  it('Sun Shirt and Work Denim shirts also clear 3:1 on spring grass, and stay readable in the other seasons', () => {
    // Same WCAG luminance method as the default-shirt check and the
    // gardener-look contrast sweep (grassMid per season).
    const sun = getPlayerProfilePalette({ outfit: 'sunShirt' }).shirt;
    const denim = getPlayerProfilePalette({ outfit: 'workDenim' }).shirt;
    expect(sun).toBe(0x623608);
    expect(denim).toBe(0x1e3a5c);
    expect(PLAYER_PROFILE_OPTIONS.outfit.find((o) => o.id === 'sunShirt').shirtColor).toBe('#623608');
    expect(PLAYER_PROFILE_OPTIONS.outfit.find((o) => o.id === 'workDenim').shirtColor).toBe('#1e3a5c');
    for (const shirt of [sun, denim]) {
      expect(contrast(shirt, YARD_PALETTE.spring.grassMid)).toBeGreaterThanOrEqual(3);
      // Spring is the gate (3:1, like the default brick shirt). The other
      // seasons must not drop back to the old ~1.2–1.5 wash-out.
      for (const season of ['summer', 'fall', 'winter']) {
        expect(contrast(shirt, YARD_PALETTE[season].grassMid)).toBeGreaterThanOrEqual(2.5);
      }
    }
  });

  it('player character draws 8 gardener meshes plus the blob shadow', () => {
    const pc = createPlayerCharacter();
    let visible = 0;
    pc.group.traverse((o) => {
      let shown = true;
      for (let p = o; p; p = p.parent) if (!p.visible) shown = false;
      if (o.isMesh && shown) visible += 1;
    });
    expect(visible).toBe(9);
  });
});
