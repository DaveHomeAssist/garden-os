/**
 * Scenery the right-click (or long-press) menu can inspect, per zone.
 *
 * These are look-only: no walk-up prompt, no left-click target, no minimap dot.
 * The sheet opens from where you stand, so scenery never steals a tap-to-walk
 * or hides a neighbour's prompt. Every entry sits on something that is drawn.
 *
 * `specIds` names the specs/WORLD_MAP.json interactables an entry stands for.
 * Points are zone-local metres; `y` is the height to hit-test at.
 */
import { getVillageLayout } from '../scene/village/village-layout.js';
import { GREENHOUSE_SEED_VENDOR, MARKET_NOTICE_BOARD } from '../scene/zones/zone-props-layout.js';
import { YARD_BUSHES, YARD_TREES } from '../scene/yard-art/yard-layout.js';

const DEFAULT_HEIGHTS = Object.freeze([0.3]);

function pointsAt(spots, heights = DEFAULT_HEIGHTS) {
  return spots.flatMap(([x, z]) => heights.map((y) => ({ x, y, z })));
}

/** Points across a wall or footprint, so a big shape is not one tiny target. */
function wallPoints(minX, maxX, z, heights, step = 0.8) {
  const spots = [];
  for (let x = minX; x <= maxX + 1e-6; x += step) spots.push([x, z]);
  return pointsAt(spots, heights);
}

function item(id, name, category, icon, points, description, facts, extra = {}) {
  return Object.freeze({ id, name, category, icon, points: Object.freeze(points), description, facts, ...extra });
}

const fencePoints = () => {
  const spots = [];
  for (let t = -9; t <= 9; t += 0.75) {
    spots.push([-9.3, t], [9.3, t], [t, 9.3]);
    if (Math.abs(t) > 2) spots.push([t, -9.3]); // the gate gap stays the Village exit
  }
  return pointsAt(spots, [0.5]);
};

const treePoints = (variant, top) => pointsAt(
  YARD_TREES.filter((tree) => tree.variant === variant).map((tree) => [tree.x, tree.z]),
  [0.5, top * 0.5, top],
);

const YARD = [
  item('yard_oak', 'Old Oak', 'Yard Tree', '🌳', treePoints('oak', 2.6), {
    spring: 'New leaves are opening over the bench, pale enough to see the sky through.',
    summer: 'A full green crown. The bench under it is the coolest seat in the yard.',
    fall: 'Rust and gold overhead, and most of the leaf litter in the yard.',
    winter: 'Bare branches. The bed gets every bit of the low sun today.',
  }, [['Stands', 'East of the cedar bed'], ['Shelters', 'Garden bench']]),
  item('yard_poplar', 'Poplar', 'Yard Tree', '🌲', treePoints('poplar', 2.4), {
    spring: 'Sticky buds and a faint sweet smell when the wind comes round.',
    summer: 'The leaves flutter in the lightest breeze. You hear it before you feel it.',
    fall: 'First in the yard to turn yellow and first to drop.',
    winter: 'A tall bare whip of a tree, creaking a little.',
  }, [['Stands', 'Southwest corner of the bed'], ['Good for', 'Reading the wind']]),
  item('yard_bushes', 'Garden Shrub', 'Yard Planting', '🌿', pointsAt(YARD_BUSHES.map((bush) => [bush.x, bush.z]), [0.3]), {
    spring: 'Fresh growth at every tip. Something small rustles inside.',
    summer: 'Thick and green, and a good hiding place for a certain calico.',
    fall: 'Thinning out, with a few stubborn leaves holding on.',
    winter: 'Twiggy and quiet under the cold.',
  }, [['In the yard', `${YARD_BUSHES.length} shrubs`], ['Care', 'Looks after itself']]),
  item('yard_fence', 'Cedar Fence', 'Yard Boundary', '🪵', fencePoints(),
    'Posts and two rails of weathered cedar, running all the way round the yard. The gap on the north side is the way out to the Village.',
    [['Material', 'Cedar'], ['Way out', 'North gate']]),
  item('yard_cottage', 'Your Cottage', 'Home', '🏡', wallPoints(-4.1, -0.9, -6.15, [0.9, 1.8, 2.7]), {
    spring: 'The windows are open for the first time since fall.',
    summer: 'The kitchen stays cool behind the back wall, even in the afternoon.',
    fall: 'A light on in the kitchen by supper time.',
    winter: 'Smoke from the chimney, and the warmest room is the one with the hearth.',
  }, [['Way in', 'Back porch steps'], ['Inside', 'Kitchen, hearth, journal desk']]),
];

