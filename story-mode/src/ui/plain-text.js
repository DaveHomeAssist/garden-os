/**
 * Plain-language player text: the "Current objective" banner and season event
 * effects. Replaces developer strings such as "Zone: Your Garden · Paths 1/1"
 * and "-2 · current_beat".
 */

const ROW_NAMES = { 'row-0': 'the back row', 'row-1': 'row 1', 'row-2': 'row 2', 'row-3': 'the front row' };
const GROUP_NAMES = {
  herbs: 'herbs',
  greens: 'leafy greens',
  brassicas: 'cabbage-family crops',
  fruiting: 'fruiting crops',
  climbers: 'climbers',
  roots: 'root crops',
  companions: 'companion flowers',
  fast_cycles: 'fast growers',
};
const FILTER_NAMES = {
  'water >= 3': 'thirsty crops',
  empty_cells: 'empty squares',
  planted: 'planted squares',
  cherry_tom: 'cherry tomatoes',
};
const DURATION_TEXT = {
  current_beat: 'this step only',
  rest_of_season: 'for the rest of the season',
  carry_forward: 'and it carries into next season',
};

function describeTarget(target = {}) {
  const filter = String(target.filter ?? '');
  const cap = Number.isInteger(target.maxCells) && target.maxCells > 0 ? target.maxCells : null;
  let subject;
  switch (target.type) {
    case 'row': subject = ROW_NAMES[filter] ?? 'one row'; break;
    case 'column': {
      const n = Number(filter.replace('col-', ''));
      subject = n === 0 ? 'the left-most column' : n === 7 ? 'the right-most column' : Number.isFinite(n) ? `column ${n + 1}` : 'one column';
      break;
    }
    case 'zone': subject = filter === 'full_bed' ? 'the whole bed' : 'part of the bed'; break;
    case 'faction': subject = GROUP_NAMES[filter] ?? filter.replace(/_/g, ' '); break;
    case 'crop_filter': subject = FILTER_NAMES[filter] ?? `${filter.replace(/[-_]/g, ' ')} crops`; break;
    case 'random_cells': {
      const where = ROW_NAMES[filter] ? ` in ${ROW_NAMES[filter]}` : '';
      return cap ? `up to ${cap} random crop${cap === 1 ? '' : 's'}${where}` : `random crops${where}`;
    }
    default: subject = 'some crops';
  }
  return cap ? `up to ${cap} ${subject.replace(/^the /, '')}` : subject;
}

export function describeEventEffect(effect) {
  if (!effect) return '';
  const modifier = Number(effect.modifier) || 0;
  const target = describeTarget(effect.target);
  const when = DURATION_TEXT[effect.duration] ?? 'this step';
  if (modifier === 0) return `No direct score change; affects ${target} ${when}.`;
  const size = Math.abs(modifier) >= 1.5 ? 'Big' : Math.abs(modifier) >= 0.75 ? 'Moderate' : 'Small';
  const kind = modifier < 0 ? 'hit to' : 'boost to';
  return `${size} ${kind} ${target}, ${when}.`;
}

/**
 * HUD score readout. An unscored bed reads "--" next to its "Score" label;
 * `empty` lets narrow layouts (where the label hides) drop the bare dashes.
 */
export function formatHudScore(score) {
  const value = Number(score);
  return Number.isFinite(value) && value > 0
    ? { text: String(value), empty: false }
    : { text: '--', empty: true };
}

/** What the V0 village lets you do (no NPCs, no quests yet). */
export const VILLAGE_OBJECTIVE_TEXT = 'Village: walk to the seed stand, seed box, tool shed or compost bin and press E or tap the prompt. Walk onto your plot to go home and garden.';
/** Touch screens have no E key: the prompt's Tap chip is the way in. */
export const VILLAGE_OBJECTIVE_TEXT_TOUCH = 'Village: walk to the seed stand, seed box, tool shed or compost bin and tap the Tap button on the prompt. Walk onto your plot to go home and garden.';

/**
 * Text for the centred "Current objective" banner.
 * @returns {string} empty string when the banner should hide
 */
