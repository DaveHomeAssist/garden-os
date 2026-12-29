/**
 * Touch Controls — coordinates virtual joystick (left 40%) and camera
 * orbit (right 60%) for mobile devices.
 *
 * The joystick itself lives in ui/touch-stick.js and is already wired
 * into getMovementVector(). This module adds the camera-orbit overlay
 * so single-finger drags on the right side of the screen orbit the
 * camera, while the left side stays reserved for the joystick.
 *
 * Two-finger pinch zoom is handled by camera-controller.js directly.
 */

const JOYSTICK_ZONE = 0.4; // left 40% of viewport
const ORBIT_SENSITIVITY = 0.005;
// A touch that barely moves and lifts quickly is a tap, not an orbit drag.
const TAP_MAX_MOVE_PX = 10;
const TAP_MAX_MS = 450;

export function createTouchControls(container, { onOrbitDelta } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'touch-orbit-zone';
  Object.assign(overlay.style, {
    position: 'fixed',
    top: '0',
    right: '0',
    width: `${(1 - JOYSTICK_ZONE) * 100}%`,
    height: '100%',
    zIndex: '12',
    pointerEvents: 'none', // pass-through by default
    touchAction: 'none',
  });
  container.appendChild(overlay);

  let activeId = null;
  let lastX = 0;
  let lastY = 0;
  let down = null;
  let orbiting = false;

  // The overlay covers the right 60% of the screen and used to swallow every
  // tap there (village tap-to-move on phones did nothing). Forward a tap to
  // whatever sits underneath, as if the overlay were not there.
  function forwardTap(e) {
    const doc = overlay.ownerDocument;
    const prev = overlay.style.pointerEvents;
    overlay.style.pointerEvents = 'none';
    const target = doc.elementFromPoint?.(e.clientX, e.clientY);
    overlay.style.pointerEvents = prev;
    if (!target || target === overlay || overlay.contains(target)) return;
    const view = doc.defaultView;
    const init = {
      bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY,
      screenX: e.screenX, screenY: e.screenY, button: 0, buttons: 0,
      pointerId: e.pointerId, pointerType: 'touch', isPrimary: true,
    };
    const PointerCtor = view?.PointerEvent ?? view?.MouseEvent;
    target.dispatchEvent(new PointerCtor('pointerdown', { ...init, buttons: 1 }));
    target.dispatchEvent(new PointerCtor('pointerup', init));
    target.dispatchEvent(new view.MouseEvent('click', init));
  }

  // Mouse, pen and trackpad input on a touch-capable device (iPad with a
  // trackpad, touchscreen laptop, Playwright isMobile + mouse) also hit the
  // overlay, which only handles touch: every click, hover and right-click on
  // the right 60% of the screen died there (phone check Nov 23: 2 of 8 bed
  // clicks planted, all in the left 40%). Re-dispatch non-touch pointer input
  // to whatever sits underneath, unchanged.
  const FORWARDED = ['pointerdown', 'pointermove', 'pointerup', 'click', 'contextmenu', 'wheel', 'dblclick'];
  function forwardNonTouch(e) {
    if (e.pointerType === 'touch') return;
    // Touch-generated click / contextmenu carry pointerType 'touch' (handled
    // by forwardTap / the long-press path); plain MouseEvents from a mouse
    // have no pointerType in some engines, so treat "missing" as a mouse.
    const doc = overlay.ownerDocument;
    const prev = overlay.style.pointerEvents;
    overlay.style.pointerEvents = 'none';
    const target = doc.elementFromPoint?.(e.clientX, e.clientY);
    overlay.style.pointerEvents = prev;
    if (!target || target === overlay || overlay.contains(target)) return;
    const view = doc.defaultView;
    const init = {
      bubbles: true, cancelable: true, composed: true,
      clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
      button: e.button ?? 0, buttons: e.buttons ?? 0,
      ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
      pointerId: e.pointerId ?? 1, pointerType: e.pointerType || 'mouse', isPrimary: e.isPrimary ?? true,
    };
    let forwarded;
    if (e.type === 'wheel') {
      const WheelCtor = view?.WheelEvent ?? view.MouseEvent;
      forwarded = new WheelCtor('wheel', { ...init, deltaX: e.deltaX, deltaY: e.deltaY, deltaZ: e.deltaZ, deltaMode: e.deltaMode });
    } else {
      // click / contextmenu are PointerEvents in current browsers too, so the
      // input manager can still read pointerType off them.
      const PointerCtor = view?.PointerEvent ?? view.MouseEvent;
      forwarded = new PointerCtor(e.type, init);
    }
    const allowed = target.dispatchEvent(forwarded);
    if (!allowed && e.cancelable) e.preventDefault();
  }

  function onPointerDown(e) {
    if (e.pointerType !== 'touch') return;
    if (activeId !== null) return;
    activeId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    orbiting = false;
    overlay.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (e.pointerId !== activeId) return;
    e.preventDefault();
    if (!orbiting) {
      // Still a tap: a finger always drifts a little.
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved <= TAP_MAX_MOVE_PX) return;
      // The drag starts at the edge of the allowance: no jump, and a flick
      // that arrives as one big move still turns the view.
      orbiting = true;
      lastX = down.x + (e.clientX - down.x) * (TAP_MAX_MOVE_PX / moved);
      lastY = down.y + (e.clientY - down.y) * (TAP_MAX_MOVE_PX / moved);
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    onOrbitDelta?.(dx * ORBIT_SENSITIVITY, dy * ORBIT_SENSITIVITY);
  }

  function onPointerEnd(e) {
    if (e.pointerId !== activeId) return;
    activeId = null;
    const start = down;
    down = null;
    if (e.type !== 'pointerup' || !start || orbiting) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_MAX_MOVE_PX) return;
    if (performance.now() - start.t > TAP_MAX_MS) return;
    forwardTap(e);
  }

  overlay.style.pointerEvents = 'auto';
  overlay.addEventListener('pointerdown', onPointerDown);
  overlay.addEventListener('pointermove', onPointerMove);
  overlay.addEventListener('pointerup', onPointerEnd);
  overlay.addEventListener('pointercancel', onPointerEnd);
  FORWARDED.forEach((type) => overlay.addEventListener(type, forwardNonTouch, type === 'wheel' ? { passive: false } : undefined));

  // Only show the overlay on touch-capable devices
  const touchCapable =
    (navigator.maxTouchPoints ?? 0) > 0 ||
    (window.matchMedia?.('(pointer: coarse)').matches ?? false);

  if (!touchCapable) {
    overlay.style.display = 'none';
  }

  return {
    /** Expose for symmetry — movement vector comes from touch-stick.js */
    getVector() {
      return { x: 0, z: 0 };
    },
    dispose() {
      overlay.removeEventListener('pointerdown', onPointerDown);
      overlay.removeEventListener('pointermove', onPointerMove);
      overlay.removeEventListener('pointerup', onPointerEnd);
      overlay.removeEventListener('pointercancel', onPointerEnd);
      FORWARDED.forEach((type) => overlay.removeEventListener(type, forwardNonTouch));
      overlay.remove();
    },
  };
}
