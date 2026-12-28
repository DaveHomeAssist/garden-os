/**
 * Inspectable yard companions and objects for Story Mode & Free Play home yard.
 * Coordinates match yard-layout.js (PROP_SET1_PLACEMENTS & PROP_PLACEMENTS) so
 * click-to-inspect and walk-up prompts align directly with each 3D model.
 */
import { getPortrait } from './portraits.js';
import { PROP_PLACEMENTS, PROP_SET1_PLACEMENTS } from '../scene/yard-art/yard-layout.js';

function findProp(list, propName, fallback) {
  const match = list.find((entry) => entry.prop === propName);
  return match ? { x: match.x, y: 0, z: match.z } : fallback;
}

const SEASON_LABELS = {
  spring: 'Spring',
  summer: 'Summer',
  fall: 'Fall',
  winter: 'Winter',
};

export const CALVIN_PET_LINES = Object.freeze([
  'Calvin thumps his fluffy tail against the grass and leans all eighty-five pounds against your shins.',
  '"...dirt is warm." Calvin sighs with deep, philosophical satisfaction.',
  'A pink tongue flops out as Calvin tilts his mop-top head for another ear scratch.',
  'Calvin sniffs your gardening gloves, approves of the compost aroma, and gives one solemn bark.',
  'He flops onto his side by the cedar bed, paws waving gently in the breeze.',
]);

function countPlantedCells(state) {
  const grid = state?.season?.grid ?? [];
  return grid.filter((cell) => Boolean(cell?.cropId)).length;
}

function currentSeason(state) {
  return state?.season?.season ?? state?.campaign?.currentSeason ?? 'spring';
}

