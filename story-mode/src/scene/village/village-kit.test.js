import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { COMPOST_BIN_SIZE, compostBinGeometry } from './village-kit.js';
import { getVillageLayout } from './village-layout.js';

describe('village compost bin kit', () => {
  it('builds a slatted bin inside the placement footprint, not a unit box', () => {
    const geo = compostBinGeometry();
    expect(geo.attributes.color).toBeTruthy();
    expect(geo.attributes.position.count).toBeGreaterThan(36);
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(COMPOST_BIN_SIZE.w + 0.02);
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(COMPOST_BIN_SIZE.d + 0.02);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(box.max.y).toBeGreaterThan(0.9);
    expect(box.max.y).toBeLessThan(1.28);
    geo.dispose();
  });

  it('keeps the compost bin placement footprint, trigger and collision', () => {
    const bin = getVillageLayout().entries.find((entry) => entry.id === 'compost_bin');
    expect(bin).toMatchObject({
      asset: 'compost_bin_graybox',
      collides: true,
      footprint: { w: 1.6, d: 1.2 },
      trigger: { type: 'open_compost', radius: 1.4 },
    });
    expect(COMPOST_BIN_SIZE.w).toBe(bin.footprint.w);
    expect(COMPOST_BIN_SIZE.d).toBe(bin.footprint.d);
  });

  it('is deterministic', () => {
    const a = compostBinGeometry();
    const b = compostBinGeometry();
    expect(Array.from(a.attributes.position.array)).toEqual(Array.from(b.attributes.position.array));
    expect(Array.from(a.attributes.color.array)).toEqual(Array.from(b.attributes.color.array));
    a.dispose();
    b.dispose();
  });

  it('uses the town-kit material settings', async () => {
    const { createVillageKitMaterial } = await import('./village-kit.js');
    const mat = createVillageKitMaterial();
    expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(mat.vertexColors).toBe(true);
    expect(mat.roughness).toBe(0.95);
    mat.dispose();
  });
});
