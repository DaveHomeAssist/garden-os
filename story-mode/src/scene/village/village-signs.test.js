// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';

import { createGameState } from '../../game/state.js';
import { getVillageLayout } from './village-layout.js';
import { buildVillageSigns, gateSignLines, plotSignName, stationSignName, streetSignNames } from './village-signs.js';

describe('village sign copy', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = function getContext() {
      return {
        clearRect() {},
        fillRect() {},
        strokeRect() {},
        fillText() {},
        measureText: () => ({ width: 10 }),
        canvas: this,
      };
    };
  });

  it('names the home plot and the street blades', () => {
    expect(plotSignName({ id: 'sign_plot_home' })).toBe('Your Garden');
    expect(plotSignName({ id: 'sign_np_1' })).toBe("Pat's Garden");
    expect(streetSignNames({ labels: ['street_a', 'street_b'] })).toEqual(['Hollyhock Avenue', 'Bramble Lane']);
    expect(streetSignNames({ labels: ['not_a_street'] })).toEqual(['not_a_street']);
  });

  it('names a locked riverside on the meadow gate', () => {
    const lines = gateSignLines({ destination: 'meadow' }, createGameState());
    expect(lines[0]).toMatch(/Meadow/);
    expect(lines[1]).toBe('Riverside: Gus must trust you');
  });

  it('captions the four utility stations and rings each one on the ground, in the same one mesh', () => {
    const layout = getVillageLayout();
    const stations = layout.entries.filter((entry) => stationSignName(entry));
    expect(stations.map((entry) => stationSignName(entry)).sort()).toEqual(['Compost Bin', 'Seed Box', 'Seed Stand', 'Tool Shed']);
    const before = buildVillageSigns(layout, { state: createGameState() });
    const names = before.captions;
    ['Seed Stand', 'Seed Box', 'Tool Shed', 'Compost Bin'].forEach((name) => expect(names).toContain(name));
    // Still exactly one mesh, so the signs add no draw call.
    expect(before.group.children.map((child) => child.name)).toEqual(['village-sign-labels']);
    // A ring per station: flat triangles sitting just above the ground at each trigger anchor.
    const pos = before.group.children[0].geometry.attributes.position;
    stations.forEach((entry) => {
      const trigger = layout.interactables.find((item) => item.id === entry.id);
      let ringVerts = 0;
      for (let i = 0; i < pos.count; i += 1) {
        if (Math.abs(pos.getY(i) - 0.04) < 1e-6 && Math.hypot(pos.getX(i) - trigger.position.x, pos.getZ(i) - trigger.position.z) < 1.5) ringVerts += 1;
      }
      expect(ringVerts, entry.id).toBeGreaterThan(30);
    });
    before.group.traverse((child) => {
      child.geometry?.dispose?.();
      child.material?.map?.dispose?.();
      child.material?.dispose?.();
    });
  });

  it('builds the gate posts and the shared label mesh', () => {
    const { group, captions } = buildVillageSigns(getVillageLayout(), { state: createGameState() });
    expect(captions).toContain('Your Garden');
    expect(captions).toContain('Hollyhock Avenue');
    expect(captions.some((caption) => caption.includes('Riverside: Gus must trust you'))).toBe(true);
    expect(group.children.map((child) => child.name)).toEqual(['village-sign-labels']);
    group.traverse((child) => {
      child.geometry?.dispose?.();
      child.material?.map?.dispose?.();
      child.material?.dispose?.();
    });
  });
});