export const YARD_INSPECTABLES = Object.freeze([
  {
    id: 'prop_wheelbarrow',
    name: 'Cedar Wheelbarrow',
    category: 'Yard Equipment',
    icon: '🛞',
    radius: 1.25,
    position: findProp(PROP_SET1_PLACEMENTS, 'wheelbarrow', { x: -4.75, y: 0, z: -2.35 }),
    describe(state) {
      const season = currentSeason(state);
      const planted = countPlantedCells(state);
      const seasonNote = {
        spring: 'Still dusted with fresh compost from topping off the raised bed.',
        summer: 'Parked with its handles toward the shed, ready for heavy harvest hauls.',
        fall: 'Half-lined with dry oak leaves waiting for the compost bin.',
        winter: 'Tipped dry against the chill so frost will not split the cedar slats.',
      }[season] ?? 'A sturdy cedar-and-iron garden barrow.';
      return {
        description: `Weathered oak handles, a slightly squeaky iron wheel, and years of good soil ground into the tray. ${seasonNote}`,
        facts: [
          { label: 'Bed Load', value: planted > 0 ? `${planted} crops active` : 'Ready for soil' },
          { label: 'Condition', value: 'Well-seasoned' },
        ],
      };
    },
  },
  {
    id: 'prop_rain_barrel',
    name: 'Cedar Rain Barrel',
    category: 'Water Catchment',
    icon: '🪣',
    radius: 1.25,
    position: findProp(PROP_SET1_PLACEMENTS, 'rain_barrel', { x: -0.55, y: 0, z: -5.75 }),
    describe(state) {
      const season = currentSeason(state);
      const reserve = {
        spring: { level: 'Brimming', note: 'Cool spring runoff from the cottage eave keeps the barrel topped off.' },
        summer: { level: 'Warm & Half-Full', note: 'Sun-warmed rainwater is gentler on tomato roots than cold hose water.' },
        fall: { level: 'Three-Quarters', note: 'A mesh screen across the lid keeps falling oak leaves out of the spout.' },
        winter: { level: 'Drained for Frost', note: 'Emptied before the first hard freeze so the iron hoops stay tight.' },
      }[season] ?? { level: 'Full', note: 'Catches clean runoff from the back roof eave.' };
      return {
        description: `Tucked neatly under the east eave corner where the downspout drops. ${reserve.note}`,
        facts: [
          { label: 'Water Reserve', value: reserve.level },
          { label: 'Season', value: SEASON_LABELS[season] ?? 'Spring' },
        ],
      };
    },
  },
  {
    id: 'prop_garden_bench',
    name: 'Oak-Shade Garden Bench',
    category: 'Yard Rest Spot',
    icon: '🪑',
    radius: 1.35,
    position: findProp(PROP_SET1_PLACEMENTS, 'garden_bench', { x: 4.05, y: 0, z: 1.4 }),
    describe(state) {
      const season = currentSeason(state);
      const planted = countPlantedCells(state);
      const total = (state?.season?.grid ?? []).length || 32;
      const view = planted > 0
        ? `From here you can see all ${planted} of your ${total} bed cells catching the ${SEASON_LABELS[season]?.toLowerCase() ?? 'day'} light.`
        : 'From here you have a clear view of the whole raised cedar bed waiting for its next plan.';
      return {
        description: `Set right in the dappled shade of the old oak, angled toward the garden bed for morning coffee and seed-catalog daydreams. ${view}`,
        facts: [
          { label: 'Garden View', value: `${planted}/${total} planted` },
          { label: 'Shade', value: 'Dappled oak' },
        ],
      };
    },
  },
  {
    id: 'prop_birdhouse',
    name: 'Fence-Post Birdhouse',
    category: 'Backyard Wildlife',
    icon: '🐦',
    radius: 1.25,
    position: findProp(PROP_SET1_PLACEMENTS, 'birdhouse', { x: 3.4, y: 0, z: -4.6 }),
    describe(state) {
      const season = currentSeason(state);
      const visitors = {
        spring: { who: 'House Wrens', note: 'A pair of wrens are busily tucking twigs inside and picking caterpillars off the nearby rows.' },
        summer: { who: 'Fledglings', note: 'Soft chirping drifts out whenever a shadow crosses the perch — hungry mouths love garden beetles.' },
        fall: { who: 'Chickadees', note: 'Visiting chickadees inspect the empty perch for stray sunflower seeds.' },
        winter: { who: 'Quiet Roost', note: 'Cleaned out for the cold months, ready to shelter songbirds on freezing nights.' },
      }[season] ?? { who: 'Songbirds', note: 'Local birds help keep garden pests in check.' };
      return {
        description: `A hand-painted cedar birdhouse perched near the east fence line. ${visitors.note}`,
        facts: [
          { label: 'Visitors', value: visitors.who },
          { label: 'Garden Benefit', value: 'Natural pest patrol' },
        ],
      };
    },
  },
  {
    id: 'prop_watering_can',
    name: 'Copper Watering Can',
    category: 'Garden Tool',
    icon: '💧',
    radius: 1.05,
    position: findProp(PROP_PLACEMENTS, 'watering_can', { x: 2.62, y: 0, z: 0.78 }),
    describe(state) {
      const season = currentSeason(state);
      const tip = {
        spring: 'Light morning watering helps young seedlings settle without chilling the soil.',
        summer: 'Deep, steady watering at the base keeps fruiting crops strong through afternoon heat.',
        fall: 'Cooler nights mean slower evaporation — check soil moisture before pouring.',
        winter: 'Kept indoors after dark so leftover droplets never freeze in the rose spout.',
      }[season] ?? 'Balanced spout for gentle bed watering.';
      return {
        description: `A dented copper can with a wide brass rose, left within arm's reach of the cedar bed. ${tip}`,
        facts: [
          { label: 'Shortcut', value: 'Water tool (2)' },
          { label: 'Tip', value: `${SEASON_LABELS[season] ?? 'Spring'} care` },
        ],
      };
    },
  },
  {
    id: 'prop_tool_corner',
    name: 'Garden Tool Corner',
    category: 'Yard Supplies',
    icon: '🧰',
    radius: 1.2,
    position: { x: -3.38, y: 0, z: -1.18 },
    describe(state) {
      const coins = state?.campaign?.tokens ?? 0;
      return {
        description: 'A wooden harvest crate, well-oiled steel spade, leaf rake, and burlap seed sack leaning together in the shade of the shed corner.',
        facts: [
          { label: 'Tools', value: 'Spade, Rake, Crate' },
          { label: 'Coins on Hand', value: String(coins) },
        ],
      };
    },
  },
  {
    id: 'prop_doorstep_pots',
    name: 'Cottage Doorstep Pots',
    category: 'Porch Planters',
    icon: '🪴',
    radius: 1.2,
    position: { x: -2.9, y: 0, z: -5.85 },
    describe(state) {
      const season = currentSeason(state);
      const note = season === 'winter'
        ? 'Empty terracotta pots stacked beside the steps while tender herbs wait on the sunny kitchen sill.'
        : 'Warm terracotta pots framing the back porch steps, scented with clipped rosemary and thyme.';
      return {
        description: `Hand-thrown clay planters flanking the stepping-stone path to the back door. ${note}`,
        facts: [
          { label: 'Location', value: 'Back Porch Steps' },
          { label: 'Material', value: 'Terracotta clay' },
        ],
      };
    },
  },
  {
    id: 'prop_harvest_corner',
    name: 'Harvest Crate & Pots',
    category: 'Yard Supplies',
    icon: '🧺',
    radius: 1.1,
    passive: true,
    position: { x: 2.85, y: 0, z: 2.3 },
    describe(state) {
      const planted = countPlantedCells(state);
      const note = {
        spring: 'The pots are waiting for whatever does not fit in the bed.',
        summer: 'The crate goes back to the kitchen full most evenings.',
        fall: 'The last of the harvest gets sorted here, keepers on the left.',
        winter: 'Turned over so they do not fill with ice.',
      }[currentSeason(state)] ?? 'Close enough to the bed to be useful.';
      return {
        description: `An empty wooden crate and two clay pots by the front corner of the bed. ${note}`,
        facts: [
          { label: 'Holds', value: 'Crate and two pots' },
          { label: 'Growing Nearby', value: planted > 0 ? `${planted} planted` : 'Nothing yet' },
        ],
      };
    },
  },
  {
    id: 'prop_seed_sack',
    name: 'Burlap Seed Sack',
    category: 'Garden Supplies',
    icon: '🌾',
    radius: 1.05,
    passive: true,
    position: { x: -2.62, y: 0, z: 1.9 },
    describe(state) {
      const grid = state?.season?.grid ?? [];
      const open = grid.length - countPlantedCells(state);
      return {
        description: 'A burlap sack slumped at the front corner of the bed, tied with garden twine and leaking a little.',
        facts: [
          { label: 'Open Cells', value: grid.length ? `${open} of ${grid.length}` : 'Unknown' },
          { label: 'Tied With', value: 'Garden twine' },
        ],
      };
    },
  },
  {
    id: 'prop_doorstep_can',
    name: 'Doorstep Watering Can',
    category: 'Garden Tool',
    icon: '💧',
    radius: 1.0,
    passive: true,
    position: { x: -3.95, y: 0, z: -5.55 },
    describe(state) {
      const season = currentSeason(state);
      return {
        description: season === 'winter'
          ? 'The smaller can, left empty by the back door so it does not freeze and split.'
          : 'The smaller can, kept by the back door for the porch pots.',
        facts: [
          { label: 'Used For', value: 'Porch pots' },
          { label: 'Season', value: SEASON_LABELS[season] ?? 'Spring' },
        ],
      };
    },
  },
]);

