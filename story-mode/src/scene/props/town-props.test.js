import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';

import {
  buildTownDressing,
  makeTownHouse,
  TOWN_HOUSE_STYLES,
  TOWN_PROP_BUILDERS,
  townHouseFromBlocker,
} from './town-props.js';
import { NEIGHBORHOOD_DRESSING } from '../zones/neighborhood.js';

const neighborhood = WORLD_MAP.zones.neighborhood;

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
