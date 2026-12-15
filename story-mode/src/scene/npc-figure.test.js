import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createNpcFigure, NPC_LOOKS } from './npc-figure.js';

describe('Old Gus enhanced procedural figure', () => {
  it('builds the stylized Old Gus rig with signature layers and grounded proportions', () => {
    const figure = createNpcFigure(
      { id: 'old_gus', name: 'Old Gus' },
      { x: 1, z: -2 },
      { scale: 1.0 },
    );

    const names = [];
    let meshCount = 0;
    figure.group.traverse((obj) => {
      if (obj.name) names.push(obj.name);
      if (obj.isMesh) meshCount += 1;
    });

    expect(names).toEqual(expect.arrayContaining([
      'npc:old_gus',
      'old-gus-body',
      'old-gus-torso',
      'old-gus-head',
      'old-gus-beard',
      'old-gus-hat',
      'old-gus-arm-left',
      'old-gus-arm-right',
      'old-gus-cane',
      'old-gus-leg-left',
      'old-gus-leg-right',
    ]));
    // Keep draw calls lightweight for the Village V0 phone budget gate.
    expect(meshCount).toBeGreaterThanOrEqual(15);
    expect(meshCount).toBeLessThanOrEqual(28);

    const body = figure.group.getObjectByName('old-gus-body');
    const bounds = new THREE.Box3().setFromObject(body);
    // Grounded near y=0 and roughly ~0.92–1.0 units tall at scale 1.0 (just taller than the ~0.84 player).
    expect(bounds.min.y).toBeGreaterThan(-0.05);
    expect(bounds.min.y).toBeLessThan(0.05);
    expect(bounds.max.y).toBeGreaterThan(0.85);
    expect(bounds.max.y).toBeLessThan(1.05);

    const tag = figure.group.children.find((child) => child.isSprite && child.center?.y === 0);
    expect(tag).toBeTruthy();
    expect(tag.position.y).toBeGreaterThan(bounds.max.y);
    expect(tag.position.y).toBeLessThan(bounds.max.y + 0.35);

    figure.dispose();
  });

  it('animates legs, torso, and walking cane differently when walking versus idling', () => {
    const figure = createNpcFigure(
      { id: 'old_gus', name: 'Old Gus' },
      { x: 0, z: 0 },
      { wander: [{ x: 1.5, z: 0 }], scale: 1.0 },
    );

    const legLeft = figure.group.getObjectByName('old-gus-leg-left');
    const legRight = figure.group.getObjectByName('old-gus-leg-right');
    const armRight = figure.group.getObjectByName('old-gus-arm-right');
    const torso = figure.group.getObjectByName('old-gus-torso');

    // Step past initial pause so Old Gus starts wandering toward the waypoint.
    let sawWalkingStride = false;
    for (let i = 0; i < 120; i += 1) {
      figure.update(0.05, null);
      if (Math.abs(legLeft.rotation.x) > 0.1) {
        expect(legLeft.rotation.x).toBeCloseTo(-legRight.rotation.x, 5);
        sawWalkingStride = true;
        break;
      }
    }
    expect(sawWalkingStride).toBe(true);
    expect(Number.isFinite(torso.position.y)).toBe(true);
    expect(Number.isFinite(armRight.rotation.x)).toBe(true);

    // Standing near the player stops wandering, plants both legs, and holds the cane gently forward.
    figure.update(0.05, figure.getPosition());
    expect(legLeft.rotation.x).toBe(0);
    expect(legRight.rotation.x).toBe(0);
    expect(armRight.rotation.x).toBeLessThan(-0.1);

    figure.dispose();
  });

  it('keeps other neighbours on the lightweight shared builder without regressions', () => {
    expect(NPC_LOOKS.old_gus.variant).toBe('old_gus');
    const robin = createNpcFigure({ id: 'neighbor_robin', name: 'Robin' }, { x: 0, z: 0 });
    expect(robin.group.getObjectByName('old-gus-body')).toBeUndefined();
    robin.update(0.05, null);
    robin.dispose();
  });
});

describe('Stylised Village neighbours (baked vertex-colour rig)', () => {
  const NEIGHBOURS = ['maya', 'lila', 'neighbor_pat', 'neighbor_sam', 'neighbor_jo', 'neighbor_robin'];

  it('puts all six neighbours on the jointed rig with one shared vertex-coloured material', () => {
    const materials = new Set();
    const looks = new Set();
    NEIGHBOURS.forEach((id) => {
      const figure = createNpcFigure({ id, name: id }, { x: 0, z: 0 });
      ['neighbour-body', 'neighbour-torso', 'neighbour-head', 'neighbour-arm-left', 'neighbour-arm-right', 'neighbour-leg-left', 'neighbour-leg-right']
        .forEach((name) => expect(figure.group.getObjectByName(name), id + ' ' + name).toBeTruthy());
      let baked = 0;
      let tris = 0;
      figure.group.getObjectByName('neighbour-body').traverse((obj) => {
        if (!obj.isMesh) return;
        baked += 1;
        materials.add(obj.material);
        expect(obj.material.vertexColors).toBe(true);
        expect(obj.geometry.attributes.color).toBeTruthy();
        tris += obj.geometry.attributes.position.count / 3;
      });
      // One draw per joint: torso, head, two arms, two legs.
      expect(baked).toBe(6);
      expect(tris).toBeLessThan(1000);
      const bounds = new THREE.Box3().setFromObject(figure.group.getObjectByName('neighbour-body'));
      expect(bounds.min.y).toBeGreaterThan(-0.05);
      expect(bounds.max.y).toBeGreaterThan(1.0);
      const tag = figure.group.children.find((child) => child.isSprite && child.center?.y === 0);
      expect(tag.position.y).toBeGreaterThan(bounds.max.y - 0.02);
      looks.add(NPC_LOOKS[id].role + ':' + NPC_LOOKS[id].hat);
      figure.dispose();
    });
    expect(materials.size).toBe(1);
    expect(looks.size).toBe(6);
  });

  it('keeps the walk, idle and face-the-player animation on the neighbour joints', () => {
    const figure = createNpcFigure({ id: 'neighbor_pat', name: 'Pat' }, { x: 0, z: 0 }, { wander: [{ x: 1.5, z: 0 }], scale: 1.0 });
    const legLeft = figure.group.getObjectByName('neighbour-leg-left');
    const legRight = figure.group.getObjectByName('neighbour-leg-right');
    let sawStride = false;
    for (let i = 0; i < 600; i += 1) {
      figure.update(0.05, null);
      if (Math.abs(legLeft.rotation.x) > 0.1) {
        expect(legLeft.rotation.x).toBeCloseTo(-legRight.rotation.x, 5);
        sawStride = true;
        break;
      }
    }
    expect(sawStride).toBe(true);
    figure.update(0.05, figure.getPosition());
    expect(legLeft.rotation.x).toBe(0);
    figure.setMarker('offer');
    expect(figure.getMarker()).toBe('offer');
    figure.dispose();
  });

  it('falls back to the primitive builder for an NPC without a look', () => {
    const stranger = createNpcFigure({ id: 'someone_new', name: 'Stranger' }, { x: 0, z: 0 });
    expect(stranger.group.getObjectByName('neighbour-body')).toBeUndefined();
    stranger.update(0.05, null);
    stranger.dispose();
  });
});
