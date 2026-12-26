/**
 * Camera tuning test suites registered with the reusable UI Test Harness.
 *
 * 1. Village Follow Camera (`follow-camera.js`: yawGain, yawRateMax, yawAccel, recenterWait)
 * 2. Zone Camera (`zone-camera.js`: fixed, polished-fixed, manual-orbit, soft-nudge, heading-follow)
 */
import { FOLLOW_DEFAULTS } from '../scene/village/follow-camera.js';
import {
  ZONE_CAMERA_DEFAULTS,
  ZONE_CAMERA_MODES,
  setGlobalZoneCameraOverride,
  getGlobalZoneCameraOverride,
  clearGlobalZoneCameraOverride,
} from '../scene/zones/zone-camera.js';

const DEG = Math.PI / 180;
const round1 = (n) => Math.round(n * 10) / 10;

function getActiveZone(ctx) {
  return ctx?.zoneManager?.activeZoneInstance ?? null;
}

function getActiveZoneId(ctx) {
  return ctx?.zoneManager?.activeZoneId ?? 'unknown';
}

function getVillageRig(ctx) {
  if (getActiveZoneId(ctx) !== 'village') return null;
  return getActiveZone(ctx)?.getCameraRig?.() ?? null;
}

function getZoneRig(ctx) {
  const id = getActiveZoneId(ctx);
  if (id === 'village' || id === 'player_plot') return null;
  return getActiveZone(ctx)?.getCameraRig?.() ?? null;
}

async function jumpToZone(ctx, zoneId) {
  const zm = ctx?.zoneManager;
  if (!zm) return;
  if (zm.activeZoneId === zoneId) return;
  // Bypass progression gates & seamless redirects during dev test harness jumps
  await zm.transitionTo(zoneId, null, { redirect: false, bypassGate: true });
}

