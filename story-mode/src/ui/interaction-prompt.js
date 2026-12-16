function isCoarsePointer() {
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

const GAP = 10;
const EDGE = 6;

/**
 * Where the prompt box goes so it never sits on the character (backlog:
 * "Context prompts obscure character animations", tablet, Dec 2026).
 * The prompt is anchored above its target; standing on the target put it
 * right over the gardener. If the default box overlaps the character's
 * screen box, lift it above the head, or drop it below the feet when the
 * head is near the top of the screen. Pure: same inputs, same box.
 *
 * @param {{x:number,y:number}} anchor  projected target, prompt centred above it
 * @param {{width:number,height:number}} size  prompt box in px
 * @param {{x:number,top:number,bottom:number,halfWidth:number}|null} avoid  character box
 * @param {{width:number,height:number}} viewport
 * @param {number} [raise]  fraction of the height the default box sits above the anchor
 * @returns {{left:number,top:number,placement:'anchor'|'above'|'below'}} top-left of the box
 */
export function placePromptClear(anchor, size, avoid, viewport, raise = 1.15) {
  const w = Math.max(0, size?.width ?? 0);
  const h = Math.max(0, size?.height ?? 0);
  const clampX = (left) => Math.min(Math.max(EDGE, left), Math.max(EDGE, (viewport?.width ?? left + w) - w - EDGE));
  let left = clampX(anchor.x - w / 2);
  let top = anchor.y - h * raise;
  let placement = 'anchor';
  const valid = avoid && [avoid.x, avoid.top, avoid.bottom, avoid.halfWidth].every(Number.isFinite);
  if (valid) {
    const overlaps = (l, t) => l < avoid.x + avoid.halfWidth && l + w > avoid.x - avoid.halfWidth
      && t < avoid.bottom && t + h > avoid.top;
    if (overlaps(left, top)) {
      const above = avoid.top - GAP - h;
      if (above >= EDGE) {
        top = above;
        placement = 'above';
      } else {
        top = avoid.bottom + GAP;
        placement = 'below';
      }
      left = clampX(avoid.x - w / 2);
    }
  }
  const maxTop = (viewport?.height ?? top + h) - h - EDGE;
  top = Math.min(Math.max(EDGE, top), Math.max(EDGE, maxTop));
  return { left, top, placement };
}

/** Phone-sized viewport: the shorter side is at most this (390x844, 844x390). */
export const PHONE_SHORT_SIDE = 500;

export function isPhoneViewport(viewport) {
  const w = viewport?.width ?? 0;
  const h = viewport?.height ?? 0;
  return w > 0 && h > 0 && Math.min(w, h) <= PHONE_SHORT_SIDE;
}

const HUD_GAP = 6;

/**
 * Move a placed prompt box off the HUD on phones (12-04 #3 follow-up: on a
 * 390x844 phone "TAP Pet ARIA" sat on the "Back to village" button).
 * Tries the nearest clear spot below, above, left or right of each HUD box
 * it touches, keeps the character clear when it can, and stays on screen.
 * Pure: same inputs, same box.
 *
 * @param {{left:number,top:number}} box
 * @param {{width:number,height:number}} size
 * @param {Array<{left:number,top:number,right:number,bottom:number}>} hudRects  viewport px
 * @param {{width:number,height:number}} viewport
 * @param {{x:number,top:number,bottom:number,halfWidth:number}|null} [avoid]  character box
 * @returns {{left:number,top:number,moved:boolean}}
 */
export function dodgeHudRects(box, size, hudRects, viewport, avoid = null) {
  const w = Math.max(0, size?.width ?? 0);
  const h = Math.max(0, size?.height ?? 0);
  const rects = (Array.isArray(hudRects) ? hudRects : []).filter((r) => r
    && [r.left, r.top, r.right, r.bottom].every(Number.isFinite) && r.right > r.left && r.bottom > r.top);
  const hits = (l, t, r) => l < r.right && l + w > r.left && t < r.bottom && t + h > r.top;
  const hitsHud = (l, t) => rects.some((r) => hits(l, t, r));
  if (!rects.length || !hitsHud(box.left, box.top)) return { left: box.left, top: box.top, moved: false };
  const vw = viewport?.width ?? 0;
  const vh = viewport?.height ?? 0;
  const maxLeft = Math.max(EDGE, vw - w - EDGE);
  const maxTop = Math.max(EDGE, vh - h - EDGE);
  const onScreen = (l, t) => l >= EDGE - 0.5 && t >= EDGE - 0.5 && l <= maxLeft + 0.5 && t <= maxTop + 0.5;
  const charValid = avoid && [avoid.x, avoid.top, avoid.bottom, avoid.halfWidth].every(Number.isFinite);
  const hitsChar = (l, t) => Boolean(charValid) && l < avoid.x + avoid.halfWidth && l + w > avoid.x - avoid.halfWidth
    && t < avoid.bottom && t + h > avoid.top;
  const candidates = [];
  for (const r of rects) {
    candidates.push([box.left, r.bottom + HUD_GAP]);
    candidates.push([box.left, r.top - HUD_GAP - h]);
    candidates.push([r.left - HUD_GAP - w, box.top]);
    candidates.push([r.right + HUD_GAP, box.top]);
    // Corners, for when a straight slide runs into a neighbouring HUD box.
    candidates.push([r.left - HUD_GAP - w, r.bottom + HUD_GAP]);
    candidates.push([r.right + HUD_GAP, r.bottom + HUD_GAP]);
  }
  let best = null;
  for (const [cl, ct] of candidates) {
    const l = Math.min(Math.max(EDGE, cl), maxLeft);
    const t = Math.min(Math.max(EDGE, ct), maxTop);
    if (!onScreen(l, t) || hitsHud(l, t)) continue;
    const cost = Math.hypot(l - box.left, t - box.top) + (hitsChar(l, t) ? 10000 : 0);
    if (!best || cost < best.cost) best = { left: l, top: t, cost };
  }
  if (!best) return { left: box.left, top: box.top, moved: false };
  return { left: best.left, top: best.top, moved: true };
}

const PROMPT_HUD_SELECTORS = [
  '#hud-pause', '#fab-backpack', '.tool-hud', '#season-calendar', '#hud-objective', '#hud-status-chip',
  '#hud-crops', '#hud .hud-score-wrap', '#hud-tokens', '#hud-season-icon', '#hud-chapter', '#hud-phase',
  '#phase-dots', '.quest-tracker', '#hud-minimap', '.village-credits', '#phase-helper', '#village-back',
  '#village-prompt', '#fab-advance', '#hud-action', '#fab-plant', '#fab-bug', '.touch-stick',
];

function visibleRect(el) {
  if (!el || el.hidden || el.closest?.('[inert]')) return null;
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

/** Painted HUD boxes in viewport px, relative to the prompt's container. */
export function promptHudRects(container) {
  const origin = container?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
  const out = [];
  const seen = new Set();
  for (const sel of PROMPT_HUD_SELECTORS) {
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el)) continue;
      seen.add(el);
      const r = visibleRect(el);
      if (r) out.push({ left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top });
    }
  }
  return out;
}

