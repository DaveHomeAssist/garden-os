/**
 * Proximity prompt gating (12-04 list #3).
 *
 * The walk-up "E" / "Tap" prompt, and the aria-hidden state that goes with it,
 * used to be limited to PLANNING (plus the cottage). Walking up to ARIA, Calvin,
 * a neighbour, a forage patch, an exit or a yard object works in every phase
 * while the player can move, so the prompt now follows the same rule: it shows
 * whenever proximity interaction is possible, and hides when the player cannot
 * act (paused, cutscene or dialogue, intervention targeting, a village panel,
 * input disabled by an overlay).
 *
 * Bed cells are the exception: cell actions (plant, remove, tools) only run in
 * PLANNING, so outside PLANNING the bed is not offered and the nearest
 * non-bed interactable in reach is offered instead.
 */

export function proximityInteractionsEnabled({ interactionMode, canMove }) {
  return Boolean(interactionMode && canMove);
}

export function bedCellPromptsEnabled(phase) {
  return phase === 'PLANNING';
}

/**
 * Whether a highlighted target should show its prompt.
 * highlighted: the InteractionSystem highlight ({ type }) or null.
 */
export function shouldShowProximityPrompt({ highlighted, interactionMode, canMove, phase }) {
  if (!highlighted) return false;
  if (!proximityInteractionsEnabled({ interactionMode, canMove })) return false;
  if (highlighted.type === 'cell' && !bedCellPromptsEnabled(phase)) return false;
  return true;
}
