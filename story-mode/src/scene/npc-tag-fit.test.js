import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createGameState } from '../game/state.js';
import { createNeighborhood, npcStandPosition } from './zones/neighborhood.js';
import { getNPC } from '../data/npcs.js';

function stubTracker() {
  return { track() {}, trackObject() {}, disposeObject() {} };
}

describe('Robin name tag on a narrow phone', () => {
  it('keeps the name tag inside a 390px-wide view', () => {
    const zone = createNeighborhood({ getState: () => createGameState() }, stubTracker());
    zone.fitCamera(390 / 844);
    const figure = zone.npcFigures.find((entry) => entry.npcId === 'neighbor_robin');
    expect(figure).toBeTruthy();
    figure.group.updateMatrixWorld(true);
    const tag = figure.group.children.find((child) => child.isSprite && child.center?.y === 0);
    const world = new THREE.Vector3();
    tag.getWorldPosition(world);
    const ndc = world.clone().project(zone.camera);
    // The tag is centered on Robin and about a tenth of the screen wide.
    // Staying inside ±0.78 leaves that width on a 390px portrait camera.
    expect(Math.abs(ndc.x)).toBeLessThan(0.78);
    expect(ndc.z).toBeLessThan(1);
    const home = npcStandPosition(getNPC('neighbor_robin').schedule.spring.position);
    expect(home.x).toBeGreaterThan(-5);
    zone.dispose();
  });
});