const COTTAGE = [
  item('cottage_table', 'Farmhouse Table', 'Cottage Kitchen', '🪵', pointsAt([[-0.6, -0.5], [0, -0.5], [0.6, -0.5]], [0.7]),
    'A broad kitchen table with years of knife marks and one ring from a hot pan. Seed packets get sorted here before they go out to the bed.',
    [['Used for', 'Supper and seed sorting'], ['Room', 'Kitchen']]),
  item('cottage_window', 'Window Herbs', 'Cottage Kitchen', '🪟', pointsAt([[-0.75, -3.77], [0, -3.77], [0.75, -3.77]], [1.4, 2.1]), {
    spring: 'Three clay pots on the sill, leaning toward the new light.',
    summer: 'Three clay pots on the sill, and more basil than anyone needs.',
    fall: 'Three clay pots on the sill, brought in ahead of the first frost.',
    winter: 'Three clay pots on the sill, the only green thing in view.',
  }, [['Pots', '3'], ['Looks out on', 'The backyard']]),
];

const MEADOW = [
  item('meadow_flower_patches', 'Wildflower Patch', 'Meadow Planting', '🌸',
    pointsAt([[-3, -4], [5, 2], [-6, 5], [2, -7], [7, -5], [2.7, 2.4]], [0.05]), {
      spring: 'The first color of the year, and the bees already know about it.',
      summer: 'Thick with blooms. Stand still and the whole patch hums.',
      fall: 'Mostly seed heads now, rattling when you brush past.',
      winter: 'Cut back to the ground. The seed is down there waiting.',
    }, [['Visitors', 'Bees and butterflies'], ['Planted by', 'Nobody']], { specIds: ['wildflower_field'] }),
  item('meadow_herbs_look', 'Wild Herb Patch', 'Meadow Planting', '🌿', pointsAt([[-2.2, 1.1]], [0.15]),
    'Low wild herbs growing in a loose ring. Take a little and leave the roots, and the patch comes back.',
    [['Good for', 'Foraging'], ['Grows', 'Close to the ground']], { specIds: ['herb_patch'] }),
  item('meadow_rocks_look', 'Sun-warmed Rocks', 'Meadow Stone', '🪨', pointsAt([[7, 8], [-8, -3], [2, 5], [1.8, -1.2]], [0.2]), {
    spring: 'Still cold underneath, warm on top by noon.',
    summer: 'Hot to the touch. Lizards bask here until your shadow reaches them.',
    fall: 'They hold the day\'s heat a while after the sun goes.',
    winter: 'Cold right through, with frost in the cracks.',
  }, [['Regulars', 'Lizards, in summer'], ['Stone', 'Rounded fieldstone']], { specIds: ['rock_pile'] }),
  item('meadow_butterflies', 'Butterfly Ring', 'Meadow Wildlife', '🦋', pointsAt([[0, -3], [1.5, -3], [-1.5, -3], [0, -1.5], [0, -4.5]], [0.6]),
    'Butterflies keep to this one circle of the meadow, as if they had agreed on it.',
    [['Seen', 'Low over the grass'], ['Favorite', 'Wildflowers']]),
];

const RIVERSIDE = [
  item('riverside_water', 'Quiet Water', 'River', '🏞️', pointsAt([[-6, -3], [-3, -3], [0, -3], [3, -3], [6, -3], [-4.5, -1.5], [0, -1.2], [4.5, -4.5]], [0.05]), {
    spring: 'High and quick with snowmelt, brown at the edges.',
    summer: 'Slow and clear. You can count the stones on the bottom.',
    fall: 'Leaves go by in ones and twos.',
    winter: 'Dark water with a rim of ice along the bank.',
  }, [['Current', 'Calm along this bank'], ['Bank', 'Sand and river stone']], { specIds: ['fishing_pond'] }),
  item('riverside_reeds', 'Bank Reeds', 'Riverside Planting', '🌾', pointsAt([[-4, 2], [0, 1.5], [3, 2.5]], [0.25]), {
    spring: 'New shoots coming up through last year\'s. Waterfowl nest in here, so step wide.',
    summer: 'Tall and whispering, higher than your hat.',
    fall: 'Gone to straw, still standing.',
    winter: 'Bent flat in places by the ice.',
  }, [['Home to', 'Waterfowl, in spring'], ['Holds', 'The bank together']], { specIds: ['reed_bed'] }),
  item('riverside_driftwood_look', 'Driftwood', 'Riverside Find', '🪵', pointsAt([[-2, 1], [5, 0.5], [2.9, -0.7]], [0.1]),
    'Smooth grey limbs left by high water. Some of it is worth carrying home.',
    [['Good for', 'Wood and scrap'], ['Left by', 'High water']], { specIds: ['driftwood_pile'] }),
  item('riverside_bushes', 'Riverside Berry Bush', 'Riverside Planting', '🫐', pointsAt([[6, 5], [-6, 4], [3, 7], [-1.4, 2.6]], [0.45]),
    'A round, low bush dotted with dark red berries. The birds get up earlier than you do.',
    [['Shared with', 'Birds'], ['Grows', 'Near the bank']]),
];