function createInteractionPrompt({ container, onActivate }) {
  const button = document.createElement('button');
  const hint = document.createElement('span');
  const label = document.createElement('span');

  button.type = 'button';
  button.className = 'interaction-prompt';
  button.hidden = true;
  button.setAttribute('aria-hidden', 'true');

  hint.className = 'interaction-prompt__hint';
  hint.setAttribute('aria-hidden', 'true');
  label.className = 'interaction-prompt__label';
  button.append(hint, label);
  container.append(button);

  function hide() {
    button.hidden = true;
    button.classList.remove('is-visible');
    button.setAttribute('aria-hidden', 'true');
  }

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onActivate?.();
  });

  function update({ x, y, label: nextLabel, visible, avoid = null }) {
    if (!visible) {
      hide();
      return;
    }

    const coarse = isCoarsePointer();
    const actionLabel = nextLabel ?? 'Interact';
    hint.textContent = coarse ? 'Tap' : 'E';
    label.textContent = actionLabel;
    button.setAttribute('aria-label', `${coarse ? 'Tap' : 'Interact'}: ${actionLabel}`);
    button.hidden = false;
    button.setAttribute('aria-hidden', 'false');
    button.classList.toggle('is-coarse', coarse);
    button.classList.add('is-visible');
    // Explicit top-left placement (the CSS transform is switched off by
    // .is-placed), measured after the label is set so the width is real.
    const host = container?.getBoundingClientRect?.();
    const viewport = {
      width: host?.width || window.innerWidth || 0,
      height: host?.height || window.innerHeight || 0,
    };
    const size = { width: button.offsetWidth, height: button.offsetHeight };
    const raise = coarse ? 1.05 : 1.15;
    const box = placePromptClear({ x, y }, size, avoid, viewport, raise);
    // Phones: step off the HUD (Back to village, menu, counters...). Desktop
    // and tablet placement is unchanged.
    if (isPhoneViewport(viewport)) {
      const dodged = dodgeHudRects(box, size, promptHudRects(container), viewport, avoid);
      if (dodged.moved) {
        box.left = dodged.left;
        box.top = dodged.top;
        button.dataset.hudDodge = 'true';
      } else {
        delete button.dataset.hudDodge;
      }
    }
    button.classList.add('is-placed');
    button.dataset.placement = box.placement;
    button.style.left = `${Math.round(box.left)}px`;
    button.style.top = `${Math.round(box.top)}px`;
  }

  return {
    element: button,
    hide,
    update,
    dispose() {
      button.remove();
    },
  };
}

export { createInteractionPrompt };
