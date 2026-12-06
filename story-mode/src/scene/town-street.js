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

/** Blockers, forage spots and standing slots from the retired street. */
export const TOWN_STREET = Object.freeze({
  blockers: [
    { id: 'house_west', minX: -5.9, maxX: -3.5, minZ: 3.9, maxZ: 5.7 },
    { id: 'house_east', minX: 3.6, maxX: 5.6, minZ: 1.4, maxZ: 3.0 },
    { id: 'cottage_south', minX: -2.6, maxX: -0.2, minZ: -4.2, maxZ: -2.8 },
  ],
  foraging: {
    spots: [
      { id: 'neighborhood_mailbox_mint', type: 'herb_patch', position: { x: -4.8, z: 0.2 }, xpGained: 50 },
      { id: 'neighborhood_corner_bed', type: 'wildflower_field', position: { x: 2.8, z: 4.8 }, xpGained: 50 },
      { id: 'neighborhood_curb_stones', type: 'rock_pile', position: { x: 5.3, z: -2.4 }, xpGained: 50 },
    ],
  },
});

export const TOWN_STREET_DRESSING = Object.freeze({
  houses: [
    { blocker: 'house_west', style: 'gus', door: 'east' },
    { blocker: 'house_east', style: 'maya', door: 'west' },
    { blocker: 'cottage_south', style: 'lila', door: 'front' },
  ],
  props: [
    { kind: 'corner_bed', spot: 'neighborhood_corner_bed', fallback: { x: 2.8, z: 4.8 } },
    { kind: 'mailbox_row', spot: 'neighborhood_mailbox_mint', fallback: { x: -4.8, z: 0.2 } },
    { kind: 'curb_stones', spot: 'neighborhood_curb_stones', fallback: { x: 5.3, z: -2.4 } },
  ],
});