const FOREST_EDGE = [
  item('forest_log', 'Mushroom Log', 'Forest Floor', '🍄', pointsAt([[2.2, 0], [3, 0], [3.8, 0], [0.4, -2.1]], [0.3]),
    'A fallen log with red caps along the top. Gus tends these in the cold months and has opinions about anyone who kicks them.',
    [['Tended by', 'Old Gus'], ['Likes', 'Damp shade']], { specIds: ['mushroom_logs'] }),
  item('forest_berries_look', 'Wild Berry Bush', 'Forest Planting', '🫐', pointsAt([[1.9, 1.7]], [0.3]), {
    spring: 'All leaf and flower so far.',
    summer: 'Ripening from the outside in.',
    fall: 'The last and sweetest of the year.',
    winter: 'Bare canes and a few dried berries.',
  }, [['Best in', 'Summer and fall'], ['Shared with', 'Everything in the woods']], { specIds: ['berry_bushes'] }),
  item('forest_ferns', 'Fern Clearing', 'Forest Floor', '🌿', pointsAt([[-2, 2], [5, -1], [-4, -2], [1, 3], [-6, 0]], [0.15]),
    'Ferns fill the shade where the grass gives up. A good place to learn what grows without much sun.',
    [['Light', 'Deep shade'], ['Soil', 'Leaf mold']], { specIds: ['shade_garden'] }),
  item('forest_trees', 'Edge of the Woods', 'Forest', '🌲',
    pointsAt([[-6, -6], [-3, -4], [0, -7], [3, -5], [6, -6], [-5, 4], [2, 6], [7, 3]], [0.7, 1.9]), {
      spring: 'Soft new green, and birds you can hear but not find.',
      summer: 'The shade starts here, all at once.',
      fall: 'Needles and leaves coming down together.',
      winter: 'Trunks only. You can see a long way in.',
    }, [['Beyond', 'More trees'], ['Ground', 'Moss and leaf litter']]),
  item('forest_mossy_rock', 'Mossy Rock', 'Forest Stone', '🪨', pointsAt([[0, -2], [-3, 5]], [0.15]),
    'Moss on every side. So much for finding north.',
    [['Feels', 'Damp'], ['Age', 'Older than the path']]),
];

const GREENHOUSE = [
  item('greenhouse_tables', 'Warm Growing Beds', 'Greenhouse', '🪴', pointsAt([[-3.5, 0], [-2.5, 0], [-1.5, 0], [1.5, 0], [2.5, 0], [3.5, 0]], [0.8]),
    'Long tables of potted greens that never see frost. Outside can do whatever it likes.',
    [['Season', 'Always warm'], ['Light', 'Sun and grow lights']], { specIds: ['heated_beds'] }),
  item('greenhouse_lights', 'Grow Lights', 'Greenhouse', '💡', pointsAt([[-3.2, 0], [-2.5, 0], [-1.8, 0], [1.8, 0], [2.5, 0], [3.2, 0]], [3.5]),
    'Two violet panels over the tables. They hum, and they are most of why the greenhouse stays the same all year.',
    [['Color', 'Violet'], ['Runs', 'All year']], { specIds: ['climate_control'] }),
  item('greenhouse_barrel', 'Greenhouse Water Barrel', 'Greenhouse', '🛢️', pointsAt([[-4, -3.5]], [0.3, 0.8]),
    'A blue barrel kept full indoors, so the water is never a shock to warm roots.',
    [['Water', 'Room temperature'], ['Kept', 'By the back wall']]),
  item('greenhouse_seed_vendor', 'Seed Vendor Booth', 'Greenhouse', '🫙',
    pointsAt([-0.6, 0, 0.6].map((dx) => [GREENHOUSE_SEED_VENDOR.x + dx, GREENHOUSE_SEED_VENDOR.z]), [0.6, 1.5]),
    'Jars of rare and exotic seed under a purple awning, each with a handwritten label. Nobody is minding the counter, so for now it is a place to look.',
    [['Specialty', 'Rare and exotic seeds'], ['Counter', 'Unattended']], { specIds: ['seed_vendor_booth'] }),
];

