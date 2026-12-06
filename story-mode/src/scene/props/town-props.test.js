import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';

import {
  bakeTownProp,
  buildTownDressing,
  createTownKit,
  VILLAGE_TOWN_ORIGIN,
  villageTownZoneDef,
  makeTownHouse,
  TOWN_HOUSE_STYLES,
  TOWN_PROP_BUILDERS,
  townHouseFromBlocker,
} from './town-props.js';
import { NEIGHBORHOOD_DRESSING } from '../zones/neighborhood.js';

const neighborhood = WORLD_MAP.zones.neighborhood;

describe('village copy of the neighborhood street', () => {
  it('shifts the same blockers and forage spots into the southwest corner', () => {
    const shifted = villageTownZoneDef(neighborhood);
    const gus = neighborhood.blockers.find((blocker) => blocker.id === 'house_west');
    const moved = shifted.blockers.find((blocker) => blocker.id === 'house_west');
    expect(moved.minX).toBeCloseTo(gus.minX + VILLAGE_TOWN_ORIGIN.x);
    expect(moved.maxZ).toBeCloseTo(gus.maxZ + VILLAGE_TOWN_ORIGIN.z);
    const spot = neighborhood.foraging.spots.find((entry) => entry.id === 'neighborhood_mailbox_mint');
    const movedSpot = shifted.foraging.spots.find((entry) => entry.id === 'neighborhood_mailbox_mint');
    expect(movedSpot.position).toEqual({ x: spot.position.x + VILLAGE_TOWN_ORIGIN.x, z: spot.position.z + VILLAGE_TOWN_ORIGIN.z });
    expect(moved.maxX).toBeLessThan(20);
    expect(moved.minX).toBeGreaterThan(-30);
  });

  it('folds the street into one opaque mesh and one glass mesh', () => {
    const [root] = buildTownDressing(NEIGHBORHOOD_DRESSING, villageTownZoneDef(neighborhood), { labels: false, merge: true });
    const meshes = [];
    root.traverse((child) => { if (child.isMesh) meshes.push(child); });
    expect(meshes.map((mesh) => mesh.name).sort()).toEqual(['town-dressing:glass', 'town-dressing:opaque']);
    const house = meshes[0].parent.children.length;
    expect(house).toBe(2);
  });
});

describe('town props kit (zone agnostic)', () => {
  it('sizes a house to whatever blocker it is placed on', () => {
    const blocker = { id: 'any_house', minX: 10, maxX: 13, minZ: -2, maxZ: 0 };
    const def = townHouseFromBlocker(blocker, 'maya', { door: 'west' });
    expect(def).toMatchObject({ id: 'any_house', owner: 'Maya', center: { x: 11.5, z: -1 }, size: { w: 3, d: 2 }, door: 'west' });
    const mesh = makeTownHouse(def);
    expect(mesh.name).toBe('town-house:any_house');
    expect(mesh.position.x).toBe(11.5);
    expect(mesh.position.z).toBe(-1);
  });

  it('skips unknown styles and missing blockers instead of guessing', () => {
    expect(townHouseFromBlocker({ id: 'x', minX: 0, maxX: 1, minZ: 0, maxZ: 1 }, 'nobody')).toBeNull();
    expect(townHouseFromBlocker(undefined, 'gus')).toBeNull();
    expect(buildTownDressing({ houses: [{ blocker: 'missing', style: 'gus' }] }, neighborhood)).toEqual([]);
  });

  it('places props on any zone forage spot by id, with a fallback', () => {
    const zone = { foraging: { spots: [{ id: 'village_bed', position: { x: -6, z: 9 } }] } };
    const [bed, stones] = buildTownDressing({
      props: [
        { kind: 'corner_bed', spot: 'village_bed' },
        { kind: 'curb_stones', spot: 'not_there', fallback: { x: 1, z: 2 } },
      ],
    }, zone);
    expect(bed.userData.townProp).toBe('corner_bed');
    expect([bed.position.x, bed.position.z]).toEqual([-6, 9]);
    expect([stones.position.x, stones.position.z]).toEqual([1, 2]);
  });

  it('builds the same meshes every time (no randomness)', () => {
    const a = buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood);
    const b = buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood);
    const shape = (list) => list.map((obj) => [obj.name, obj.children.length, obj.position.x, obj.position.z]);
    expect(shape(a)).toEqual(shape(b));
  });
});

