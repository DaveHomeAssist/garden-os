import { describe, expect, it, vi } from 'vitest';

import { InteractionSystem } from './interaction.js';

function createMovementController(position) {
  const state = {
    position: { ...position },
  };

  return {
    getState() {
      return {
        position: { ...state.position },
      };
    },
    moveTo(nextPosition) {
      state.position = { ...nextPosition };
    },
  };
}

describe('InteractionSystem', () => {
  it('highlights the nearest grid cell and resolves its interaction label', () => {
    const movementController = createMovementController({ x: 0.05, y: 0, z: 0.02 });
    const interaction = new InteractionSystem(
      null,
      null,
      movementController,
      [
        { index: 0, x: 0, y: 0, z: 0 },
        { index: 1, x: 1, y: 0, z: 1 },
      ],
      {
        getCellLabel: (index) => `Cell ${index}`,
      },
    );

    const highlighted = interaction.update(0.25);

    expect(highlighted).toMatchObject({
      type: 'cell',
      index: 0,
      label: 'Cell 0',
    });
  });

  it('prefers the closest interactable when grid cells and custom targets overlap', () => {
    const movementController = createMovementController({ x: 0.32, y: 0, z: 0 });
    const interaction = new InteractionSystem(
      null,
      null,
      movementController,
      [{ index: 0, x: 0, y: 0, z: 0 }],
    );

    interaction.registerInteractable('well', {
      label: 'Inspect well',
      radius: 0.8,
      position: { x: 0.35, y: 0, z: 0 },
    });

    const highlighted = interaction.update(0.1);

    expect(highlighted).toMatchObject({
      id: 'well',
      type: 'custom',
      label: 'Inspect well',
    });
  });

  it('delegates interaction callbacks for both cell and custom targets', () => {
    const movementController = createMovementController({ x: 0, y: 0, z: 0 });
    const onInteractCell = vi.fn(() => true);
    const store = { getState: vi.fn(() => ({ season: {} })) };
    const interaction = new InteractionSystem(
      store,
      null,
      movementController,
      [{ index: 7, x: 0, y: 0, z: 0 }],
      { onInteractCell },
    );

    interaction.update(0.1);
    expect(interaction.interactHighlighted({ source: 'keyboard' })).toBe(true);
    expect(onInteractCell).toHaveBeenCalledWith(
      expect.objectContaining({
        cellIndex: 7,
        source: 'keyboard',
      }),
    );

    const onInteract = vi.fn();
    interaction.registerInteractable('gate', {
      label: 'Open gate',
      radius: 0.5,
      position: { x: 0.02, y: 0, z: 0.02 },
      onInteract,
    });

    movementController.moveTo({ x: 0.03, y: 0, z: 0.03 });
    interaction.update(0.1);
    expect(interaction.interactHighlighted({ source: 'touch' })).toBe(true);
    expect(onInteract).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'touch',
        store,
        target: expect.objectContaining({
          id: 'gate',
          label: 'Open gate',
        }),
      }),
    );
  });

  it('lists registered custom interactables', () => {
    const interaction = new InteractionSystem(null, null, createMovementController({ x: 0, y: 0, z: 0 }), []);
    interaction.registerInteractable('gate', {
      label: 'Open gate',
      position: { x: 1, y: 0, z: 2 },
      onInteract: vi.fn(),
    });
    interaction.registerInteractable('stall', {
      label: 'Browse stall',
      position: { x: -1, y: 0, z: 0 },
    });

    const listed = interaction.listInteractables();
    expect(listed).toHaveLength(2);
    expect(listed.map((entry) => entry.id).sort()).toEqual(['gate', 'stall']);
    expect(listed[0]).toHaveProperty('position');
    expect(listed[0]).toHaveProperty('anchor');

    interaction.unregisterInteractable('gate');
    expect(interaction.listInteractables().map((entry) => entry.id)).toEqual(['stall']);
  });

  it('keeps tap hints (hit heights, priority) only when given', () => {
    const interaction = new InteractionSystem(null, null, createMovementController({ x: 0, y: 0, z: 0 }), []);
    const heights = [0.1, 0.25];
    interaction.registerInteractable('cat', {
      position: { x: 1, y: 0, z: -2 },
      onInteract: vi.fn(),
      tap: { heights, priority: true },
    });
    interaction.registerInteractable('gate', { position: { x: 0, y: 0, z: 1 }, onInteract: vi.fn() });
    heights.push(9);
    const byId = Object.fromEntries(interaction.listInteractables().map((entry) => [entry.id, entry]));
    expect(byId.cat.tap).toEqual({ heights: [0.1, 0.25], priority: true });
    expect(byId.gate).not.toHaveProperty('tap');
  });

  it('clears the highlight when disabled or when the player moves out of range', () => {
    const movementController = createMovementController({ x: 0, y: 0, z: 0.1 });
    const interaction = new InteractionSystem(
      null,
      null,
      movementController,
      [{ index: 2, x: 0, y: 0, z: 0 }],
    );

    expect(interaction.update(0.1)).not.toBeNull();

    interaction.setEnabled(false);
    expect(interaction.update(0.1)).toBeNull();
    expect(interaction.getHighlighted()).toBeNull();

    interaction.setEnabled(true);
    movementController.moveTo({ x: 3, y: 0, z: 3 });
    expect(interaction.update(0.1)).toBeNull();
    expect(interaction.getHighlighted()).toBeNull();
  });
});

describe('InteractionSystem bed cell gating (12-04 list #3)', () => {
  const setup = () => {
    const movementController = createMovementController({ x: 0, y: 0, z: 0 });
    const interaction = new InteractionSystem(null, null, movementController, [
      { index: 0, x: 0, y: 0, z: 0 },
    ]);
    return interaction;
  };

  it('offers bed cells by default', () => {
    const interaction = setup();
    expect(interaction.update(0)?.type).toBe('cell');
  });

  it('skips bed cells when disabled and offers a nearby non-bed interactable instead', () => {
    const interaction = setup();
    interaction.update(0);
    interaction.setGridCellsEnabled(false);
    expect(interaction.getHighlighted()).toBeNull();
    expect(interaction.update(0)).toBeNull();
    interaction.registerInteractable('inspect:aria', {
      position: { x: 0.4, y: 0, z: 0 },
      radius: 1.1,
      label: 'Pet ARIA',
      onInteract: () => {},
    });
    expect(interaction.update(0)).toMatchObject({ id: 'inspect:aria', label: 'Pet ARIA' });
    interaction.setGridCellsEnabled(true);
    expect(interaction.update(0)?.type).toBe('cell');
  });

  it('gives the walk-up prompt to a passive object only when nothing else is in reach', () => {
    const player = { position: { x: 0, z: 0 } };
    const interaction = new InteractionSystem(null, null, { getState: () => player }, []);
    const at = (x) => ({ position: { x, z: 0 }, radius: 2, label: `at ${x}`, onInteract() {} });
    interaction.registerInteractable('door', at(1.5));
    interaction.registerInteractable('can', { ...at(0.2), passive: true });
    expect(interaction.update(0).id).toBe('door');
    interaction.unregisterInteractable('door');
    expect(interaction.update(0).id).toBe('can');
    interaction.registerInteractable('door', at(1.5));
    expect(interaction.update(0).id).toBe('door');
  });
});