const FESTIVAL_GROUNDS = [
  item('festival_stage', 'Main Stage', 'Festival Grounds', '🎪', wallPoints(-2.4, 2.4, -6, [0.5, 1.6]),
    'A plank stage with a red backdrop. The whole neighborhood fits in front of it.',
    [['Backdrop', 'Red'], ['Seating', 'Hay bales']], { specIds: ['main_stage'] }),
  item('festival_stall_look', 'Festival Market Stall', 'Festival Grounds', '⛺', pointsAt([[4.5, -3], [5, -3], [5.5, -3]], [0.6, 1.5]),
    'The steward\'s stall, with a yellow awning and a counter that has held a lot of pie.',
    [['Run by', 'Festival Steward'], ['Awning', 'Yellow']], { specIds: ['market_stalls'] }),
  item('festival_booths', 'Activity Booth', 'Festival Grounds', '🎯', pointsAt([[-4, -4.6], [4, -4.6]], [0.6, 1.5]),
    'A booth for the season\'s contests. Step up to the counter when a festival is on.',
    [['Booths', '2'], ['Open', 'During festivals']], { specIds: ['activity_booths'] }),
  item('festival_hay', 'Hay Bale Seats', 'Festival Grounds', '🌾', pointsAt([[-2, 2], [2, 2], [0, 3.5]], [0.4]),
    'Three bales set out facing the stage. Scratchy, and nobody minds.',
    [['Bales', '3'], ['View', 'Main Stage']]),
];

const MARKET_SQUARE = [
  item('market_seed_stall', 'Seed Stall', 'Market Square', '🌱', pointsAt([[-4.7, -3], [-4, -3], [-3.3, -3]], [0.6, 1.6]),
    'Under the red canopy: packets, jars and a lot of advice.',
    [['Canopy', 'Red'], ['Trades', 'At the counter']], { specIds: ['seed_exchange'] }),
  item('market_tool_stall', 'Tool Stall', 'Market Square', '🧰', pointsAt([[3.3, -3], [4, -3], [4.7, -3]], [0.6, 1.6]),
    'Under the blue canopy, where every handle has been replaced at least once.',
    [['Canopy', 'Blue'], ['Trades', 'At the counter']], { specIds: ['tool_vendor_stall'] }),
  item('market_recipe_stall', 'Recipe Stall', 'Market Square', '📖', pointsAt([[-4.7, 3], [-4, 3], [-3.3, 3]], [0.6, 1.6]),
    'Under the green canopy. It smells like somebody\'s kitchen.',
    [['Canopy', 'Green'], ['Trades', 'At the counter']]),
  item('market_general_store', 'General Store', 'Market Square', '🧺', pointsAt([[3.3, 3], [4, 3], [4.7, 3]], [0.6, 1.6]),
    'Under the yellow canopy: a bit of everything, stacked.',
    [['Canopy', 'Yellow'], ['Trades', 'At the counter']]),
  item('market_fountain', 'Market Fountain', 'Market Square', '⛲', pointsAt([[-0.9, 0], [0, 0], [0.9, 0]], [0.5, 1.2]), {
    spring: 'Running again after the winter, a little too fast.',
    summer: 'The coolest spot in the square.',
    fall: 'A few leaves turning in the basin.',
    winter: 'Turned down to a trickle so the pipe will not freeze.',
  }, [['Stone', 'Grey'], ['Meet here', 'Everyone does']]),
  item('market_notice_board_look', 'Market Notice Board', 'Market Square', '📌',
    pointsAt([-0.4, 0, 0.4].map((dx) => [MARKET_NOTICE_BOARD.x + dx, MARKET_NOTICE_BOARD.z]), [0.4, 1.05]),
    'Delivery requests from the neighbors, pinned three deep. The ones you can take on are posted on the board back on the Village street.',
    [['Posted', 'Neighbor delivery requests'], ['Take one on', 'Village notice board']], { specIds: ['market_notice_board'] }),
];

