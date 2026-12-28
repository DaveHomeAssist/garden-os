/**
 * Where zone props that can also be inspected are drawn, in zone-local metres.
 * The scenes and data/scenery-inspectables.js both read these, so the
 * right-click target cannot drift from the model.
 */

/** specs/WORLD_MAP.json market_square:market_notice_board. */
export const MARKET_NOTICE_BOARD = Object.freeze({ x: 0, z: -4 });

/**
 * specs/WORLD_MAP.json greenhouse:seed_vendor_booth is authored at (-4, -5),
 * which is on the drawn glass back wall and behind the water barrel. The booth
 * stands just inside the wall and clear of the barrel instead.
 */
export const GREENHOUSE_SEED_VENDOR = Object.freeze({ x: -2.5, z: -4.3 });
