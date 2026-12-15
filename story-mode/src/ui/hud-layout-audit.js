/**
 * HUD layout audit (HUD declutter, Dec 2026).
 *
 * Dave, Dec 6: "i feel like we've totally lost control of how much clutter is
 * in the HUD". At 390x844 the Village showed ~12 HUD items, several printed
 * on top of each other. This module is the rule that keeps it from creeping
 * back: it counts the HUD items on screen and lists every pair whose boxes
 * overlap. tests/hud-layout-check.mjs runs it in a real browser at 390x844
 * and 1280x720 (yard, Village and one more zone) and fails on a regression.
 *
 * Counting rules (Grow Light / Dave, Dec 6):
 * - persistent items count against the phone limit (PHONE_PERSISTENT_LIMIT);
 * - the menu button, the backpack and the tool bar (one group) never count;
 * - contextual items (Back to village, the travel prompt, the context action,
 *   a fresh one-time hint) only show when they apply, so they are listed but
 *   not counted; they are still checked for overlaps;
 * - toasts and the chapter / season-advance banners are one-off and ignored.
 */

export const PHONE_PERSISTENT_LIMIT = 5;

/** [name, selector, kind]. kind: 'persistent' | 'contextual' | 'excluded'. */
export const HUD_ITEMS = [
  ['menu', '#hud-pause', 'excluded'],
  ['backpack', '#fab-backpack', 'excluded'],
  ['toolbar', '.tool-hud.is-visible', 'excluded'],
  ['season', '#season-calendar', 'persistent'],
  ['objective', '#hud-objective', 'persistent'],
  ['status', '#hud-status-chip', 'persistent'],
  ['crops', '#hud-crops', 'persistent'],
  ['score', '#hud .hud-score-wrap', 'persistent'],
  ['tokens', '#hud-tokens', 'persistent'],
  ['season-icon', '#hud-season-icon', 'persistent'],
  ['chapter', '#hud-chapter', 'persistent'],
  ['phase', '#hud-phase', 'persistent'],
  ['phase-dots', '#phase-dots', 'persistent'],
  ['quests', '.quest-tracker', 'persistent'],
  ['minimap', '#hud-minimap', 'persistent'],
  ['map-credit', '.village-credits', 'persistent'],
  ['hint', '#phase-helper', 'contextual'],
  ['back', '#village-back', 'contextual'],
  ['prompt', '#village-prompt', 'contextual'],
  ['action', '#fab-advance', 'contextual'],
  ['hud-action', '#hud-action', 'contextual'],
  ['plant', '#fab-plant', 'contextual'],
  ['bug', '#fab-bug', 'contextual'],
];

function isShown(el, win) {
  if (!el || !el.isConnected) return false;
  if (el.closest('[inert]') || el.hidden) return false;
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    const cs = win.getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  return rect.right > 0 && rect.bottom > 0 && rect.left < win.innerWidth && rect.top < win.innerHeight;
}

/**
 * The box that actually paints. A transparent, unbordered container (the
 * phone quest tracker, the HUD rails) is measured by its visible children,
 * so empty layout space never reads as an overlap.
 */
function paintedRect(el, win) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

export function overlapArea(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Audit the HUD in `doc`. Returns
 * { viewport, persistent: [names], contextual: [names], items: [{name, kind, rect}],
 *   overlaps: [{a, b, area}], labelOverlaps: [{label, hud}],
 *   toastOverlaps: [{toast, control, area}] }.
 * `labels` (optional) are world name tag rects [{ id, rect, dodged }]; a tag
 * under a persistent HUD item that was not faded counts as a label overlap.
 */
export function auditHudLayout({ doc = globalThis.document, win = globalThis.window, labels = [], minOverlap = 6 } = {}) {
  const items = [];
  const seen = new Set();
  for (const [name, selector, kind] of HUD_ITEMS) {
    const el = doc.querySelector(selector);
    if (!el || seen.has(el) || !isShown(el, win)) continue;
    seen.add(el);
    items.push({ name, kind, rect: paintedRect(el, win), el });
  }
  // Nested items (e.g. #hud-crops inside the HUD rail) never overlap their own parent.
  const overlaps = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const area = overlapArea(a.rect, b.rect);
      if (area >= minOverlap) overlaps.push({ a: a.name, b: b.name, area: Math.round(area) });
    }
  }
  const labelOverlaps = [];
  for (const label of labels) {
    if (!label?.rect || label.dodged) continue;
    for (const item of items) {
      if (item.kind === 'excluded') continue;
      if (overlapArea(label.rect, item.rect) >= minOverlap) labelOverlaps.push({ label: label.id, hud: item.name });
    }
  }
  // Visible toasts are one-off (not in the persistent count) but must not
  // cover a tappable HUD control (the Village enter toast sat on the minimap +).
  const toastOverlaps = [];
  for (const el of doc.querySelectorAll('.toast-notification.is-visible')) {
    if (!isShown(el, win)) continue;
    const rect = paintedRect(el, win);
    for (const item of items) {
      const area = overlapArea(rect, item.rect);
      if (area >= minOverlap) toastOverlaps.push({ toast: 'toast', control: item.name, area: Math.round(area) });
    }
  }
  return {
    viewport: { width: win.innerWidth, height: win.innerHeight },
    persistent: items.filter((i) => i.kind === 'persistent').map((i) => i.name),
    contextual: items.filter((i) => i.kind === 'contextual').map((i) => i.name),
    excluded: items.filter((i) => i.kind === 'excluded').map((i) => i.name),
    items: items.map(({ name, kind, rect }) => ({ name, kind, rect: roundRect(rect) })),
    overlaps,
    labelOverlaps,
    toastOverlaps,
  };
}

function roundRect(r) {
  return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
}

/** Visible rects of the persistent + contextual HUD (for name tags to dodge). */
export function hudAvoidRects({ doc = globalThis.document, win = globalThis.window } = {}) {
  const rects = [];
  for (const [, selector, kind] of HUD_ITEMS) {
    if (kind === 'excluded') continue;
    const el = doc.querySelector(selector);
    if (el && isShown(el, win)) rects.push(paintedRect(el, win));
  }
  return rects;
}