/** Village scenery is placed by id or asset from village-placements.json, so it cannot drift from the models. */
const VILLAGE_COPY = [
  { match: { id: 'house_home' }, id: 'village_home', name: 'Your House', category: 'Village Home', icon: '🏡', top: 3,
    description: 'Home, seen from the street side. The garden is out front where it gets the sun.', facts: [['Belongs to', 'You'], ['Out front', 'Your garden']] },
  { match: { id: 'shop_building' }, id: 'village_shop', name: 'Village Shop', category: 'Village Building', icon: '🏪', top: 3,
    description: 'The shop behind the seed stand. Most of the business happens out at the stand.', facts: [['Out front', 'Seed Stand'], ['Sells', 'Seeds']] },
  { match: { id: 'shop_stand' }, id: 'village_seed_stand', name: 'Seed Stand', category: 'Village Station', icon: '🌱', top: 1.6,
    description: 'A roadside stand stocked with seeds. Walk up to the gold ring to trade.', facts: [['Use', 'Buy seeds'], ['Sign', 'S on the minimap']] },
  { match: { id: 'seed_box' }, id: 'village_seed_box', name: 'Seed Box', category: 'Village Station', icon: '📦', top: 0.6,
    description: 'A lidded box of seed packets by your garden. Handy when the stand is a walk away.', facts: [['Use', 'Buy seed packets'], ['Sign', 'B on the minimap']] },
  { match: { id: 'tool_shed' }, id: 'village_tool_shed', name: 'Tool Shed', category: 'Village Station', icon: '🧰', top: 1.8,
    description: 'Tools for sale, hung up in order of size.', facts: [['Use', 'Buy tools'], ['Sign', 'T on the minimap']] },
  { match: { id: 'compost_bin' }, id: 'village_compost', name: 'Compost Bin', category: 'Village Station', icon: '♻️', top: 0.8,
    description: 'Warm in the middle, even in the cold. Scraps go in, compost comes out.', facts: [['Use', 'Turn scraps into compost'], ['Sign', 'C on the minimap']] },
  { match: { id: 'prop_wheelbarrow' }, id: 'village_wheelbarrow', name: 'Garden Wheelbarrow', category: 'Yard Equipment', icon: '🛞', top: 0.6,
    description: 'Parked behind your garden with a crust of dry soil in the tray.', facts: [['Condition', 'Well used'], ['Parked', 'Behind the garden']] },
  { match: { id: 'prop_rain_barrel' }, id: 'village_rain_barrel', name: 'Rain Barrel', category: 'Water Catchment', icon: '🪣', top: 0.8,
    description: 'Catches the roof runoff on the side of the garden nearest the house.', facts: [['Holds', 'Rainwater'], ['Best for', 'Warm-day watering']] },
  { match: { id: 'prop_garden_bench' }, id: 'village_bench', name: 'Garden Bench', category: 'Rest Spot', icon: '🪑', top: 0.6,
    description: 'Set at the edge of your garden, facing the rows.', facts: [['View', 'Your garden'], ['Seats', '2']] },
  { match: { id: 'prop_birdhouse' }, id: 'village_birdhouse', name: 'Birdhouse', category: 'Backyard Wildlife', icon: '🐦', top: 1.2,
    description: 'A little house on a post, by the garden\'s street corner.', facts: [['Stands', 'Near the seed box'], ['Helps with', 'Garden pests']] },
  { match: { id: 'gus_house' }, id: 'village_gus_house', name: 'Gus\'s House', category: 'Neighbor\'s Home', icon: '🏠', top: 1.8,
    description: 'Tidy, plain and older than most of the street. The mint by the mailbox is his.', facts: [['Lives here', 'Old Gus'], ['Nearby', 'The big oak']] },
  { match: { id: 'maya_house' }, id: 'village_maya_house', name: 'Maya\'s House', category: 'Neighbor\'s Home', icon: '🏠', top: 1.8,
    description: 'Flowers in the corner bed out front, whatever the season is doing.', facts: [['Lives here', 'Maya'], ['Out front', 'Corner flower bed']] },
  { match: { id: 'lila_cottage' }, id: 'village_lila_cottage', name: 'Lila\'s Cottage', category: 'Neighbor\'s Home', icon: '🏠', top: 1.8,
    description: 'The low cottage near the notice board. Something in there always smells good.', facts: [['Lives here', 'Lila'], ['Nearby', 'Notice board']] },
  { match: { asset: 'house_graybox' }, id: 'village_neighbour_house', name: 'Neighbor\'s House', category: 'Neighbor\'s Home', icon: '🏠', top: 3,
    description: 'One of the houses along the street, with a garden of its own.', facts: [['Garden', 'Out front'], ['Visit', 'From the garden\'s edge']] },
  { match: { asset: 'lot_graybox', not: 'plot_home' }, id: 'village_neighbour_garden', name: 'Neighbor\'s Garden', category: 'Neighbor\'s Garden', icon: '🥕', top: 0.1,
    description: 'Somebody else\'s rows. Look all you like, and keep to the path.', facts: [['Tended by', 'A neighbor'], ['Visit', 'Walk up to it']] },
  { match: { id: 'plot_home' }, id: 'village_home_garden', name: 'Your Garden', category: 'Your Garden', icon: '🌻', top: 0.1,
    description: 'Your own ground, seen from the Village. Walk in to tend the bed.', facts: [['Belongs to', 'You'], ['Use', 'Tend your bed']] },
];

