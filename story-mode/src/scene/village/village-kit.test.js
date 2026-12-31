import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  COMPOST_BIN_SIZE,
  HOUSE_LOOKS,
  HOUSE_SIZE,
  SEED_BOX_SIZE,
  SHED_SIZE,
  SHOP_SIZE,
  STAND_SIZE,
  compostBinGeometry,
  hedgeGeometry,
  houseRoofGeometry,
  houseWallsGeometry,
  lotEdgingGeometry,
  lotSoilGeometry,
  marketStandGeometry,
  seedBoxGeometry,
  shedRoofGeometry,
  shedWallsGeometry,
  shopRoofGeometry,
  shopWallsGeometry,
} from './village-kit.js';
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

function expectInsideFootprint(geo, w, d, maxH) {
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  expect(box.max.x - box.min.x).toBeLessThanOrEqual(w + 0.55);
  expect(box.max.z - box.min.z).toBeLessThanOrEqual(d + 0.55);
  expect(box.min.y).toBeGreaterThanOrEqual(-0.02);
  expect(box.max.y).toBeLessThan(maxH);
}

describe('village town-kit graybox replacements', () => {
  it('keeps station and house footprints on the placement entries', () => {
    const layout = getVillageLayout();
    const byId = Object.fromEntries(layout.entries.map((entry) => [entry.id, entry]));
    expect(byId.seed_box.footprint).toEqual({ w: SEED_BOX_SIZE.w, d: SEED_BOX_SIZE.d });
    expect(byId.tool_shed.footprint).toEqual({ w: SHED_SIZE.w, d: SHED_SIZE.d });
    expect(byId.shop_stand.footprint).toEqual({ w: STAND_SIZE.w, d: STAND_SIZE.d });
    expect(byId.shop_building.footprint).toEqual({ w: SHOP_SIZE.w, d: SHOP_SIZE.d });
    layout.entries.filter((entry) => entry.asset === 'house_graybox').forEach((entry) => {
      expect(entry.footprint).toEqual({ w: HOUSE_SIZE.w, d: HOUSE_SIZE.d });
    });
    expect(layout.entries.filter((entry) => entry.asset === 'house_graybox')).toHaveLength(7);
  });

  it('builds finished meshes for the remaining graybox assets', () => {
    const geos = [
      seedBoxGeometry(),
      shedWallsGeometry(),
      shedRoofGeometry(),
      marketStandGeometry(),
      shopWallsGeometry(),
      shopRoofGeometry(),
      houseWallsGeometry(0),
      houseRoofGeometry(0),
      hedgeGeometry(),
      lotEdgingGeometry(),
      lotSoilGeometry(),
    ];
    geos.forEach((geo) => {
      expect(geo.attributes.color).toBeTruthy();
      expect(geo.attributes.position.count).toBeGreaterThan(12);
      geo.dispose();
    });
  });

  it('varies house door and roof colour without changing the 8 x 7 footprint', () => {
    expect(HOUSE_LOOKS).toHaveLength(3);
    expect(new Set(HOUSE_LOOKS.map((look) => look.roof)).size).toBe(3);
    expect(new Set(HOUSE_LOOKS.map((look) => look.doorX)).size).toBe(3);
    expect(new Set(HOUSE_LOOKS.map((look) => look.wall)).size).toBe(3);
    expect(HOUSE_LOOKS.some((look) => look.chimney)).toBe(true);
    expect(HOUSE_LOOKS.some((look) => !look.chimney)).toBe(true);
    HOUSE_LOOKS.forEach((_, variant) => {
      const walls = houseWallsGeometry(variant);
      expectInsideFootprint(walls, HOUSE_SIZE.w, HOUSE_SIZE.d, 3.4);
      walls.dispose();
      const roof = houseRoofGeometry(variant);
      roof.computeBoundingBox();
      expect(roof.boundingBox.max.x - roof.boundingBox.min.x).toBeGreaterThan(HOUSE_SIZE.w);
      expect(roof.boundingBox.max.z - roof.boundingBox.min.z).toBeGreaterThan(HOUSE_SIZE.d);
      roof.dispose();
    });
  });

  it('adds frames, plank lines and a lumpier hedge without leaving authored footprints', () => {
    const detailed = [
      seedBoxGeometry(),
      compostBinGeometry(),
      marketStandGeometry(),
      shedWallsGeometry(),
      shopWallsGeometry(),
      houseWallsGeometry(0),
      hedgeGeometry(),
    ];
    detailed.forEach((geo) => {
      expect(geo.attributes.position.count).toBeGreaterThan(48);
      geo.dispose();
    });
    const hedge = hedgeGeometry();
    hedge.computeBoundingBox();
    expect(hedge.boundingBox.max.y).toBeGreaterThan(1.0);
    hedge.dispose();
  });
});
