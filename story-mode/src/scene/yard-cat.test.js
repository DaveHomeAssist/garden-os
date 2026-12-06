import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { ARIA_ROUTE, ariaPoseAt, buildAriaTimeline, createYardCat } from './yard-cat.js';
import { ARIA_PET_LINES, buildInspectPayload } from '../data/yard-inspectables.js';

const bed = WORLD_MAP.zones.player_plot.blockers.find((b) => b.id === 'cedar_bed');
const insideBed = ({ x, z }) => x > bed.minX && x < bed.maxX && z > bed.minZ && z < bed.maxZ;

describe('ARIA route (deterministic)', () => {
  it('same time, same pose: no randomness', () => {
    [0, 1234, 56789, 999999].forEach((t) => expect(ariaPoseAt(t)).toEqual(ariaPoseAt(t)));
  });

  it('loops: one full lap later she is exactly where she was', () => {
    const { lapMs } = buildAriaTimeline();
    expect(ariaPoseAt(5000 + lapMs)).toEqual(ariaPoseAt(5000));
  });

  it('never walks or rests on the cedar bed and stays inside the yard', () => {
    const { lapMs } = buildAriaTimeline();
    const yard = WORLD_MAP.zones.player_plot.bounds;
    for (let t = 0; t < lapMs; t += 250) {
      const pose = ariaPoseAt(t);
      expect(insideBed(pose), `t=${t} ${JSON.stringify(pose)}`).toBe(false);
      expect(pose.x).toBeGreaterThan(yard.minX);
      expect(pose.x).toBeLessThan(yard.maxX);
    }
  });

  it('visits every resting pose: nap, sit, groom and loaf', () => {
    const poses = new Set(ARIA_ROUTE.filter((spot) => spot.holdMs > 0).map((spot) => spot.pose));
    expect([...poses].sort()).toEqual(['groom', 'loaf', 'nap', 'sit']);
  });
});

describe('ARIA in the scene', () => {
  it('is a calico: white, orange and black materials', () => {
    const cat = createYardCat();
    const colors = new Set();
    cat.group.traverse((obj) => { if (obj.material?.color) colors.add(obj.material.color.getHex()); });
    expect(colors.has(0xf6f1e7)).toBe(true);
    expect(colors.has(0xd9822b)).toBe(true);
    expect(colors.has(0x2b2420)).toBe(true);
  });

  it('moves along the route over time and holds still during a cutscene', () => {
    const cat = createYardCat(null, { startMs: 0 });
    cat.update(0);
    const start = cat.getState();
    expect(start.spotId).toBe(ARIA_ROUTE[0].id);
    cat.update(30, { cutsceneActive: true });
    expect(cat.getState().position).toEqual(start.position);
    for (let i = 0; i < 40; i++) cat.update(1);
    expect(cat.getState().position).not.toEqual(start.position);
  });

  it('sits up and stays put while petted', () => {
    const cat = createYardCat(null, { startMs: 0 });
    for (let i = 0; i < 27; i++) cat.update(1);
    expect(cat.pet({ x: 0, z: 0 })).toBe(true);
    const held = cat.getState();
    expect(held.petting).toBe(true);
    cat.update(1);
    expect(cat.getState().position).toEqual(held.position);
    cat.update(3);
    expect(cat.getState().petting).toBe(false);
  });
});

describe('ARIA inspect sheet', () => {
  it('names her, says what she is doing, and cycles pet lines in order', () => {
    const state = { season: { season: 'summer', grid: [] }, campaign: {} };
    const first = buildInspectPayload('aria', state, { petCount: 0, activity: 'Grooming by the rain barrel' });
    expect(first).toMatchObject({ id: 'aria', name: 'ARIA', canPet: true, petLabel: 'Pet ARIA' });
    expect(first.facts[0].value).toBe('Grooming by the rain barrel');
    expect(buildInspectPayload('aria', state, { petCount: 2 }).quote).toBe(ARIA_PET_LINES[1]);
    expect(buildInspectPayload('aria', state, { petCount: ARIA_PET_LINES.length + 1 }).quote).toBe(ARIA_PET_LINES[0]);
    expect(buildInspectPayload('calvin', state, {}).petLabel).toBe('Pet Calvin');
  });

  it('the yard scene and the binder wire her up', () => {
    const scene = readFileSync(resolve(__dirname, 'garden-scene.js'), 'utf8');
    expect(scene).toMatch(/createYardCat\(resourceTracker/);
    expect(scene).toMatch(/aria\.update\(dt/);
    const binder = readFileSync(resolve(__dirname, '../ui/ui-binder.js'), 'utf8');
    expect(binder).toMatch(/registerInteractable\('inspect:aria'/);
  });
});
