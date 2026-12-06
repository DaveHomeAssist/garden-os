// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';

import { createGameState } from '../../game/state.js';
import { getVillageLayout } from './village-layout.js';
import { buildVillageSigns, gateSignLines, plotSignName, streetSignNames } from './village-signs.js';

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