export function createVillageCameraSuite() {
  // Keep desired values locally so controls stay responsive even before entering Village
  const state = {
    yawGain: FOLLOW_DEFAULTS.yawGain,
    yawRateMaxDeg: round1(FOLLOW_DEFAULTS.yawRateMax / DEG),
    yawAccelDeg: round1(FOLLOW_DEFAULTS.yawAccel / DEG),
    recenterWait: FOLLOW_DEFAULTS.recenterWait,
    recenterMaxErrorDeg: round1(FOLLOW_DEFAULTS.recenterMaxError / DEG),
    headingFollow: FOLLOW_DEFAULTS.headingFollow,
  };

  function applyToRig(ctx) {
    const rig = getVillageRig(ctx);
    if (!rig?.config) return;
    rig.config.yawGain = state.yawGain;
    rig.config.yawRateMax = state.yawRateMaxDeg * DEG;
    rig.config.yawAccel = state.yawAccelDeg * DEG;
    rig.config.recenterWait = state.recenterWait;
    rig.config.recenterMaxError = state.recenterMaxErrorDeg * DEG;
    rig.setHeadingFollow?.(state.headingFollow);
  }

  function applyPreset(ctx, next) {
    Object.assign(state, next);
    applyToRig(ctx);
  }

  return {
    id: 'village-follow-camera',
    title: 'Village Follow Camera',
    description: 'Live-tune yawGain, yawRateMax, and yawAccel while walking in Village.',
    actions: [
      {
        id: 'jump-village',
        label: 'Jump to Village',
        run: async (ctx) => {
          await jumpToZone(ctx, 'village');
          applyToRig(ctx);
        },
      },
      {
        id: 'reset-yaw',
        label: 'Center Yaw',
        run: (ctx) => {
          const rig = getVillageRig(ctx);
          const pos = getActiveZone(ctx)?.getPlayerPosition?.();
          if (rig && pos) rig.snap(pos, { resetYaw: true });
        },
      },
      {
        id: 'reset-defaults',
        label: 'Reset Defaults',
        run: (ctx) => applyPreset(ctx, {
          yawGain: FOLLOW_DEFAULTS.yawGain,
          yawRateMaxDeg: round1(FOLLOW_DEFAULTS.yawRateMax / DEG),
          yawAccelDeg: round1(FOLLOW_DEFAULTS.yawAccel / DEG),
          recenterWait: FOLLOW_DEFAULTS.recenterWait,
          recenterMaxErrorDeg: round1(FOLLOW_DEFAULTS.recenterMaxError / DEG),
          headingFollow: FOLLOW_DEFAULTS.headingFollow,
        }),
      },
    ],
    presets: [
      {
        id: 'baseline',
        label: 'Baseline',
        hint: '2.5 / 90°/s / 240°/s²',
        apply: (ctx) => applyPreset(ctx, { yawGain: 2.5, yawRateMaxDeg: 90, yawAccelDeg: 240 }),
      },
      {
        id: 'relaxed',
        label: 'A: Relaxed',
        hint: '1.6 / 55°/s / 140°/s²',
        apply: (ctx) => applyPreset(ctx, { yawGain: 1.6, yawRateMaxDeg: 55, yawAccelDeg: 140 }),
      },
      {
        id: 'balanced',
        label: 'B: Balanced',
        hint: '2.0 / 70°/s / 180°/s²',
        apply: (ctx) => applyPreset(ctx, { yawGain: 2.0, yawRateMaxDeg: 70, yawAccelDeg: 180 }),
      },
      {
        id: 'snappy',
        label: 'C: Snappy',
        hint: '3.2 / 115°/s / 320°/s²',
        apply: (ctx) => applyPreset(ctx, { yawGain: 3.2, yawRateMaxDeg: 115, yawAccelDeg: 320 }),
      },
    ],
    controls: [
      {
        id: 'headingFollow',
        label: 'Heading Follow',
        type: 'toggle',
        get: (ctx) => {
          const rig = getVillageRig(ctx);
          return rig ? rig.config.headingFollow : state.headingFollow;
        },
        set: (v, ctx) => { state.headingFollow = Boolean(v); applyToRig(ctx); },
      },
      {
        id: 'yawGain',
        label: 'yawGain',
        type: 'range',
        min: 0.5,
        max: 5.0,
        step: 0.1,
        unit: ' /s',
        get: (ctx) => {
          const rig = getVillageRig(ctx);
          return rig ? round1(rig.config.yawGain) : state.yawGain;
        },
        set: (v, ctx) => { state.yawGain = v; applyToRig(ctx); },
      },
      {
        id: 'yawRateMaxDeg',
        label: 'yawRateMax',
        type: 'range',
        min: 25,
        max: 180,
        step: 5,
        unit: '°/s',
        get: (ctx) => {
          const rig = getVillageRig(ctx);
          return rig ? round1(rig.config.yawRateMax / DEG) : state.yawRateMaxDeg;
        },
        set: (v, ctx) => { state.yawRateMaxDeg = v; applyToRig(ctx); },
      },
      {
        id: 'yawAccelDeg',
        label: 'yawAccel',
        type: 'range',
        min: 60,
        max: 480,
        step: 10,
        unit: '°/s²',
        get: (ctx) => {
          const rig = getVillageRig(ctx);
          return rig ? round1(rig.config.yawAccel / DEG) : state.yawAccelDeg;
        },
        set: (v, ctx) => { state.yawAccelDeg = v; applyToRig(ctx); },
      },
      {
        id: 'recenterWait',
        label: 'recenterWait',
        type: 'range',
        min: 0,
        max: 4.0,
        step: 0.05,
        unit: ' s',
        get: (ctx) => {
          const rig = getVillageRig(ctx);
          return rig ? Math.round(rig.config.recenterWait * 100) / 100 : state.recenterWait;
        },
        set: (v, ctx) => { state.recenterWait = v; applyToRig(ctx); },
      },
      {
        id: 'recenterMaxErrorDeg',
        label: 'recenterMaxError',
        type: 'range',
        min: 60,
        max: 175,
        step: 5,
        unit: '°',
        get: (ctx) => {
          const rig = getVillageRig(ctx);
          return rig ? round1(rig.config.recenterMaxError / DEG) : state.recenterMaxErrorDeg;
        },
        set: (v, ctx) => { state.recenterMaxErrorDeg = v; applyToRig(ctx); },
      },
    ],
    telemetry: (ctx) => {
      const zoneId = getActiveZoneId(ctx);
      const rig = getVillageRig(ctx);
      if (!rig) {
        return { zone: zoneId, status: 'Click Jump to Village' };
      }
      const vel = rig.getVelocity?.() ?? { x: 0, z: 0 };
      const speed = Math.hypot(vel.x, vel.z);
      return {
        zone: zoneId,
        yaw: `${round1(rig.getAzimuth() / DEG)}°`,
        yawRate: `${round1(rig.getYawRate() / DEG)}°/s`,
        speed: `${speed.toFixed(1)} m/s`,
        follow: rig.isFollowing() ? 'active' : 'settled',
      };
    },
    steps: [
      { id: 'v-90deg', label: '90° street turn', hint: 'Walk east/west 3s — rate & ease smooth?' },
      { id: 'v-weave', label: 'S-curve weaving', hint: 'Alternate left/right — comfortable or dizzy?' },
      { id: 'v-toward', label: 'Walk toward camera', hint: 'Walk south — stays calm, no spin?' },
      { id: 'v-orbit', label: 'Manual orbit handoff', hint: 'Drag or Z/X, then walk — wait feel right?' },
    ],
  };
}

