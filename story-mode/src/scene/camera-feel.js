/**
 * Shared Story Mode camera feel: exponential damping, heading-follow opt-out,
 * and drag-to-orbit. Garden, Village and outer zones all use these helpers so
 * a 30 fps phone and a 144 Hz desktop ease at the same real-world speed.
 */

export const CAMERA_ORBIT_SLOP = 10;
export const JOYSTICK_ZONE = 0.4;

/** Frame-rate independent ease: 1 - exp(-k * dt). */
export function dampFactor(stiffness, dt) {
  return 1 - Math.exp(-stiffness * Math.max(0, dt));
}

/**
 * Convert a 60 Hz lerp factor (legacy garden camera) to exponential stiffness
 * so the same fraction of the remaining gap is covered in 1/60 s.
 */
export function stiffnessFromHz60(lerpPerFrame) {
  const s = Math.min(0.999999, Math.max(0, lerpPerFrame));
  return -Math.log(1 - s) * 60;
}

/**
 * Heading follow is on unless the player asked for reduced motion or the page
 * has ?camera=fixed (the old fixed-yaw camera, for comparison and comfort).
 */
export function headingFollowWanted(env = globalThis) {
  try {
    if (env.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
    const search = env.location?.search ?? '';
    if (new URLSearchParams(search).get('camera') === 'fixed') return false;
  } catch { /* no window: tests */ }
  return true;
}

/**
 * Horizontal drag orbits a follow camera. A full-width drag is half a turn,
 * matching the Village. Touch on the left 40% is left for the joystick.
 * Returns a dispose function.
 */
export function bindFollowOrbit(element, {
  orbit,
  isEnabled = () => true,
  skipTouchLeft = true,
} = {}) {
  if (!element?.addEventListener || typeof orbit !== 'function') return () => {};

  let pointer = null;

  const samePointer = (start, ev) => ev.pointerId == null || start.id == null || ev.pointerId === start.id;

  const onPointerDown = (ev) => {
    if (!isEnabled()) return;
    if (pointer && pointer.id !== ev.pointerId) return;
    if (skipTouchLeft && ev.pointerType === 'touch' && ev.clientX < (globalThis.innerWidth ?? 0) * JOYSTICK_ZONE) {
      return;
    }
    pointer = {
      x: ev.clientX,
      y: ev.clientY,
      lastX: ev.clientX,
      orbiting: false,
      id: ev.pointerId,
    };
  };

  const onPointerMove = (ev) => {
    const start = pointer;
    if (!start || !isEnabled() || !samePointer(start, ev)) return;
    if (ev.pointerType === 'mouse' && !(ev.buttons & 1)) return;
    if (!start.orbiting) {
      if (Math.abs(ev.clientX - start.x) <= CAMERA_ORBIT_SLOP) return;
      start.orbiting = true;
      start.lastX = ev.clientX;
      try { element.setPointerCapture?.(ev.pointerId); } catch { /* synthetic pointers */ }
      return;
    }
    const width = element.getBoundingClientRect?.().width || 1;
    const dx = ev.clientX - start.lastX;
    start.lastX = ev.clientX;
    orbit(-(dx / width) * Math.PI);
  };

  const onPointerUp = (ev) => {
    if (pointer && !samePointer(pointer, ev ?? {})) return;
    pointer = null;
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerUp);

  return () => {
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerUp);
    pointer = null;
  };
}

/** Zone instance hooks the game layer already uses for the Village camera. */
export function zoneFollowCameraApi(followCamera) {
  return {
    getCameraAzimuth: () => followCamera.getAzimuth?.() ?? 0,
    getCameraInputAzimuth: (moving, dir) => followCamera.getInputAzimuth?.(moving, dir) ?? followCamera.getAzimuth?.() ?? 0,
    orbitCamera: (delta) => followCamera.orbit?.(delta),
    setCameraOrbitEnabled: (on) => followCamera.setOrbitEnabled?.(on),
    setCameraHeadingFollow: (on) => followCamera.setHeadingFollow?.(on),
  };
}