describe('Neighborhood placement table', () => {
  it('puts every house on its WORLD_MAP blocker and every prop on its forage spot', () => {
    const meshes = buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood);
    expect(meshes).toHaveLength(NEIGHBORHOOD_DRESSING.houses.length + NEIGHBORHOOD_DRESSING.props.length);
    NEIGHBORHOOD_DRESSING.houses.forEach(({ blocker, style }) => {
      expect(neighborhood.blockers.some((entry) => entry.id === blocker), blocker).toBe(true);
      expect(TOWN_HOUSE_STYLES[style], style).toBeTruthy();
    });
    NEIGHBORHOOD_DRESSING.props.forEach(({ kind, spot }) => {
      expect(TOWN_PROP_BUILDERS[kind], kind).toBeTypeOf('function');
      expect(neighborhood.foraging.spots.some((entry) => entry.id === spot), spot).toBe(true);
    });
    expect(meshes.filter((obj) => obj.userData.townProp === 'house').map((obj) => obj.userData.owner)).toEqual(['Gus', 'Maya', 'Lila']);
  });
});

function stats(objects) {
  let meshes = 0;
  const materials = new Set();
  objects.forEach((object) => object.traverse((child) => {
    if (!child.isMesh) return;
    meshes += 1;
    materials.add(child.material);
  }));
  return { meshes, materials: materials.size };
}

describe('baked town dressing (draw-call budget for the props kit)', () => {
  it('collapses the Neighborhood kit from over a hundred meshes to a handful', () => {
    const raw = stats(buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood, { bake: false }));
    const baked = stats(buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood));
    expect(raw.meshes).toBeGreaterThan(100);
    // 3 houses + bed + mailboxes + stones: one opaque mesh each, plus one lit-glass mesh for
    // each of the 3 houses (name plaques are separate textured meshes, absent in node).
    expect(baked.meshes).toBeLessThanOrEqual(9);
    expect(baked.materials).toBeLessThanOrEqual(2);
  });

  it('keeps every prop where it was, with the same footprint', () => {
    const boxOf = (object) => new THREE.Box3().setFromObject(object, true);
    const raw = buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood, { bake: false });
    const baked = buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood);
    expect(baked.map((o) => o.name)).toEqual(raw.map((o) => o.name));
    baked.forEach((object, index) => {
      expect(object.position.toArray()).toEqual(raw[index].position.toArray());
      expect(object.userData).toEqual(raw[index].userData);
      const a = boxOf(object);
      const b = boxOf(raw[index]);
      ['min', 'max'].forEach((corner) => {
        expect(a[corner].distanceTo(b[corner]), `${object.name} ${corner}`).toBeLessThan(1e-4);
      });
    });
  });

  it('shares one material per kind and paints with vertex colours', () => {
    const kit = createTownKit();
    const props = buildTownDressing(NEIGHBORHOOD_DRESSING, neighborhood, { kit });
    props.forEach((prop) => prop.traverse((child) => {
      if (!child.isMesh) return;
      expect([kit.opaque, kit.glass]).toContain(child.material);
      expect(child.geometry.attributes.color?.itemSize).toBe(3);
    }));
    expect(kit.opaque.vertexColors).toBe(true);
  });

  it('bakes a prop that has already been placed without moving it', () => {
    const [house] = buildTownDressing({ houses: [{ blocker: 'house_west', style: 'gus' }] }, neighborhood, { bake: false });
    house.rotation.y = 0.7;
    const before = new THREE.Box3().setFromObject(house, true);
    bakeTownProp(house, createTownKit());
    expect(new THREE.Box3().setFromObject(house, true).min.distanceTo(before.min)).toBeLessThan(1e-4);
  });
});