export function createZoneCameraSuite() {
  function currentCfg(ctx) {
    const rig = getZoneRig(ctx);
    if (rig) return rig.getConfig();
    const ov = getGlobalZoneCameraOverride();
    return {
      ...ZONE_CAMERA_DEFAULTS,
      ...ov,
      baseOffset: { ...ZONE_CAMERA_DEFAULTS.baseOffset, ...(ov.baseOffset ?? {}) },
    };
  }

  function patchZone(patch) {
    setGlobalZoneCameraOverride(patch);
  }

  return {
    id: 'zone-camera',
    title: 'Zone Camera (Static Zones)',
    description: 'Compare camera modes across outer dioramas and Cottage Interior.',
    actions: [
      { id: 'z-meadow', label: 'Meadow', run: (ctx) => jumpToZone(ctx, 'meadow') },
      { id: 'z-market', label: 'Market', run: (ctx) => jumpToZone(ctx, 'market_square') },
      { id: 'z-river', label: 'Riverside', run: (ctx) => jumpToZone(ctx, 'riverside') },
      { id: 'z-forest', label: 'Forest', run: (ctx) => jumpToZone(ctx, 'forest_edge') },
      { id: 'z-greenhouse', label: 'Greenhouse', run: (ctx) => jumpToZone(ctx, 'greenhouse') },
      { id: 'z-festival', label: 'Festival', run: (ctx) => jumpToZone(ctx, 'festival_grounds') },
      { id: 'z-cottage', label: 'Cottage', run: (ctx) => jumpToZone(ctx, 'cottage_interior') },
      {
        id: 'z-reset-yaw',
        label: 'Center Yaw',
        run: (ctx) => getZoneRig(ctx)?.resetYaw?.(),
      },
      {
        id: 'z-reset',
        label: 'Reset All',
        run: () => clearGlobalZoneCameraOverride(),
      },
    ],
    presets: [
      {
        id: 'fixed',
        label: 'Fixed',
        hint: 'Current static-angle follow',
        apply: () => patchZone({ mode: 'fixed' }),
      },
      {
        id: 'polished-fixed',
        label: 'Polished Fixed',
        hint: 'Dead zone + speed look-ahead',
        apply: () => patchZone({ mode: 'polished-fixed', leadMax: 1.4, deadZone: 0.45 }),
      },
      {
        id: 'manual-orbit',
        label: 'Manual Orbit',
        hint: 'Z/X orbit, no auto-turn (Cottage clamped)',
        apply: () => patchZone({ mode: 'manual-orbit' }),
      },
      {
        id: 'soft-nudge',
        label: 'Soft Nudge',
        hint: 'Gentle ±20° yaw lean while walking',
        apply: () => patchZone({ mode: 'soft-nudge', nudgeMaxDeg: 20, nudgeRate: 2.2 }),
      },
      {
        id: 'heading-follow',
        label: 'Heading Follow',
        hint: 'Village-style auto yaw inside zone bounds',
        apply: () => patchZone({ mode: 'heading-follow', yawGain: 2.0, yawRateMax: 70 * DEG, yawAccel: 180 * DEG }),
      },
    ],
    controls: [
      {
        id: 'mode',
        label: 'Camera Mode',
        type: 'select',
        options: ZONE_CAMERA_MODES.map((m) => ({ value: m, label: m })),
        get: (ctx) => currentCfg(ctx).mode,
        set: (v) => patchZone({ mode: v }),
      },
      {
        id: 'offsetY',
        label: 'Height (offset.y)',
        type: 'range',
        min: 4.0,
        max: 14.0,
        step: 0.2,
        unit: ' m',
        get: (ctx) => round1(currentCfg(ctx).baseOffset.y),
        set: (v, ctx) => patchZone({ baseOffset: { ...currentCfg(ctx).baseOffset, y: v } }),
      },
      {
        id: 'offsetZ',
        label: 'Distance (offset.z)',
        type: 'range',
        min: 5.0,
        max: 16.0,
        step: 0.2,
        unit: ' m',
        get: (ctx) => round1(currentCfg(ctx).baseOffset.z),
        set: (v, ctx) => patchZone({ baseOffset: { ...currentCfg(ctx).baseOffset, z: v } }),
      },
      {
        id: 'stiffness',
        label: 'Follow Stiffness',
        type: 'range',
        min: 2.0,
        max: 12.0,
        step: 0.5,
        unit: ' /s',
        get: (ctx) => round1(currentCfg(ctx).stiffness),
        set: (v) => patchZone({ stiffness: v }),
      },
      {
        id: 'nudgeMaxDeg',
        label: 'Soft-Nudge Max',
        type: 'range',
        min: 5,
        max: 45,
        step: 1,
        unit: '°',
        get: (ctx) => round1(currentCfg(ctx).nudgeMaxDeg),
        set: (v) => patchZone({ nudgeMaxDeg: v }),
      },
      {
        id: 'leadMax',
        label: 'Polished Lead Max',
        type: 'range',
        min: 0,
        max: 3.0,
        step: 0.1,
        unit: ' m',
        get: (ctx) => round1(currentCfg(ctx).leadMax),
        set: (v) => patchZone({ leadMax: v }),
      },
      {
        id: 'yawGain',
        label: 'Heading yawGain',
        type: 'range',
        min: 0.5,
        max: 4.5,
        step: 0.1,
        unit: ' /s',
        get: (ctx) => round1(currentCfg(ctx).yawGain),
        set: (v) => patchZone({ yawGain: v }),
      },
    ],
    telemetry: (ctx) => {
      const zoneId = getActiveZoneId(ctx);
      const rig = getZoneRig(ctx);
      if (!rig) {
        return { zone: zoneId, status: 'Jump to an outer zone' };
      }
      const t = rig.getTelemetry();
      return {
        zone: zoneId,
        mode: t.mode,
        yaw: `${t.yawDeg}°`,
        speed: `${t.speed} m/s`,
        target: `${t.targetX}, ${t.targetZ}`,
        offset: `y${t.offsetY} z${t.offsetZ}`,
      };
    },
    steps: [
      { id: 'z-framing', label: 'Outdoor diorama framing', hint: 'Check Meadow / Market angle & height' },
      { id: 'z-edges', label: 'Edge clamp & walk feel', hint: 'Walk to borders — smooth stop & readable NPCs?' },
      { id: 'z-yaw', label: 'Orbit / yaw mode feel', hint: 'Try Manual Orbit (Z/X), Soft Nudge, Heading Follow' },
      { id: 'z-cottage', label: 'Cottage wall safety', hint: 'Jump to Cottage — verify walls never clip view' },
    ],
  };
}

export function createCameraTestSuites() {
  return [createVillageCameraSuite(), createZoneCameraSuite()];
}
