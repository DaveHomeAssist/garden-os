import { describe, expect, it } from 'vitest';

import {
  formatPointerLabel,
  pointerPoint,
  requirementTarget,
  routeToZone,
  screenBearing,
  siteForRequirement,
} from './wayfinding.js';

describe('wayfinding', () => {
  it('reads a zone out of a visit or a zoned find', () => {
    expect(requirementTarget({ type: 'zone_visited', id: 'riverside' })).toEqual({ zoneId: 'riverside' });
    expect(requirementTarget({ type: 'item_found', id: 'watercress', zone: 'riverside' })).toEqual({ zoneId: 'riverside' });
    expect(requirementTarget({ type: 'crop_harvested', id: 'basil', count: 3 })).toEqual({ zoneId: 'player_plot' });
  });

  it('points a village player at the meadow gate on the way to Riverside', () => {
    const hop = routeToZone('village', 'riverside');
    expect(hop.to).toBe('meadow');
    const point = pointerPoint({ fromZone: 'village', targetZone: 'riverside' });
    expect(point).toMatchObject({ via: 'gate', viaZone: 'meadow', destination: 'riverside', x: -5.5, z: 5.4 });
  });

  it('sends the Old River Map to the big oak, not the notice board', () => {
    const site = siteForRequirement({ type: 'item_found', id: 'old_map', zone: 'village' }, 'village');
    expect(site.id).toBe('big_oak_hollow');
    expect(site.position).toMatchObject({ x: -27.5, z: -0.5 });
  });

  it('points the home plot at its gate to the village', () => {
    const point = pointerPoint({ fromZone: 'player_plot', targetZone: 'forest_edge' });
    expect(point.viaZone).toBe('village');
    expect(point.destination).toBe('forest_edge');
    expect(Number.isFinite(point.x)).toBe(true);
  });

  it('keeps a same-zone target on the local spot', () => {
    const point = pointerPoint({
      fromZone: 'village',
      targetZone: 'village',
      localPoint: { x: -27.5, z: -0.5 },
    });
    expect(point).toMatchObject({ via: 'here', x: -27.5, z: -0.5 });
  });

  it('aims the arrow up the screen when the target is straight ahead of the camera', () => {
    expect(screenBearing(0, -8, 0)).toBeCloseTo(0);
    // A quarter turn of the garden camera looks toward -x. A target there is still "ahead".
    expect(screenBearing(-8, 0, Math.PI / 2)).toBeCloseTo(0);
    expect(formatPointerLabel({ via: 'gate', viaZone: 'meadow', destination: 'riverside', distance: 24.2 }, 'Riverside')).toBe('24 m to Riverside');
  });
});
