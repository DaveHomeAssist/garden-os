/** Inspect sheet for one bed cell: what is planted, how it scores and why. Read-only. */
import { getCropById } from './crops.js';
import { computeEffectiveLight, scoreCell } from '../scoring/cell-score.js';

const FACTORS = [
  ['sunFit', 'Sun'],
  ['supportFit', 'Support'],
  ['shadeFit', 'Shade tolerance'],
  ['accessFit', 'Easy to reach'],
  ['seasonFit', 'Season'],
];

function soilNotes(cell) {
  const notes = [];
  if (cell.carryForwardType) notes.push(String(cell.carryForwardType).replace(/_/g, ' '));
  if (cell.mulched) notes.push('mulched');
  if (cell.protected) notes.push('protected');
  if (cell.soilFatigue > 0) notes.push('tired');
  return notes.length ? [...new Set(notes)].join(', ') : 'ordinary';
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function describeAdjacency(value) {
  if (value > 0) return `Good company (+${value.toFixed(1)})`;
  if (value < 0) return `Crowding it (${value.toFixed(1)})`;
  return 'No effect';
}

export function buildBedCellPayload(cellIndex, state) {
  const { grid, season, siteConfig = {} } = state.season;
  const cell = grid?.[cellIndex];
  if (!cell) return null;
  const light = `${computeEffectiveLight(cellIndex, grid, siteConfig).toFixed(1)} h sun`;
  const soil = capitalize(soilNotes(cell));
  const base = { id: `cell_${cellIndex}`, portraitUrl: null, quote: null, canPet: false };

  const crop = cell.cropId ? getCropById(cell.cropId) : null;
  if (!crop) {
    return {
      ...base,
      name: cell.cropId ? 'Unknown Crop' : 'Open Soil',
      category: 'Cedar Bed',
      icon: '🟫',
      description: cell.cropId
        ? 'Something is growing here, but it is not in the crop list.'
        : cell.carryForwardType === 'enriched'
          ? 'An open patch of enriched soil. Something would grow well here.'
          : 'An open patch of bed soil with nothing planted in it.',
      facts: [{ label: 'Light', value: light }, { label: 'Soil', value: soil }],
    };
  }

  const score = scoreCell(cellIndex, grid, siteConfig, season);
  // Support is a flat neutral score for crops that need none, so it explains nothing there.
  const ranked = FACTORS
    .filter(([key]) => key !== 'supportFit' || crop.support)
    .map(([key, label]) => ({ label, value: score.factors[key] }))
    .sort((a, b) => b.value - a.value);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const damage = cell.damageState && cell.damageState !== 'healthy'
    ? ` It shows ${String(cell.damageState).replace(/_/g, ' ')} damage.`
    : '';
  return {
    ...base,
    name: crop.name,
    category: 'Cedar Bed',
    icon: crop.emoji ?? '🌱',
    description: best.value === worst.value
      ? `This spot suits it evenly.${damage}`
      : `${best.label} is what this spot does best for it. ${worst.label} is what holds it back.${damage}`,
    facts: [
      { label: 'Score', value: `${score.total.toFixed(1)} / 10` },
      { label: 'Best', value: `${best.label} ${best.value.toFixed(1)} / 5` },
      { label: 'Weakest', value: `${worst.label} ${worst.value.toFixed(1)} / 5` },
      { label: 'Neighbors', value: describeAdjacency(score.factors.adjacency) },
      { label: 'Light', value: light },
      { label: 'Soil', value: soil },
    ],
  };
}
