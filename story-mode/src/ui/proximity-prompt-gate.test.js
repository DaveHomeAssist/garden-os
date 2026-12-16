import { describe, expect, it } from 'vitest';
import {
  bedCellPromptsEnabled,
  proximityInteractionsEnabled,
  shouldShowProximityPrompt,
} from './proximity-prompt-gate.js';

const PHASES = ['PLANNING', 'EARLY_SEASON', 'MID_SEASON', 'LATE_SEASON', 'HARVEST', 'TRANSITION'];
const aria = { type: 'custom', id: 'inspect:aria' };
const cell = { type: 'cell', index: 3 };

describe('proximity prompt gating per phase', () => {
  it('shows the prompt for ARIA and other walk-up targets in every phase while the player can move', () => {
    for (const phase of PHASES) {
      expect(shouldShowProximityPrompt({ highlighted: aria, interactionMode: true, canMove: true, phase })).toBe(true);
    }
  });

  it('shows bed cell prompts only in PLANNING, where cell actions work', () => {
    for (const phase of PHASES) {
      expect(shouldShowProximityPrompt({ highlighted: cell, interactionMode: true, canMove: true, phase }))
        .toBe(phase === 'PLANNING');
      expect(bedCellPromptsEnabled(phase)).toBe(phase === 'PLANNING');
    }
  });

  it('hides the prompt when the player cannot act (pause, cutscene, dialogue, modal lock)', () => {
    for (const phase of PHASES) {
      expect(shouldShowProximityPrompt({ highlighted: aria, interactionMode: true, canMove: false, phase })).toBe(false);
      expect(proximityInteractionsEnabled({ interactionMode: true, canMove: false })).toBe(false);
    }
  });

  it('keeps the prompt off when proximity interaction mode is off, and when nothing is in reach', () => {
    expect(shouldShowProximityPrompt({ highlighted: aria, interactionMode: false, canMove: true, phase: 'PLANNING' })).toBe(false);
    expect(shouldShowProximityPrompt({ highlighted: null, interactionMode: true, canMove: true, phase: 'EARLY_SEASON' })).toBe(false);
  });
});
