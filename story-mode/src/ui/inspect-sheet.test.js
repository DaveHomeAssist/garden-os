// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { createGameState } from '../game/state.js';
import {
  CALVIN_PET_LINES,
  YARD_INSPECTABLES,
  buildInspectPayload,
} from '../data/yard-inspectables.js';
import { showInspectSheet } from './inspect-sheet.js';
import { topEscapeLayer } from './escape-layers.js';

describe('yard inspectables catalog', () => {
  it('builds a portrait-backed Calvin payload that tracks crop count and pet reactions', () => {
    const state = createGameState();
    state.season.season = 'summer';
    state.season.grid[0].cropId = 'cherry_tom';
    state.season.grid[1].cropId = 'basil';

    const first = buildInspectPayload('calvin', state, { petCount: 0 });
    expect(first).toMatchObject({
      id: 'calvin',
      name: 'Calvin',
      canPet: true,
    });
    expect(first.portraitUrl).toContain('portrait-calvin');
    expect(first.description).toContain('2 planted crops');

    const petted = buildInspectPayload('calvin', state, { petCount: 1 });
    expect(petted.quote).toBe(CALVIN_PET_LINES[0]);
    expect(petted.facts.find((f) => f.label === 'Pets Given')?.value).toBe('1');
  });

  it('builds descriptions and facts for every yard object across all four seasons', () => {
    expect(YARD_INSPECTABLES.map((item) => item.id)).toEqual(expect.arrayContaining([
      'prop_wheelbarrow',
      'prop_rain_barrel',
      'prop_garden_bench',
      'prop_birdhouse',
      'prop_watering_can',
      'prop_tool_corner',
      'prop_doorstep_pots',
    ]));

    ['spring', 'summer', 'fall', 'winter'].forEach((season) => {
      const state = createGameState();
      state.season.season = season;
      YARD_INSPECTABLES.forEach((item) => {
        const payload = buildInspectPayload(item.id, state);
        expect(payload).toBeTruthy();
        expect(payload.name).toBe(item.name);
        expect(payload.description.length).toBeGreaterThan(20);
        expect(payload.facts.length).toBeGreaterThanOrEqual(2);
        expect(payload.canPet).toBe(false);
      });
    });
  });
});

describe('inspect sheet UI & escape layering', () => {
  it('renders Calvin with a live Pet button that updates quote and pet count', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const state = createGameState();
    let pets = 0;
    const onClose = vi.fn();

    const sheet = showInspectSheet(host, buildInspectPayload('calvin', state, { petCount: 0 }), {
      onClose,
      onPet: () => {
        pets += 1;
        return buildInspectPayload('calvin', state, { petCount: pets });
      },
    });

    expect(sheet.querySelector('img.inspect-sheet__portrait-img')).toBeTruthy();
    const petBtn = sheet.querySelector('[data-inspect-action="pet"]');
    expect(petBtn).toBeTruthy();

    petBtn.click();
    expect(pets).toBe(1);
    expect(sheet.querySelector('.inspect-sheet__quote').textContent).toBe(CALVIN_PET_LINES[0]);
    expect(sheet.textContent).toContain('Happy & wagging');

    sheet.querySelector('[data-inspect-action="close"]').click();
    expect(onClose).toHaveBeenCalledTimes(1);

    sheet.remove();
    host.remove();
  });

  it('gives inspect-sheet top priority in Escape key layering', () => {
    expect(topEscapeLayer({ inspectOpen: true, worldMapOpen: true })).toBe('inspect-sheet');
    expect(topEscapeLayer({ inspectOpen: true, pauseOpen: true })).toBeNull();
  });
});