export function buildCalvinInspectPayload(state, { petCount = 0 } = {}) {
  const season = currentSeason(state);
  const planted = countPlantedCells(state);
  const portrait = getPortrait('calvin');
  const seasonMood = {
    spring: 'Sniffing freshly turned soil and pretending he never stepped in the cedar bed.',
    summer: 'Keeping one eye on the butterflies and the other on the shady oak patch.',
    fall: 'Guarding the perimeter against suspiciously crunchy maple leaves.',
    winter: 'Collecting tiny snowballs in his shaggy paws with zero regrets.',
  }[season] ?? 'Keeping close watch over the raised garden bed.';

  const cropLine = planted > 0
    ? `He seems particularly proud of your ${planted} planted ${planted === 1 ? 'crop' : 'crops'}.`
    : 'He is waiting patiently for you to plant something interesting to supervise.';

  return {
    id: 'calvin',
    name: 'Calvin',
    category: 'Old English Sheepdog · Chief Soil Inspector',
    icon: portrait?.emoji ?? '🐕',
    portraitUrl: portrait?.layers?.base ?? null,
    description: `${seasonMood} ${cropLine}`,
    quote: petCount > 0 ? CALVIN_PET_LINES[(petCount - 1) % CALVIN_PET_LINES.length] : '"...dirt is warm."',
    facts: [
      { label: 'Status', value: petCount > 0 ? 'Happy & wagging' : 'Loitering on duty' },
      { label: 'Pets Given', value: String(petCount) },
    ],
    canPet: true,
    petLabel: 'Pet Calvin',
  };
}