function footprintPoints(entry, top) {
  const { w = 0.6, d = 0.6, offsetX = 0, offsetZ = 0 } = entry.footprint ?? {};
  const cols = Math.max(1, Math.ceil(w / 2));
  const rows = Math.max(1, Math.ceil(d / 2));
  const cos = Math.cos(entry.rotation ?? 0);
  const sin = Math.sin(entry.rotation ?? 0);
  const heights = top > 1 ? [top * 0.25, top * 0.7] : [top];
  const spots = [];
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      const lx = offsetX + (((c + 0.5) / cols) - 0.5) * w;
      const lz = offsetZ + (((r + 0.5) / rows) - 0.5) * d;
      spots.push([entry.x + (lx * cos) + (lz * sin), entry.z - (lx * sin) + (lz * cos)]);
    }
  }
  return pointsAt(spots, heights);
}

function buildVillage() {
  const entries = getVillageLayout().entries;
  const claimed = new Set();
  return VILLAGE_COPY.map(({ match, top, ...copy }) => {
    const matched = entries.filter((entry) => !claimed.has(entry.id)
      && (match.id ? entry.id === match.id : entry.asset === match.asset && entry.id !== match.not));
    matched.forEach((entry) => claimed.add(entry.id));
    return item(copy.id, copy.name, copy.category, copy.icon, matched.flatMap((entry) => footprintPoints(entry, top)), copy.description, copy.facts);
  });
}

const STATIC_ZONES = {
  player_plot: YARD,
  cottage_interior: COTTAGE,
  meadow: MEADOW,
  riverside: RIVERSIDE,
  forest_edge: FOREST_EDGE,
  greenhouse: GREENHOUSE,
  festival_grounds: FESTIVAL_GROUNDS,
  market_square: MARKET_SQUARE,
};

let village = null;

export const SCENERY_ZONE_IDS = Object.freeze([...Object.keys(STATIC_ZONES), 'village']);

export function getSceneryForZone(zoneId) {
  if (zoneId === 'village') {
    village ??= buildVillage();
    return village;
  }
  return STATIC_ZONES[zoneId] ?? [];
}

export function buildSceneryPayload(entry, season = 'spring') {
  const description = typeof entry.description === 'string'
    ? entry.description
    : (entry.description[season] ?? entry.description.spring);
  return {
    id: entry.id,
    name: entry.name,
    category: entry.category,
    icon: entry.icon,
    portraitUrl: null,
    description,
    quote: null,
    facts: entry.facts.map(([label, value]) => ({ label, value })),
    canPet: false,
  };
}

/**
 * Scenery under a screen point, nearest first.
 * `project(point)` returns { x, y, visible } in the same pixels as `pointer`.
 */
export function findSceneryNear(entries, pointer, project, { maxDistancePx = 40, limit = 2 } = {}) {
  return entries
    .map((entry) => {
      let distance = Infinity;
      entry.points.forEach((point) => {
        const projected = project(point);
        if (!projected?.visible) return;
        distance = Math.min(distance, Math.hypot(projected.x - pointer.x, projected.y - pointer.y));
      });
      return { entry, distance };
    })
    .filter(({ distance }) => distance <= maxDistancePx)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ entry }) => entry);
}
