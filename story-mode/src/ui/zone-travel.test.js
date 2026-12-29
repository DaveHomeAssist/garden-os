import { describe, expect, it, vi } from 'vitest';

import { Actions } from '../game/store.js';
import { getZoneExitPoints } from '../scene/zones/world-zone-contract.js';
import { applyZoneTravelState, isSeamlessCrossing, resolveSavedSpawnPoint, resolveZoneSpawnPoint } from './zone-travel.js';

describe('zone-travel', () => {
  it('resolves destination spawn points from the reverse route when available', () => {
    expect(resolveZoneSpawnPoint('player_plot', 'village')).toEqual({ x: -14, y: 0, z: 11.5 });
    expect(resolveZoneSpawnPoint('forest_edge', 'greenhouse')).toEqual({ x: 0, y: 0, z: 7.5 });
  });

  it('falls back to a zone default spawn when no reverse route exists', () => {
    expect(resolveZoneSpawnPoint('unknown_zone', 'player_plot')).toEqual({ x: 0, y: 0, z: 3 });
    expect(resolveZoneSpawnPoint('unknown_zone', 'market_square')).toEqual({ x: 0, y: 0, z: 5 });
  });

  it('shares the authored arrival between interact and walk-through Neighborhood exits', () => {
    const exit = getZoneExitPoints('village').find(({ destination }) => destination === 'player_plot');
    expect(resolveZoneSpawnPoint('village', 'player_plot')).toEqual({ y: 0, ...exit.spawnPoint });
  });

  it('returns from Festival Grounds onto the open road north of Maya\'s house', () => {
    const exit = getZoneExitPoints('festival_grounds').find(({ destination }) => destination === 'village');
    expect(resolveZoneSpawnPoint('festival_grounds', 'village')).toEqual({ y: 0, ...exit.spawnPoint });
    expect(resolveZoneSpawnPoint('festival_grounds', 'village').z).toBeGreaterThan(-2.2);
    expect(resolveZoneSpawnPoint('festival_grounds', 'village').facing).toBe(0);
  });

  it('arrives on the open side of the Festival Grounds stage', () => {
    const exit = getZoneExitPoints('village').find(({ destination }) => destination === 'festival_grounds');
    expect(resolveZoneSpawnPoint('village', 'festival_grounds')).toEqual({ y: 0, ...exit.spawnPoint });
    expect(resolveZoneSpawnPoint('village', 'festival_grounds').z).toBeGreaterThan(-7.4);
  });

  it('recovers a save inside the bed and preserves a valid saved position', () => {
    const arrival = resolveZoneSpawnPoint('village', 'player_plot');
    expect(resolveSavedSpawnPoint('player_plot', { x: 0, z: 0 })).toEqual(arrival);
    expect(resolveSavedSpawnPoint('player_plot', { x: 0, z: 1.45 })).toEqual(arrival);
    const safe = { x: 0.2, z: 4.4 };
    expect(resolveSavedSpawnPoint('player_plot', safe)).toBe(safe);
    expect(resolveSavedSpawnPoint('village', safe)).toBe(safe);
  });

  it('resets the player and refreshes scene interaction state after a zone change', () => {
    const playerState = { position: { x: 0.2, y: 0, z: 4.4 }, moving: false };
    const playerController = {
      reset: vi.fn(() => playerState),
    };
    const scene = {
      setPlayerState: vi.fn(),
      clearPointerHover: vi.fn(),
    };
    const interactionSystem = {
      update: vi.fn(),
    };

    const result = applyZoneTravelState(
      {
        type: Actions.ZONE_CHANGED,
      },
      {
        campaign: {
          worldState: {
            lastSpawnPoint: { x: 0.2, y: 0, z: 4.4 },
          },
        },
      },
      { playerController, scene, interactionSystem },
    );

    expect(result).toBe(playerState);
    expect(playerController.reset).toHaveBeenCalledWith({ x: 0.2, y: 0, z: 4.4 });
    expect(scene.setPlayerState).toHaveBeenCalledWith(playerState);
    expect(scene.clearPointerHover).toHaveBeenCalledTimes(1);
    expect(interactionSystem.update).toHaveBeenCalledWith(0);
  });

  it('ignores unrelated actions and missing spawn points', () => {
    const playerController = { reset: vi.fn() };

    expect(
      applyZoneTravelState(
        { type: 'ADVANCE_PHASE' },
        { campaign: { worldState: { lastSpawnPoint: { x: 1, y: 0, z: 1 } } } },
        { playerController },
      ),
    ).toBeNull();

    expect(
      applyZoneTravelState(
        { type: Actions.ZONE_CHANGED },
        { campaign: { worldState: { lastSpawnPoint: null } } },
        { playerController },
      ),
    ).toBeNull();

    expect(playerController.reset).not.toHaveBeenCalled();
  });

  it('keeps the player where they stand on a seamless crossing (no reset, no re-spawn)', () => {
    const playerController = { reset: vi.fn() };
    const scene = { setPlayerState: vi.fn(), clearPointerHover: vi.fn() };
    const interactionSystem = { update: vi.fn() };
    const nextState = { campaign: { worldState: { lastSpawnPoint: { x: 45, y: 0, z: -1 } } } };
    const crossing = { type: Actions.ZONE_CHANGED, payload: { toZone: 'meadow', spawnPoint: { x: 45, y: 0, z: -1 }, seamless: true } };

    expect(isSeamlessCrossing(crossing)).toBe(true);
    expect(applyZoneTravelState(crossing, nextState, { playerController, scene, interactionSystem })).toBeNull();
    expect(playerController.reset).not.toHaveBeenCalled();
    expect(scene.setPlayerState).not.toHaveBeenCalled();
    expect(scene.clearPointerHover).not.toHaveBeenCalled();
  });

  it('still resets on ordinary travel, including acks that are not seamless', () => {
    const state = { x: 0, y: 0, z: 0 };
    const playerController = { reset: vi.fn(() => state) };
    const nextState = { campaign: { worldState: { lastSpawnPoint: { x: 1, y: 0, z: 1 } } } };
    for (const payload of [{ toZone: 'meadow' }, { toZone: 'meadow', seamless: false }, { toZone: 'meadow', seamless: 'yes' }]) {
      const action = { type: Actions.ZONE_CHANGED, payload, meta: { authorityAck: true } };
      expect(isSeamlessCrossing(action)).toBe(false);
      expect(applyZoneTravelState(action, nextState, { playerController })).toBe(state);
    }
    expect(playerController.reset).toHaveBeenCalledTimes(3);
    expect(isSeamlessCrossing({ type: 'ADVANCE_PHASE', payload: { seamless: true } })).toBe(false);
  });
});
