import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildCharacterModel, createPlayerCharacter, HAT_TILT, CHARACTER_TEMPLATE } from './player-character.js';
import { getPlayerProfilePalette } from '../data/player-profile.js';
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

  it('tilts the hat brim front-up so the eyes clear a 50 degree camera', () => {
    expect(THREE.MathUtils.radToDeg(HAT_TILT)).toBeCloseTo(12, 5);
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

  it('default shirt has at least 3:1 luminance contrast on the spring lawn', () => {
    const shirt = getPlayerProfilePalette({}).shirt;
    expect(shirt).toBe(CHARACTER_TEMPLATE.palette.shirt);
    expect(contrast(shirt, YARD_PALETTE.spring.grassMid)).toBeGreaterThanOrEqual(3);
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
