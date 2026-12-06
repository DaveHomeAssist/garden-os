// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildWorldMapModel, createWorldMapPanel } from './world-map.js';
import { createGameState } from '../game/state.js';

describe('world map panel', () => {
  it('explains why a zone is locked on its card', () => {
    const state = createGameState();
    state.campaign.worldState.visitedZones = ['player_plot', 'village'];
    const panel = createWorldMapPanel(buildWorldMapModel(state), () => {});
    const riverside = panel.querySelector('[data-zone-id="riverside"]');
    expect(riverside.disabled).toBe(true);
    const lockId = riverside.getAttribute('aria-describedby');
    expect(panel.querySelector(`#${lockId}`).textContent).toMatch(/river/i);
    expect(panel.querySelector('[data-zone-id="village"]').disabled).toBe(false);
  });

  it('fast travel only offers a zone after it has been visited', () => {
    const freshTravel = [];
    const fresh = createWorldMapPanel(buildWorldMapModel(createGameState()), (zoneId) => freshTravel.push(zoneId));
    const village = fresh.querySelector('[data-zone-id="village"]');
    expect(village.disabled).toBe(true);
    expect(village.textContent).toBe('Not visited');
    village.click();
    expect(freshTravel).toEqual([]);

    const been = createGameState();
    been.campaign.worldState.visitedZones = ['player_plot', 'village'];
    const travelled = [];
    const panel = createWorldMapPanel(buildWorldMapModel(been), (zoneId) => travelled.push(zoneId));
    const again = panel.querySelector('[data-zone-id="village"]');
    expect(again.disabled).toBe(false);
    again.click();
    expect(travelled).toEqual(['village']);
    expect(panel.querySelector('[data-zone-id="riverside"]').disabled).toBe(true);
  });

  it('builds the panel without parsing markup strings', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/ui/world-map.js'), 'utf8');
    expect(source).not.toMatch(/innerHTML/);
  });
});
