import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';

import {
  SCENERY_ZONE_IDS,
  buildSceneryPayload,
  findSceneryNear,
  getSceneryForZone,
} from './scenery-inspectables.js';
import { YARD_INSPECTABLES } from './yard-inspectables.js';
import { YARD_TREES } from '../scene/yard-art/yard-layout.js';

// Authored in the world map but not drawn in the zone, so there is nothing to click.
const NOT_DRAWN = ['greenhouse:seed_vendor_booth', 'market_square:market_notice_board'];

describe('scenery inspectables', () => {
  it('covers every zone in the world map', () => {
    Object.keys(WORLD_MAP.zones).forEach((zoneId) => {
      expect(getSceneryForZone(zoneId).length, zoneId).toBeGreaterThan(0);
    });
    expect(getSceneryForZone('nowhere')).toEqual([]);
  });

  it('stands for every outer-zone world map object that is drawn', () => {
    const missing = [];
    Object.entries(WORLD_MAP.zones).forEach(([zoneId, zone]) => {
      if (zoneId === 'player_plot') return;
      const covered = getSceneryForZone(zoneId).flatMap((entry) => entry.specIds ?? []);
      (zone.interactables ?? []).forEach(({ id }) => {
        if (!covered.includes(id)) missing.push(`${zoneId}:${id}`);
      });
    });
    expect(missing).toEqual(NOT_DRAWN);
  });

  it('has unique ids, real points and full content in every season', () => {
    const ids = [...YARD_INSPECTABLES.map((entry) => entry.id)];
    SCENERY_ZONE_IDS.forEach((zoneId) => getSceneryForZone(zoneId).forEach((entry) => {
      ids.push(entry.id);
      expect(entry.points.length, entry.id).toBeGreaterThan(0);
      entry.points.forEach((point) => expect([point.x, point.y, point.z].every(Number.isFinite), entry.id).toBe(true));
      ['spring', 'summer', 'fall', 'winter'].forEach((season) => {
        const payload = buildSceneryPayload(entry, season);
        expect(payload.description.length, `${entry.id} ${season}`).toBeGreaterThan(20);
        expect(payload.facts.length, entry.id).toBeGreaterThanOrEqual(2);
      });
    }));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('puts both yard trees on the trees that are drawn', () => {
    const yard = getSceneryForZone('player_plot');
    YARD_TREES.forEach((tree) => {
      expect(yard.some((entry) => entry.points.some((p) => p.x === tree.x && p.z === tree.z)), tree.variant).toBe(true);
    });
  });

  it('finds the nearest visible scenery and ignores the rest', () => {
    const entries = [
      { id: 'near', points: [{ x: 10, y: 0, z: 0 }] },
      { id: 'nearer', points: [{ x: 500, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }] },
      { id: 'behind', points: [{ x: 1, y: 0, z: -1 }] },
      { id: 'far', points: [{ x: 90, y: 0, z: 0 }] },
    ];
    const project = (p) => ({ x: p.x, y: p.y, visible: p.z >= 0 });
    expect(findSceneryNear(entries, { x: 0, y: 0 }, project).map((e) => e.id)).toEqual(['nearer', 'near']);
  });
});
