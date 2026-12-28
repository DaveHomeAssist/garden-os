import { describe, expect, it } from 'vitest';

import { createGameState } from '../game/state.js';
import { scoreCell } from '../scoring/cell-score.js';
import { buildBedCellPayload } from './bed-cell-inspect.js';

describe('bed cell inspect payload', () => {
  it('describes open soil with its light', () => {
    const state = createGameState();
    const payload = buildBedCellPayload(0, state);
    expect(payload).toMatchObject({ id: 'cell_0', name: 'Open Soil', canPet: false });
    expect(payload.facts.map((f) => f.label)).toEqual(['Light', 'Soil']);
  });

  it('shows the same score the scoring engine gives, and changes nothing', () => {
    const state = createGameState();
    state.season.season = 'summer';
    Object.assign(state.season.grid[9], { cropId: 'cherry_tom', mulched: true, carryForwardType: 'mulched', damageState: 'heat' });
    const before = JSON.stringify(state);
    const payload = buildBedCellPayload(9, state);
    const score = scoreCell(9, state.season.grid, state.season.siteConfig ?? {}, 'summer');
    const fact = (label) => payload.facts.find((f) => f.label === label)?.value;
    expect(fact('Score')).toBe(`${score.total.toFixed(1)} / 10`);
    expect(fact('Soil')).toBe('Mulched');
    expect(payload.description).toContain('heat damage');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('only talks about support for crops that climb', () => {
    const state = createGameState();
    state.season.grid[2].cropId = 'beit_cucumber'; // support: false in the crop data
    expect(JSON.stringify(buildBedCellPayload(2, state))).not.toContain('Support');
  });

  it('is safe for cells and crops it does not know', () => {
    const state = createGameState();
    expect(buildBedCellPayload(9999, state)).toBeNull();
    state.season.grid[0].cropId = 'not_a_crop';
    expect(buildBedCellPayload(0, state).name).toBe('Unknown Crop');
  });
});
