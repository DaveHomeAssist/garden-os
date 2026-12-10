import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  ARIA_PHONE_STRIP,
  ARIA_ROUTE,
  ariaPoseAt,
  buildAriaTimeline,
  createYardCat,
  SLEEP_Z_CYCLE_S,
  sleepZOpacity,
  sleepZPhase,
} from './yard-cat.js';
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

describe('ARIA where a phone can see her', () => {
  const inStrip = ({ x, z }) => Math.abs(x) <= ARIA_PHONE_STRIP.maxAbsX
    && z >= ARIA_PHONE_STRIP.minZ && z <= ARIA_PHONE_STRIP.maxZ;

  it('naps, grooms and loafs inside the phone start view, and starts there', () => {
    ARIA_ROUTE.filter((spot) => ['nap', 'groom', 'loaf'].includes(spot.pose))
      .forEach((spot) => expect(inStrip(spot), spot.id).toBe(true));
    expect(inStrip(ariaPoseAt(4000))).toBe(true); // garden-scene starts her at 4 s
  });

  it('spends most of each lap on a phone screen', () => {
    const { lapMs } = buildAriaTimeline();
    let seen = 0;
    let total = 0;
    for (let t = 0; t < lapMs; t += 100) {
      total += 1;
      if (inStrip(ariaPoseAt(t))) seen += 1;
    }
    expect(seen / total).toBeGreaterThan(0.6);
  });

  it('keeps clear of the porch house and the bed by a cat length', () => {
    const house = WORLD_MAP.zones.player_plot.blockers.find((b) => b.id === 'rowhouse');
    ARIA_ROUTE.forEach((spot) => {
      expect(spot.z, spot.id).toBeGreaterThan(house.maxZ + 0.3);
      if (Math.abs(spot.x) < bed.maxX + 0.3) expect(spot.z, spot.id).toBeLessThan(bed.minZ - 0.3);
    });
  });
});

describe('ARIA sleep Zs', () => {
  const napping = () => {
    const cat = createYardCat(null, { startMs: 0 });
    cat.update(0.5);
    expect(cat.getState().pose).toBe('nap');
    return cat;
  };
  const zGroup = (cat) => cat.group.getObjectByName('aria-zzz');

  it('are three letter Zs, each built from three bars', () => {
    const cat = napping();
    expect(cat.getState().sleeping).toBe(true);
    const glyphs = zGroup(cat).children;
    expect(glyphs.map((glyph) => glyph.name)).toEqual(['aria-z-0', 'aria-z-1', 'aria-z-2']);
    glyphs.forEach((glyph) => expect(glyph.children).toHaveLength(3));
  });

  it('rise above her head, staggered, and fade out at the top', () => {
    expect(sleepZPhase(0, 0)).toBe(0);
    expect(sleepZPhase(0, 1)).toBeCloseTo(1 / 3);
    expect(sleepZPhase(SLEEP_Z_CYCLE_S * 2.5, 0)).toBeCloseTo(0.5);
    expect(sleepZOpacity(0)).toBe(0);
    expect(sleepZOpacity(0.15)).toBeCloseTo(0.95);
    expect(sleepZOpacity(0.999)).toBeLessThan(0.01);
    const cat = napping();
    const heights = zGroup(cat).children.map((glyph) => glyph.position.y);
    expect(new Set(heights.map((y) => y.toFixed(3))).size).toBe(3);
    expect(zGroup(cat).position.y).toBeGreaterThan(0.2); // above her head, not on the ground
  });

  it('turn to face the camera, whichever way she lies', () => {
    const cat = napping();
    const camera = { position: { x: 4, y: 3, z: 4 } };
    cat.update(0.1, { camera });
    const { x, z } = cat.getState().position;
    const facing = zGroup(cat).rotation.y + cat.group.rotation.y;
    expect(facing).toBeCloseTo(Math.atan2(camera.position.x - x, camera.position.z - z));
  });

  it('hide when she is awake or being petted', () => {
    const cat = napping();
    cat.pet({ x: 0, z: 0 });
    expect(zGroup(cat).visible).toBe(false);
    expect(cat.getState().sleeping).toBe(false);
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
    expect(scene).toMatch(/aria\.update\(dt, \{ cutsceneActive, camera \}\)/);
    const binder = readFileSync(resolve(__dirname, '../ui/ui-binder.js'), 'utf8');
    expect(binder).toMatch(/registerInteractable\('inspect:aria'/);
    expect(binder).toMatch(/tap: \{ heights: \[[^\]]+\], priority: true \}/);
  });

  it('a tap on her is checked before the bed cell behind her', () => {
    const binder = readFileSync(resolve(__dirname, '../ui/ui-binder.js'), 'utf8');
    const body = binder.slice(binder.indexOf('function handleViewportSelection'));
    const priorityAt = body.indexOf('entry.tap?.priority');
    const cellAt = body.indexOf('scene.raycastCell(');
    expect(priorityAt).toBeGreaterThan(0);
    expect(priorityAt).toBeLessThan(cellAt);
  });
});
