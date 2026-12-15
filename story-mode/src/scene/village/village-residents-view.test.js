import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../../game/village/village-residents.js', () => ({
  listVillageResidents: () => [{
    npcId: 'neighbor_pat',
    plot: { plotId: 'np_1', x: 3, z: -2, rotation: 0.5 },
    position: { x: 3, z: 0 },
    wander: [],
    label: 'Pat',
    snapshot: { beds: [{ cropId: 'carrot' }, { cropId: 'basil' }, { cropId: 'tomato' }, { cropId: 'lettuce' }] },
    interactable: null,
  }],
}));

const { mountVillageResidents } = await import('./village-residents-view.js');

describe('neighbour cedar beds', () => {
  it('bakes up to four cedar beds per plot into one vertex-coloured mesh at the old slots', () => {
    const scene = new THREE.Scene();
    const view = mountVillageResidents({ scene, layout: {} });
    const group = scene.getObjectByName('village-neighbour-beds:np_1');
    expect(group).toBeTruthy();
    expect(group.position.x).toBe(3);
    expect(group.position.z).toBe(-2);
    expect(group.rotation.y).toBe(0.5);
    const meshes = group.children.filter((c) => c.isMesh);
    expect(meshes).toHaveLength(1);
    const [bed] = meshes;
    expect(bed.name).toBe('village-neighbour-bed');
    expect(bed.userData.bedCount).toBe(4);
    expect(bed.material.vertexColors).toBe(true);
    expect(bed.geometry.attributes.color).toBeTruthy();
    bed.geometry.computeBoundingBox();
    const box = bed.geometry.boundingBox;
    // Same 2x2 footprint as the old slabs (centres +-0.7 / -0.45..0.45, 1.15 x 0.55 each).
    expect(box.min.x).toBeCloseTo(-1.275, 1);
    expect(box.max.x).toBeCloseTo(1.275, 1);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(box.max.y).toBeGreaterThan(0.2);
    expect(bed.geometry.attributes.position.count / 3).toBeLessThan(4 * 200);
    view.dispose();
  });
});
