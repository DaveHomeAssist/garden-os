/**
 * The Neighborhood street, kept as placement data after the zone itself is
 * gone. Coordinates here are the old street's local metres. The Village copy
 * adds TOWN_STREET_ORIGIN.
 */
export const TOWN_STREET_ORIGIN = Object.freeze({ x: -14, z: 4 });

export function townStreetToVillage(position) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return position;
  return {
    ...position,
    x: position.x + TOWN_STREET_ORIGIN.x,
    z: position.z + TOWN_STREET_ORIGIN.z,
  };
}

/** Stand west of Maya's door. Her house centre is local (4.5, -7.0), village (-9.5, -3.0). */
export const MAYA_YARD_STAND_LOCAL = Object.freeze({ x: 2.5, z: -7.0 });

/** Blockers, forage spots and standing slots from the retired street. */
export const TOWN_STREET = Object.freeze({
  blockers: [
    // Village yards west of Bramble Lane (Gus, Lila) and south of Hollyhock (Maya).
    // Local metres; villageTownZoneDef adds TOWN_STREET_ORIGIN.
    { id: 'house_west', minX: -13.2, maxX: -10.8, minZ: -3.4, maxZ: -1.6 },
    { id: 'house_east', minX: 3.5, maxX: 5.5, minZ: -7.8, maxZ: -6.2 },
    { id: 'cottage_south', minX: -8.7, maxX: -6.3, minZ: -2.2, maxZ: -0.8 },
  ],
  foraging: {
    spots: [
      { id: 'neighborhood_mailbox_mint', type: 'herb_patch', position: { x: -12.0, z: -4.5 }, xpGained: 50 },
      { id: 'neighborhood_corner_bed', type: 'wildflower_field', position: { x: 4.5, z: -5.0 }, xpGained: 50 },
      { id: 'neighborhood_curb_stones', type: 'rock_pile', position: { x: -5.0, z: -0.5 }, xpGained: 50 },
    ],
  },
});

export const TOWN_STREET_DRESSING = Object.freeze({
  houses: [
    { blocker: 'house_west', style: 'gus', door: 'east' },
    { blocker: 'house_east', style: 'maya', door: 'west' },
    { blocker: 'cottage_south', style: 'lila', door: 'east' },
  ],
  props: [
    { kind: 'corner_bed', spot: 'neighborhood_corner_bed', fallback: { x: 4.5, z: -5.0 } },
    { kind: 'mailbox_row', spot: 'neighborhood_mailbox_mint', fallback: { x: -12.0, z: -4.5 } },
    { kind: 'curb_stones', spot: 'neighborhood_curb_stones', fallback: { x: -5.0, z: -0.5 } },
  ],
});