/** Shown in turn, one per pet. Fixed order: no random chatter. */
export const ARIA_PET_LINES = Object.freeze([
  'ARIA headbutts your glove, purrs like a tiny tractor, and decides you may stay.',
  'She rolls onto her back to show the orange patch on her belly. It is a trap. You know it is a trap.',
  'A slow blink. In cat, that is a love letter.',
  'ARIA kneads the soil next to your boot, then looks at you as if you should be taking notes.',
]);

/**
 * ARIA, the calico of Mom's Garden. `activity` is what she is doing right
 * now (from the scene), so the sheet matches what you see.
 */
export function buildAriaInspectPayload(state, { petCount = 0, activity = null } = {}) {
  const season = currentSeason(state);
  const planted = countPlantedCells(state);
  const seasonMood = {
    spring: 'Stalking the first bees of the year and pretending not to care when they leave.',
    summer: 'Following the sunny patch around the yard one nap at a time.',
    fall: 'Pouncing on leaves that blow across the path, then grooming as if it never happened.',
    winter: 'Tucked up small with her tail over her nose, supervising from the warmest spot.',
  }[season] ?? 'Keeping a calm eye on the garden.';
  const cropLine = planted > 0
    ? `She has inspected all ${planted} of your ${planted === 1 ? 'plant' : 'plants'} and found them adequate.`
    : 'The empty bed is, in her opinion, an excellent place for a nap.';
  return {
    id: 'aria',
    name: 'ARIA',
    category: 'Calico Cat · Head of Garden Security',
    icon: '🐈',
    portraitUrl: null,
    description: `${seasonMood} ${cropLine}`,
    quote: petCount > 0 ? ARIA_PET_LINES[(petCount - 1) % ARIA_PET_LINES.length] : '"Mrrp."',
    facts: [
      { label: 'Right now', value: petCount > 0 ? 'Purring' : (activity ?? 'Keeping watch') },
      { label: 'Coat', value: 'Calico: white, orange and black' },
      { label: 'Pets Given', value: String(petCount) },
    ],
    canPet: true,
    petLabel: 'Pet ARIA',
  };
}

export function buildInspectPayload(itemId, state, context = {}) {
  if (itemId === 'calvin') {
    return buildCalvinInspectPayload(state, context);
  }
  if (itemId === 'aria') {
    return buildAriaInspectPayload(state, context);
  }
  const entry = YARD_INSPECTABLES.find((item) => item.id === itemId);
  if (!entry) return null;
  const details = entry.describe(state);
  return {
    id: entry.id,
    name: entry.name,
    category: entry.category,
    icon: entry.icon,
    portraitUrl: null,
    description: details.description,
    quote: null,
    facts: details.facts ?? [],
    canPet: false,
  };
}
