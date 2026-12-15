/**
 * World name tags step out from under the HUD (HUD declutter, Dec 2026).
 *
 * NPC name tags are fixed-size sprites drawn in the 3D scene, so on a phone
 * one could sit right under the status chip or the objective line (Maya's
 * and Pat's tags in the 390x844 Village shot). Each frame-ish tick we project
 * every tag to the screen and fade the ones that fall under a HUD box; they
 * come back as soon as the camera or the NPC moves them clear.
 */

/** True when two {left, top, right, bottom} rects share more than `slop` px each way. */
export function rectsOverlap(a, b, slop = 0) {
  if (!a || !b) return false;
  return a.left < b.right - slop && a.right > b.left + slop && a.top < b.bottom - slop && a.bottom > b.top + slop;
}

/**
 * Screen rect of a sizeAttenuation:false sprite anchored bottom-centre
 * (center 0.5, 0) at `anchor` (screen px). `projY` is the camera's
 * projectionMatrix.elements[5]; the sprite's on-screen height is
 * scaleY * projY / 2 of the viewport height, and its width follows the same
 * rule with scaleX (the aspect divides out).
 */
export function spriteScreenRect(anchor, { scaleX, scaleY, projY, viewportHeight, centerY = 0 }) {
  if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return null;
  const h = (scaleY * projY / 2) * viewportHeight;
  const w = (scaleX * projY / 2) * viewportHeight;
  const bottom = anchor.y + centerY * h;
  return { left: anchor.x - w / 2, right: anchor.x + w / 2, top: bottom - h, bottom };
}

/**
 * Decide which tags to fade. `tags` is [{ id, rect }] (rect may be null when
 * off screen); `hudRects` the visible HUD boxes. Returns [{ id, rect, dodged }].
 */
export function planTagDodges(tags = [], hudRects = [], slop = 2) {
  return tags.map(({ id, rect }) => ({
    id,
    rect,
    dodged: Boolean(rect) && hudRects.some((hud) => rectsOverlap(rect, hud, slop)),
  }));
}