export function buildObjectiveText({
  phase,
  season,
  sandbox = false,
  planted = 0,
  bedSize = 32,
  minPlanted = 8,
  winterReviewSeen = false,
  zoneId = 'player_plot',
  zoneName = 'your garden',
  forageAvailable = 0,
  nextPhaseLabel = null,
  touch = false,
} = {}) {
  const atHome = !zoneId || zoneId === 'player_plot';
  // The village has no bed and no neighbours to talk to yet: describe V0's
  // stations whatever the garden phase is.
  if (zoneId === 'village') return touch ? VILLAGE_OBJECTIVE_TEXT_TOUCH : VILLAGE_OBJECTIVE_TEXT;
  if (zoneId === 'cottage_interior') {
    return touch
      ? 'Inside your cottage: tap the kitchen, mantel, journal desk, mirror, or Calvin. Walk to the doormat to step outside.'
      : 'Inside your cottage: use E or click the kitchen, mantel, journal desk, mirror, or Calvin. Walk to the doormat to step outside.';
  }
  // Free Play has no chapters, no winter review and no 8-crop minimum.
  if (sandbox && phase === 'PLANNING' && season === 'winter') {
    return planted > 0
      ? 'Winter bed is planted. Press Continue to grow it through the cold months.'
      : 'Winter: plant cold-hardy crops, or leave the bed to rest and press Continue.';
  }
  if (sandbox && phase === 'TRANSITION') return 'Season complete. Press Continue for the next season.';
  if (phase === 'PLANNING') {
    if (season === 'winter') {
      return winterReviewSeen
        ? 'Winter review done. Press Continue to start the next chapter.'
        : 'Winter: look back on the year, then press Continue.';
    }
    if (!atHome) {
      const forage = forageAvailable > 0 ? ` ${forageAvailable} foraging spot${forageAvailable === 1 ? '' : 's'} here.` : '';
      const talk = touch ? 'Walk up to neighbors and tap the prompt to talk.' : 'Talk to neighbors with E.';
      return `You're in ${zoneName}. ${talk}${forage} Head home to plant.`;
    }
    if (sandbox) {
      return planted === 0
        ? 'Free Play: press Plant, pick any crop, tap squares in the bed, then press Start Season.'
        : `${planted} / ${bedSize} planted. Add more or press Start Season.`;
    }
    if (planted === 0) return `Press Plant, pick a crop, then tap squares in the bed. Plant at least ${minPlanted}, then press Start Season.`;
    if (planted < minPlanted) return `Plant at least ${minPlanted} crops (${planted}/${minPlanted}), then press Start Season.`;
    return 'Bed is ready. Plant more if you like, or press Start Season.';
  }
  if (phase === 'EARLY_SEASON' || phase === 'MID_SEASON' || phase === 'LATE_SEASON') {
    // Same word as the button: it reads "Continue" all through winter.
    const advance = season === 'winter' ? 'Continue' : 'Next';
    return nextPhaseLabel ? `The season is growing. Press ${advance} for ${nextPhaseLabel}.` : `The season is growing. Press ${advance} to move on.`;
  }
  if (phase === 'TRANSITION') return 'Season complete. Press Continue for the next chapter.';
  return '';
}

/**
 * One short line for the objective line when no quest is active (between
 * chapters, or a quest with nothing left to point at). Grow Light, Dec 6:
 * show the season or harvest goal instead of an empty line. Never empty.
 */
export function buildShortGoalText({
  phase,
  season = 'spring',
  sandbox = false,
  planted = 0,
  bedSize = 32,
  minPlanted = 8,
  nextPhaseLabel = null,
} = {}) {
  const seasonName = String(season || 'spring').replace(/^./, (c) => c.toUpperCase());
  if (phase === 'PLANNING') {
    if (season === 'winter') return sandbox ? 'Winter: plant cold-hardy crops or rest the bed' : 'Winter: look back on the year';
    if (sandbox) return `${seasonName}: ${planted}/${bedSize} planted`;
    if (planted < minPlanted) return `${seasonName}: plant ${minPlanted} crops (${planted}/${minPlanted})`;
    return `${seasonName}: bed ready, start the season`;
  }
  if (phase === 'EARLY_SEASON' || phase === 'MID_SEASON' || phase === 'LATE_SEASON') {
    return nextPhaseLabel ? `${seasonName}: tend the bed until ${nextPhaseLabel}` : `${seasonName}: tend the bed`;
  }
  if (phase === 'HARVEST') return `${seasonName}: harvest the bed`;
  if (phase === 'TRANSITION') return `${seasonName} done: continue to the next season`;
  return `${seasonName} in your garden`;
}
