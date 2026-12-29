/**
 * Camera Controller — orbit + pinch-zoom for mobile, preset poses.
 *
 * Pose and follow easing use the shared exponential damp (1 - exp(-k * dt)),
 * converted from the old 60 Hz lerp factors so the garden still settles at
 * the same pace on a 60 Hz display and no longer races on 120/144 Hz.
 */
import * as THREE from 'three';
import { dampFactor, stiffnessFromHz60 } from './camera-feel.js';

const POSES = {
  overview: { position: [0, 3.45, 5.35], target: [0, 0.44, -0.18] },
  closeup:  { position: [0, 2.15, 3.55], target: [0, 0.36, -0.16] },
  side:     { position: [3.7, 2.65, 3.5], target: [0.15, 0.4, -0.14] },
  birds:    { position: [0, 6.5, 2.2], target: [0, 0.1, -0.15] },
};

export const GARDEN_ZOOM = Object.freeze({
  min: 4.4,
  max: 11.5,
  wheel: 0.01,
  pinch: 0.02,
});

const POSE_LERP_60 = 0.1;
const FOLLOW_LERP_60 = 0.12;
export const GARDEN_POSE_STIFFNESS = stiffnessFromHz60(POSE_LERP_60);
export const GARDEN_FOLLOW_STIFFNESS = stiffnessFromHz60(FOLLOW_LERP_60);

function followStiffnessFromOption(strength) {
  if (!Number.isFinite(strength)) return GARDEN_FOLLOW_STIFFNESS;
  if (strength > 0 && strength < 1) return stiffnessFromHz60(strength);
  return strength;
}

export function createCameraController(camera, domElement) {
  const target = new THREE.Vector3(0, 0.44, -0.18);
  const followTarget = new THREE.Vector3(0, 0.44, -0.18);
  const disposers = [];
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let theta = 0;
  let phi = 1.08;
  let radius = 6.55;
  let targetPose = null;
  let followStiffness = GARDEN_FOLLOW_STIFFNESS;
  let followEnabled = false;
  // The canvas is shared with the other zones: while one of them is on screen
  // its drags, wheel and pinches must not move the hidden garden view.
  let inputGate = null;
  const acceptsInput = () => !inputGate || Boolean(inputGate());

  function updateOrbit() {
    camera.position.set(
      target.x + radius * Math.sin(phi) * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * Math.sin(phi) * Math.cos(theta)
    );
    camera.lookAt(target);
  }

  function listen(type, handler, options) {
    domElement.addEventListener(type, handler, options);
    disposers.push(() => domElement.removeEventListener(type, handler, options));
  }

  // Touch/mouse orbit
  // For touch events, only start orbit if touch is in the right 60% of the screen.
  // This leaves the left 40% free for the virtual joystick.
  const onPointerDown = (e) => {
    if (!acceptsInput()) return;
    if (e.pointerType === 'touch' && e.isPrimary) {
      if (e.clientX < window.innerWidth * 0.4) return;
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (e.pointerType === 'mouse' && e.button === 0) {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  };
  listen('pointerdown', onPointerDown);

  const onPointerMove = (e) => {
    if (!isDragging) return;
    if (!acceptsInput()) { isDragging = false; return; }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    theta -= dx * 0.005;
    phi = Math.max(0.48, Math.min(1.34, phi - dy * 0.005));
    targetPose = null;
    updateOrbit();
  };
  listen('pointermove', onPointerMove);

  const stopDragging = () => { isDragging = false; };
  listen('pointerup', stopDragging);
  listen('pointercancel', stopDragging);

  // Pinch zoom
  let pinchDist = 0;
  const onTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDist = Math.sqrt(dx * dx + dy * dy);
    }
  };
  listen('touchstart', onTouchStart, { passive: true });

  const onTouchMove = (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const delta = pinchDist - dist;
      pinchDist = dist;
      if (!acceptsInput()) return;
      radius = Math.max(GARDEN_ZOOM.min, Math.min(GARDEN_ZOOM.max, radius + delta * GARDEN_ZOOM.pinch));
      targetPose = null;
      updateOrbit();
    }
  };
  listen('touchmove', onTouchMove, { passive: true });

  // Mouse wheel zoom
  const onWheel = (e) => {
    e.preventDefault();
    if (!acceptsInput()) return;
    radius = Math.max(GARDEN_ZOOM.min, Math.min(GARDEN_ZOOM.max, radius + e.deltaY * GARDEN_ZOOM.wheel));
    targetPose = null;
    updateOrbit();
  };
  listen('wheel', onWheel, { passive: false });

  updateOrbit();

  return {
    // Horizontal orbit angle. Movement input is rotated by this so "up" walks
    // the way the camera faces (camera-relative), not fixed world-north.
    getAzimuth() {
      return theta;
    },
    setPose(poseName) {
      const pose = POSES[poseName];
      if (!pose) return;
      targetPose = {
        position: new THREE.Vector3(...pose.position),
        target: new THREE.Vector3(...pose.target),
      };
    },
    setFollowTarget(nextTarget, options = {}) {
      if (!nextTarget) return;
      followTarget.copy(nextTarget);
      if (typeof options.strength === 'number') {
        followStiffness = followStiffnessFromOption(options.strength);
      }
      followEnabled = options.enabled ?? true;
    },
    clearFollowTarget() {
      followEnabled = false;
    },
    update(dt = 1 / 60) {
      const step = Math.max(0, dt);
      if (targetPose) {
        const k = dampFactor(GARDEN_POSE_STIFFNESS, step);
        camera.position.lerp(targetPose.position, k);
        target.lerp(targetPose.target, k);
        camera.lookAt(target);

        if (camera.position.distanceTo(targetPose.position) < 0.01) {
          targetPose = null;
        }
      } else if (followEnabled) {
        target.lerp(followTarget, dampFactor(followStiffness, step));
        updateOrbit();
      }
    },
    applyOrbitDelta(dTheta, dPhi) {
      theta -= dTheta;
      phi = Math.max(0.48, Math.min(1.34, phi - dPhi));
      targetPose = null;
      updateOrbit();
    },
    /** Manual yaw orbit (Z / X), radians. Positive turns the view left, matching the Village. */
    orbitCamera(delta) {
      if (!Number.isFinite(delta) || delta === 0) return;
      theta += delta;
      targetPose = null;
      updateOrbit();
    },
    /** `gate()` false = ignore pointer, wheel and pinch input. Null clears it. */
    setInputGate(gate) { inputGate = typeof gate === 'function' ? gate : null; },
    getTarget() { return target; },
    dispose() {
      disposers.forEach((dispose) => dispose());
      disposers.length = 0;
      isDragging = false;
    },
  };
}
