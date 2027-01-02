/**
 * Village V0: one walkable graybox village built from village-placements.json.
 *
 * Zone contract (ZoneManager): { scene, camera, update, render, setSpawnPoint,
 * setSeason, setPlayerPosition/setPlayerState, getPlayerPosition,
 * registerInteractables, dispose } plus village extras: pickGround, planPathTo,
 * getMovementVector (tap-to-move), getCameraAzimuth.
 *
 * Game-layer interface (matches garden-os #77's village-trigger-adapter.js):
 *   onTrigger(listener) -> unsubscribe()   listener(phase, { id, type, prompt?, target?, exit? })
 *   registerInteractables([{ id, type, prompt }])
 *   getPlayerPose() -> { x, z, facingY }
 *   setPlayerPose({ x, z, facingY })        snaps player + camera, no fade, no stale trigger events:
 *                                           triggers are re-seeded silently, so a listener bound
 *                                           before or after the snap must read getInsideTriggers()
 *                                           to learn which triggers the new pose is inside
 *   getInsideTriggers() -> [{ id, type, ... }]   triggers the player is inside now, in enter order
 *
 * Draw-call shape: one InstancedMesh per graybox asset part (plot and street
 * signs are the merged village-signs mesh instead), one road mesh,
 * one sidewalk mesh, one ground, one sky, one merged props_set1 mesh, the
 * treeline variants, one merged town-dressing mesh (the Neighborhood houses
 * and forage props) and the player rig. Nothing here opens UI.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getVillageLayout } from './village-layout.js';
import { buildTownDressing, villageTownZoneDef } from '../props/town-props.js';
import { TOWN_STREET, TOWN_STREET_DRESSING } from '../town-street.js';
import { getQuestSitesForZone } from '../../data/quest-sites.js';
import { buildVillageSigns } from './village-signs.js';
import { makeQuestSiteMesh } from '../zones/zone-interactables.js';
import { createTriggerTracker } from './village-triggers.js';
import { createFollowRig, dampFactor, resolveFollowFrame, segmentHitsOrientedBox, treeInViewCorridor } from './follow-camera.js';
import { headingFollowWanted as headingFollowWantedShared } from '../camera-feel.js';
import { buildWalkGrid, findPath, createPathWalker, hasLineOfSight } from '../../game/village-path.js';
import { cameraSideOf, standBesideBlocker } from '../../game/walk-autopilot.js';
import { PLAYER_RADIUS, circleIntersectsRect } from '../../engine/simulation-core.js';
import { createWalkTargetRing } from './walk-target-ring.js';
import { resolveArtQuality, getArtQualityPreset } from '../yard-art/art-quality.js';
import { resizeShadowMap } from '../yard-art/art-quality-governor.js';
import { YARD_PALETTE, YARD_LIGHT } from '../yard-art/yard-palette.js';
import { createSkyMaterial, paintSkyGradient } from '../yard-art/yard-sky.js';
import { TREE_VARIANTS, buildTreeGeometry, instancePlacements } from '../yard-art/yard-foliage.js';
import { makeRng } from '../yard-art/yard-layout.js';
import { propKitGeometriesFromGltf, mergePropPlacements, propKitBounds } from '../yard-art/prop-kit.js';
import { createPlayerCharacter } from '../player-character.js';
import { mountStoryNeighbours, mountVillageResidents } from './village-residents-view.js';
import { buildWorldMovement, createSeamTracker, createWorldStreamer } from '../world/world-streamer.js';
import {
  compostBinGeometry,
  createVillageKitMaterial,
  hedgeGeometry,
  houseRoofGeometry,
  houseWallsGeometry,
  lotEdgingGeometry,
  lotSoilGeometry,
  marketStandGeometry,
  seedBoxGeometry,
  shedRoofGeometry,
  shedWallsGeometry,
  shopRoofGeometry,
  shopWallsGeometry,
} from './village-kit.js';

// Wide-viewport vertical FOV policy lives in follow-camera.js (verticalFovForAspect).
// Narrow aspects use resolveFollowFrame instead of opening the vertical FOV.

const PROPS_SET1_URL = new URL('../../../assets/art/yard/props_set1.glb', import.meta.url).href;
const PROPS_SET1_ATLAS_URL = new URL('../../../assets/art/yard/props_set1_atlas.webp', import.meta.url).href;

/** Graybox palette (sRGB hex), warm and desaturated so the painted art pass can replace it piece by piece. */
const GRAY = {
  wall: [0xe9dcc4, 0xdfd0b4, 0xe6d6c6, 0xd8cdb8],
  roof: [0x9a5b45, 0x7d6a5c, 0x8a5040, 0x6e6458],
  shopWall: 0xd9c6a0,
  shopRoof: 0x5f7a6a,
  shed: 0x98653a,
  stand: 0xb98a55,
  canopy: 0xd6a648,
  compost: 0x6b4b30,
  seedBox: 0xa9794a,
  sign: 0xc8b48c,
  pole: 0x5a5148,
  hedge: 0x3f6b35,
  edging: 0x98653a,
  soil: 0x6b4b30,
  road: 0x7c7a76,
  sidewalk: 0xc3b8a4,
  trail: 0xa58a66,
};

/** Unit graybox parts per asset. Each part becomes one InstancedMesh; scale comes from the footprint. */
function unitBox() {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}
function unitGable() {
  // triangular prism, ridge along local x, base 1x1 at y 0, apex at y 1
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0); shape.lineTo(0.5, 0); shape.lineTo(0, 1); shape.lineTo(-0.5, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  g.rotateY(Math.PI / 2); // ridge along x
  return g.toNonIndexed();
}
function signGeometry(w = 0.5) {
  const post = new THREE.BoxGeometry(0.08, 0.9, 0.08); post.translate(0, 0.45, 0);
  const board = new THREE.BoxGeometry(w, 0.32, 0.04); board.translate(0, 0.86, 0.05);
  return mergeGeometries([post.toNonIndexed(), board.toNonIndexed()]);
}
function streetSignGeometry() {
  const pole = new THREE.CylinderGeometry(0.04, 0.05, 2.5, 6); pole.translate(0, 1.25, 0);
  const a = new THREE.BoxGeometry(0.9, 0.18, 0.03); a.translate(0.35, 2.32, 0);
  const b = new THREE.BoxGeometry(0.03, 0.18, 0.9); b.translate(0, 2.1, 0.35);
  return mergeGeometries([pole.toNonIndexed(), a.toNonIndexed(), b.toNonIndexed()]);
}
function edgingGeometry(w, d, t = 0.14, h = 0.16) {
  const parts = [];
  const add = (sx, sz, x, z) => { const g = new THREE.BoxGeometry(sx, h, sz); g.translate(x, h / 2, z); parts.push(g.toNonIndexed()); };
  add(w, t, 0, -d / 2 + t / 2); add(w, t, 0, d / 2 - t / 2);
  add(t, d - 2 * t, -w / 2 + t / 2, 0); add(t, d - 2 * t, w / 2 - t / 2, 0);
  return mergeGeometries(parts);
}

/**
 * Seamless walking: the dirt trail that carries a street across a seam
 * corridor. Village side to a few metres into the chunk, on the corridor line.
 */
export function seamTrailPoints(seam, bounds) {
  if (seam.axis === 'x') {
    const dir = Math.abs(seam.at - bounds.maxX) < 1e-6 ? 1 : -1;
    return [[seam.at - dir * 3.6, seam.center + 0.15], [seam.at, seam.center], [seam.at + dir * 7, seam.center + 0.4]];
  }
  const dir = Math.abs(seam.at - bounds.maxZ) < 1e-6 ? 1 : -1;
  return [[seam.center + 0.15, seam.at - dir * 3.6], [seam.center, seam.at], [seam.center + 0.4, seam.at + dir * 7]];
}

/** A rail fence with a board, across a seam corridor (shown while the chunk behind it is locked). */
export function seamGateGeometry(seam, bounds) {
  const parts = [];
  const across = seam.axis === 'x';
  const dir = across
    ? (Math.abs(seam.at - bounds.maxX) < 1e-6 ? 1 : -1)
    : (Math.abs(seam.at - bounds.maxZ) < 1e-6 ? 1 : -1);
  const line = seam.at + dir * 0.15; // just past the walk bound, so the player never stands in it
  const half = seam.width / 2;
  const place = (g, along, y, depthOffset = 0) => {
    if (across) g.translate(line + depthOffset, y, along);
    else g.translate(along, y, line + depthOffset);
    parts.push(g.toNonIndexed());
  };
  for (const t of [-half, -half / 3, half / 3, half]) {
    place(new THREE.BoxGeometry(0.16, 1.15, 0.16), seam.center + t, 0.575);
  }
  for (const y of [0.45, 0.88]) {
    const g = across ? new THREE.BoxGeometry(0.07, 0.1, seam.width) : new THREE.BoxGeometry(seam.width, 0.1, 0.07);
    place(g, seam.center, y);
  }
  const board = across ? new THREE.BoxGeometry(0.05, 0.42, 1.1) : new THREE.BoxGeometry(1.1, 0.42, 0.05);
  place(board, seam.center, 1.32, -dir * 0.06);
  const post = new THREE.BoxGeometry(0.08, 0.5, 0.08);
  place(post, seam.center, 1.0, -dir * 0.06);
  const merged = mergeGeometries(parts);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Per-asset parts: geometry factory + how to scale/colour each instance.
 * `size(e)` returns [sx, sy, sz] in metres for unit geometry (null = authored size).
 */
const ASSET_PARTS = {
  house_graybox: [0, 1, 2].flatMap((variant) => ([
    { part: `walls-${variant}`, geo: () => houseWallsGeometry(variant), size: () => null, color: () => 0xffffff, vertexColors: true, cut: true, pick: (_e, i) => i % 3 === variant },
    { part: `roof-${variant}`, geo: () => houseRoofGeometry(variant), size: () => null, y: 3.12, color: () => 0xffffff, vertexColors: true, cut: true, roof: true, pick: (_e, i) => i % 3 === variant },
  ])),
  shop_graybox: [
    { part: 'walls', geo: shopWallsGeometry, size: () => null, color: () => 0xffffff, vertexColors: true, cut: true },
    { part: 'roof', geo: shopRoofGeometry, size: () => null, y: 3.52, color: () => 0xffffff, vertexColors: true, cut: true, roof: true },
  ],
  shed_graybox: [
    { part: 'walls', geo: shedWallsGeometry, size: () => null, color: () => 0xffffff, vertexColors: true, cut: true },
    { part: 'roof', geo: shedRoofGeometry, size: () => null, y: 2.1, color: () => 0xffffff, vertexColors: true, cut: true, roof: true },
  ],
  market_stand_graybox: [
    { part: 'stand', geo: marketStandGeometry, size: () => null, color: () => 0xffffff, vertexColors: true },
  ],
  compost_bin_graybox: [{ part: 'bin', geo: compostBinGeometry, size: () => null, color: () => 0xffffff, vertexColors: true }],
  seed_box_graybox: [{ part: 'box', geo: seedBoxGeometry, size: () => null, color: () => 0xffffff, vertexColors: true }],
  hedge_graybox: [{ part: 'hedge', geo: hedgeGeometry, size: (e) => [e.footprint.w, 1.0, e.footprint.d], color: () => 0xffffff, vertexColors: true }],
  plot_sign_blank: [{ part: 'sign', geo: () => signGeometry(), size: () => null, color: () => GRAY.sign }],
  street_sign: [{ part: 'sign', geo: streetSignGeometry, size: () => null, color: () => GRAY.pole }],
  lot_graybox: [
    { part: 'edging', geo: lotEdgingGeometry, size: () => null, color: () => 0xffffff, vertexColors: true },
    { part: 'soil', geo: lotSoilGeometry, size: () => null, color: () => 0xffffff, vertexColors: true },
  ],
};

/** Ribbon mesh for polylines: one quad per segment plus a disc per vertex (fills joints). */
export function buildRibbonGeometry(paths, widthOf, y) {
  const parts = [];
  for (const path of paths) {
    const w = widthOf(path);
    if (!(w > 0)) continue;
    const pts = path.points;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const g = new THREE.PlaneGeometry(len, w);
      g.rotateX(-Math.PI / 2);
      g.rotateY(-Math.atan2(bz - az, bx - ax));
      g.translate((ax + bx) / 2, y, (az + bz) / 2);
      parts.push(g.toNonIndexed());
    }
    for (const [x, z] of pts) {
      const disc = new THREE.CircleGeometry(w / 2, 16);
      disc.rotateX(-Math.PI / 2);
      disc.translate(x, y, z);
      parts.push(disc.toNonIndexed());
    }
  }
  const merged = mergeGeometries(parts);
  merged.computeVertexNormals();
  return merged;
}

function colorHex(hex) { return new THREE.Color(hex); }

/**
 * Heading follow is on unless the player asked for reduced motion or the page
 * has ?camera=fixed (the old fixed-yaw camera, for comparison and comfort).
 */
export function headingFollowWanted(env = globalThis) {
  return headingFollowWantedShared(env);
}

export function createVillageScene({
  renderer = null,
  layout = getVillageLayout(),
  quality = resolveArtQuality(),
  profile = null,
  season = 'spring',
  overlayParent = typeof document !== 'undefined' ? document.body : null,
  loadProps = true,
  inputElement = renderer?.domElement ?? null,
  store = null,
  /**
   * Seamless walking (?seamless=1), or null: { chunks: getSeamlessChunks(),
   * buildChunk(zoneId, slot) -> chunk (chunk-adapter.js), canEnter(zoneId) -> boolean,
   * onCrossing({ from, to, position, initial }) }.
   */
  world = null,
} = {}) {
  const preset = getArtQualityPreset(quality.tier);
  let runtimeShadowMapSize = preset.shadowMapSize;
  let pal = YARD_PALETTE[season] ?? YARD_PALETTE.spring;
  let currentSeason = season;
  const worldChunks = Array.isArray(world?.chunks) ? world.chunks : [];
  const scene = new THREE.Scene();
  scene.name = 'village';
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.3, 400);
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const assetErrors = [];
  // Set first thing in dispose(): the props model can finish loading after the
  // player has already left the village.
  let disposed = false;

  // ---- lights + fog (yard palette and light rig; low tier = no shadows)
  scene.fog = new THREE.FogExp2(pal.horizon, YARD_LIGHT.fogDensity * 0.55);
  const hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, YARD_LIGHT.hemiIntensity);
  const ambient = new THREE.AmbientLight(pal.hemiSky, YARD_LIGHT.ambientIntensity);
  const sun = new THREE.DirectionalLight(pal.sun, YARD_LIGHT.sunIntensity);
  const fill = new THREE.DirectionalLight(pal.fill, YARD_LIGHT.fillIntensity);
  const rim = new THREE.DirectionalLight(pal.rim, YARD_LIGHT.rimIntensity);
  const sunDir = new THREE.Vector3(...YARD_LIGHT.sunDirection).normalize();
  const fillDir = new THREE.Vector3(...YARD_LIGHT.fillDirection).normalize();
  const rimDir = new THREE.Vector3(...YARD_LIGHT.rimDirection).normalize();
  sun.castShadow = preset.shadows;
  if (preset.shadows) {
    sun.shadow.mapSize.set(runtimeShadowMapSize, runtimeShadowMapSize);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 60 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    if ('intensity' in sun.shadow) sun.shadow.intensity = 0.82;
    sun.shadow.camera.updateProjectionMatrix();
  }
  scene.add(hemi, ambient, sun, sun.target, fill, fill.target, rim, rim.target);

  // ---- sky dome (painted gradient + cloud shader), one draw
  const skyRadius = 260;
  const skyGeo = track(new THREE.SphereGeometry(skyRadius, 48, 24));
  const skyMat = track(createSkyMaterial({ octaves: preset.skyOctaves }));
  paintSkyGradient(skyGeo, pal, skyRadius);
  skyMat.uniforms.uSunDir.value.copy(sunDir);
  skyMat.uniforms.uSunGlow.value.set(pal.sunGlow);
  skyMat.uniforms.uCloudLit.value.set(pal.cloudLit);
  skyMat.uniforms.uCloudShade.value.set(pal.cloudShade);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'village-sky';
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);

  // ---- ground: one plane (flat palette colour on the low tier)
  const b = layout.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const groundSize = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 120;
  const groundGeo = track(new THREE.PlaneGeometry(groundSize, groundSize, 1, 1));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = track(new THREE.MeshStandardMaterial({ color: pal.grassMid, roughness: 1, metalness: 0 }));
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.name = 'village-ground';
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = preset.shadows;
  scene.add(ground);

  // ---- roads + sidewalks: one merged mesh each
  const roadGeo = track(buildRibbonGeometry(layout.paths, (p) => p.width, 0.03));
  const walkGeo = track(buildRibbonGeometry(layout.paths, (p) => p.width + 2 * (p.sidewalkWidth ?? 0), 0.015));
  const roadMat = track(new THREE.MeshStandardMaterial({ color: GRAY.road, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const walkMat = track(new THREE.MeshStandardMaterial({ color: GRAY.sidewalk, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const road = new THREE.Mesh(roadGeo, roadMat); road.name = 'village-road'; road.receiveShadow = preset.shadows;
  const sidewalk = new THREE.Mesh(walkGeo, walkMat); sidewalk.name = 'village-sidewalk'; sidewalk.receiveShadow = preset.shadows;
  scene.add(sidewalk, road);

  // ---- graybox: one InstancedMesh per asset part
  const grayMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, flatShading: true }));
  const kitMat = track(createVillageKitMaterial());
  const byAsset = {};
  layout.entries.forEach((e) => { if (ASSET_PARTS[e.asset]) (byAsset[e.asset] ??= []).push(e); });
  const instanced = [];
  const cutaways = []; // { mesh, index, base matrix parts, box, cut }
  const dummy = new THREE.Object3D();
  for (const [asset, entries] of Object.entries(byAsset)) {
    // The blank plot and street signs are rebuilt, with their labels and the
    // gate posts, as one mesh in buildVillageSigns. Drawing the instances too
    // would add a second color pass and a shadow pass.
    if (asset === 'plot_sign_blank' || asset === 'street_sign') continue;
    for (const spec of ASSET_PARTS[asset]) {
      const picked = spec.pick ? entries.filter((e, i) => spec.pick(e, i)) : entries;
      if (!picked.length) continue;
      const geo = track(spec.edging ? edgingGeometry(picked[0].footprint.w, picked[0].footprint.d) : spec.geo());
      geo.computeBoundingBox();
      const authoredH = Math.max(0.001, (geo.boundingBox?.max.y ?? 1) - Math.min(0, geo.boundingBox?.min.y ?? 0));
      const mesh = new THREE.InstancedMesh(geo, spec.vertexColors ? kitMat : grayMat, picked.length);
      mesh.name = `village-${asset}-${spec.part}`;
      mesh.userData.villageEntries = picked; // instanceId -> layout entry (tap picking)
      mesh.castShadow = preset.shadows;
      mesh.receiveShadow = preset.shadows;
      picked.forEach((e, i) => {
        const size = spec.size(e);
        dummy.position.set(e.x, (spec.y ?? 0) + (spec.part === 'soil' ? 0.0 : 0), e.z);
        dummy.rotation.set(0, e.rotation ?? 0, 0);
        if (size) dummy.scale.set(size[0], size[1], size[2]); else dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, colorHex(spec.color(e, i)));
        if (spec.cut) {
          const height = size?.[1] ?? authoredH;
          cutaways.push({
            mesh, index: i, roof: Boolean(spec.roof), cut: 0,
            pos: dummy.position.clone(), rotY: e.rotation ?? 0, scale: dummy.scale.clone(),
            stubY: spec.roof ? 0.001 : (0.9 / height) * dummy.scale.y,
            box: { x: e.x, z: e.z, w: e.footprint.w + 0.4, d: e.footprint.d + 0.4, h: (spec.y ?? 0) + height, rotationY: e.rotation ?? 0 },
          });
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      instanced.push(mesh);
    }
  }

  // Neighborhood houses and forage props, one opaque mesh and one glass mesh.
  // South of the home plot, off the straight walk to the meadow seam.
  const townPick = [];
  buildTownDressing(TOWN_STREET_DRESSING, villageTownZoneDef(TOWN_STREET), {
    labels: false,
    merge: true,
  }).forEach((prop) => {
    scene.add(prop);
    prop.traverse((child) => { if (child.isMesh) townPick.push(child); });
  });
  const signs = buildVillageSigns(layout, { state: store?.getState?.() ?? null });
  signs.group.traverse((child) => {
    if (child.isMesh) {
      track(child.geometry);
      track(child.material);
      if (child.material?.map) track(child.material.map);
    }
  });
  scene.add(signs.group);

  // Notice board and the big oak, on the same street, so the town quests have a place to stand.
  getQuestSitesForZone('village').forEach((site) => scene.add(makeQuestSiteMesh(site)));
  const townHouses = layout.entries.filter((entry) => entry.asset === 'town_kit' && entry.collides && entry.footprint);
  // Roof overhang sits just outside the collision footprint. A tap there is still the house.
  const townHouseAt = (x, z) => townHouses.find((entry) => {
    const pad = 0.25;
    return Math.abs(x - entry.x) <= entry.footprint.w / 2 + pad
      && Math.abs(z - entry.z) <= entry.footprint.d / 2 + pad;
  });

  // ---- seamless walking: a dirt trail across each seam corridor, and a rail
  // gate that closes the corridor while the chunk behind it is locked
  const seamGates = new Map();
  let seamTrail = null;
  if (worldChunks.length) {
    const trailGeo = track(buildRibbonGeometry(
      worldChunks.map((c) => ({ points: seamTrailPoints(c.seam, b), width: 2.6 })),
      (p) => p.width,
      0.022,
    ));
    const trailMat = track(new THREE.MeshStandardMaterial({
      color: GRAY.trail, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5,
    }));
    seamTrail = new THREE.Mesh(trailGeo, trailMat);
    seamTrail.name = 'village-seam-trail';
    seamTrail.receiveShadow = preset.shadows;
    scene.add(seamTrail);
    const gateMat = track(new THREE.MeshStandardMaterial({ color: GRAY.edging, roughness: 0.9, metalness: 0 }));
    worldChunks.forEach((c) => {
      const gate = new THREE.Mesh(track(seamGateGeometry(c.seam, b)), gateMat);
      gate.name = `village-seam-gate-${c.zoneId}`;
      gate.castShadow = preset.shadows;
      gate.visible = false;
      scene.add(gate);
      seamGates.set(c.zoneId, gate);
    });
  }

  // ---- treeline just outside the walk bounds (instanced per variant)
  const rng = makeRng(layout.seed ?? 1);
  const treeSets = Object.fromEntries(TREE_VARIANTS.map((v) => [v, []]));
  const perim = [];
  const step = 4.2;
  for (let x = b.minX; x <= b.maxX; x += step) perim.push([x, b.minZ - 1.5], [x, b.maxZ + 1.5]);
  for (let z = b.minZ; z <= b.maxZ; z += step) perim.push([b.minX - 1.5, z], [b.maxX + 1.5, z]);
  // Seamless walking: along a chunk's seam the treeline opens across the
  // corridor and the rest of that edge becomes a hedge line just past the seam,
  // inside the walk wall (world-streamer.js SEAM_WALL_DEPTH). Same rng draws as
  // before, so every other tree stays where it was.
  const seamTree = (baseX, baseZ, x, z) => {
    for (const c of worldChunks) {
      const s = c.seam;
      const alongX = s.axis === 'x';
      const base = alongX ? baseX : baseZ;
      const lo = alongX ? b.minX : b.minZ;
      const hi = alongX ? b.maxX : b.maxZ;
      const dir = Math.abs(s.at - hi) < 1e-6 ? 1 : (Math.abs(s.at - lo) < 1e-6 ? -1 : 0);
      if (!dir || (dir > 0 ? base <= hi : base >= lo)) continue;
      const along = alongX ? z : x;
      const [spanLo, spanHi] = alongX ? [c.rect.minZ, c.rect.maxZ] : [c.rect.minX, c.rect.maxX];
      if (along < spanLo - 1 || along > spanHi + 1) continue;
      if (Math.abs(along - s.center) < s.width / 2 + 1.5) return null;
      const depth = s.at + dir * (0.75 + 0.5 * ((Math.abs(along) * 7.31) % 1));
      return alongX ? { x: depth, z } : { x, z: depth };
    }
    return { x, z };
  };
  perim.forEach(([x, z], i) => {
    const variant = TREE_VARIANTS[Math.floor(rng() * 3)];
    const jx = (rng() - 0.5) * 2.2;
    const jz = (rng() - 0.5) * 2.2;
    const outward = 1 + rng() * 2.5;
    const ox = x < b.minX ? -outward : x > b.maxX ? outward : 0;
    const oz = z < b.minZ ? -outward : z > b.maxZ ? outward : 0;
    const treeScale = 2.1 + rng() * 0.9;
    const treeRot = rng() * Math.PI * 2;
    const tree = seamTree(x, z, x + jx + ox, z + jz + oz);
    if (tree) treeSets[variant].push({ ...tree, scale: treeScale, rotationY: treeRot });
    if (i % 2 === 0) {
      const bushScale = 1.6 + rng() * 0.6;
      const bushRot = rng() * Math.PI * 2;
      const bush = seamTree(x, z, x + jx * 0.5, z + jz * 0.5);
      if (bush) treeSets.bush.push({ ...bush, scale: bushScale, rotationY: bushRot });
    }
  });
  // A treeline round each chunk's other edges, so the walk bound reads as woods,
  // not as the end of a diorama. Own rng: the Village trees above do not move.
  worldChunks.forEach((c, ci) => {
    const crng = makeRng((layout.seed ?? 1) + 101 + ci);
    const r = c.rect;
    const pts = [];
    const onSeam = (edge) => c.seam.axis === (edge === 'minX' || edge === 'maxX' ? 'x' : 'z') && Math.abs(r[edge] - c.seam.at) < 1e-6;
    if (!onSeam('minZ')) for (let x = r.minX; x <= r.maxX + 1e-6; x += step) pts.push([x, r.minZ - 1.5, 0, -1]);
    if (!onSeam('maxZ')) for (let x = r.minX; x <= r.maxX + 1e-6; x += step) pts.push([x, r.maxZ + 1.5, 0, 1]);
    if (!onSeam('minX')) for (let z = r.minZ; z <= r.maxZ + 1e-6; z += step) pts.push([r.minX - 1.5, z, -1, 0]);
    if (!onSeam('maxX')) for (let z = r.minZ; z <= r.maxZ + 1e-6; z += step) pts.push([r.maxX + 1.5, z, 1, 0]);
    pts.forEach(([x, z, dx, dz], i) => {
      const variant = TREE_VARIANTS[Math.floor(crng() * 3)];
      const jx = (crng() - 0.5) * 2.2;
      const jz = (crng() - 0.5) * 2.2;
      const outward = 1 + crng() * 2.5;
      treeSets[variant].push({ x: x + jx * (dx ? 0.3 : 1) + dx * outward, z: z + jz * (dz ? 0.3 : 1) + dz * outward, scale: 2.1 + crng() * 0.9, rotationY: crng() * Math.PI * 2 });
      if (i % 2 === 0) treeSets.bush.push({ x: x + jx * 0.5, z: z + jz * 0.5, scale: 1.6 + crng() * 0.6, rotationY: crng() * Math.PI * 2 });
    });
  });
  const shareTrees = quality.tier === 'low' ? 0.7 : 1;
  const foliageMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 }));
  const treeMeshes = [];
  const treeCuts = []; // { mesh, index, tree placement, cut 0..1 } boundary-tree camera cutaway
  for (const variant of TREE_VARIANTS) {
    const placements = treeSets[variant].filter((_, i) => (i % 10) < shareTrees * 10);
    if (!placements.length) continue;
    const geo = track(buildTreeGeometry(variant, pal, 11 + variant.length));
    const m = instancePlacements(geo, foliageMat, placements, { color: (p, i) => new THREE.Color(1, 1, 1).multiplyScalar(0.9 + makeRng(i * 7 + 3)() * 0.2) });
    m.name = `village-tree-${variant}`;
    m.castShadow = preset.shadows;
    scene.add(m);
    treeMeshes.push(m);
    placements.forEach((p, index) => { treeCuts.push({ mesh: m, index, tree: p, cut: 0 }); });
  }

  // ---- props_set1 (wheelbarrow, rain barrel, bench, birdhouse): one merged mesh
  const propEntries = layout.entries.filter((e) => typeof e.asset === 'string' && e.asset.startsWith('props_set1.glb#'));
  let propsMesh = null;
  let propsBounds = null;
  const ready = (!loadProps || !propEntries.length) ? Promise.resolve({ errors: assetErrors }) : new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const atlas = new THREE.TextureLoader().load(PROPS_SET1_ATLAS_URL);
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.flipY = false;
    track(atlas);
    loader.load(PROPS_SET1_URL, (gltf) => {
      if (disposed) {
        // Nothing left to show: building the mesh now would add GPU-bound objects to a
        // cleared scene that dispose() has already walked. Free what the parser made.
        gltf?.scene?.traverse?.((o) => { if (o.isMesh) o.geometry?.dispose?.(); });
        resolve({ errors: assetErrors });
        return;
      }
      try {
        const byName = propKitGeometriesFromGltf(gltf);
        propsBounds = propKitBounds(byName);
        // collision boxes in the placements come from these bounding boxes; flag drift
        for (const e of propEntries) {
          const name = e.asset.split('#')[1];
          const bb = propsBounds[name];
          if (!bb || !e.footprint) continue;
          const dw = Math.abs((bb.maxX - bb.minX) - e.footprint.w);
          const dd = Math.abs((bb.maxZ - bb.minZ) - e.footprint.d);
          if (dw > 0.05 || dd > 0.05) assetErrors.push(`footprint drift ${e.id}: ${dw.toFixed(2)} x ${dd.toFixed(2)} m`);
        }
        const placements = propEntries.map((e) => ({ prop: e.asset.split('#')[1], x: e.x, z: e.z, rotationY: e.rotation ?? 0 }));
        const merged = track(mergePropPlacements(byName, placements, 'village-props', assetErrors));
        const mat = track(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.88, metalness: 0 }));
        propsMesh = new THREE.Mesh(merged, mat);
        propsMesh.name = 'village-props';
        propsMesh.castShadow = preset.shadows;
        propsMesh.receiveShadow = preset.shadows;
        scene.add(propsMesh);
        invalidateShadows();
        Object.values(byName).forEach((g) => g.dispose());
      } catch (err) {
        assetErrors.push(String(err?.message ?? err));
      }
      resolve({ errors: assetErrors });
    }, undefined, (err) => { assetErrors.push(`props_set1: ${err?.message ?? err}`); resolve({ errors: assetErrors }); });
  });

  // ---- player (own instance)
  const player = createPlayerCharacter(null, profile);
  scene.add(player.group);
  player.group.traverse((o) => { if (o.isMesh) o.castShadow = preset.shadows; });
  let playerState = {
    position: { x: layout.spawn.x, y: 0, z: layout.spawn.z }, facing: layout.spawn.facing, moving: false, speed: 0, time: 0,
  };
  let spawnPoint = { ...layout.spawn };

  // ---- camera rig + triggers + path
  const rig = createFollowRig({ headingFollow: headingFollowWanted() });
  rig.snap(playerState.position);
  rig.apply(camera);
  // Free Play keeps the plot gardeners. A story (and Keep Gardening, which
  // stays on story schedules) stands the neighbours on the street.
  const campaign = store?.getState?.()?.campaign ?? null;
  const storyTown = Boolean(campaign) && !(campaign.sandbox === true && campaign.postCampaign !== true);
  const residents = storyTown
    ? mountStoryNeighbours({ scene, state: store.getState() })
    : mountVillageResidents({ scene, layout });
  const triggers = createTriggerTracker([...layout.interactables, ...residents.interactables]);
  // Tap-to-move grid: the Village alone, or the Village plus the loaded chunks
  // (rebuilt on the next tap after a chunk loads or unloads, never mid-walk-frame).
  let grid = buildWalkGrid({ bounds: layout.bounds, blockers: layout.blockers });
  let gridDirty = false;
  const getGrid = () => {
    if (gridDirty) {
      gridDirty = false;
      const move = getWorldMovement();
      grid = buildWalkGrid({ bounds: move.bounds, blockers: move.blockers });
    }
    return grid;
  };
  const walker = createPathWalker({
    getPosition: () => playerState.position,
    lineOfSight: (a, b) => hasLineOfSight(getGrid(), a, b),
    replan: (pos, goal) => findPath(getGrid(), pos, goal),
  });

  // The shared game renderer keeps shadowMap.autoUpdate off (garden-scene /
  // yard-art). Village must flag needsUpdate when a caster or the sun moves,
  // or the gardener's shadow freezes on the first frame.
  const SHADOW_POS_EPS = 0.05;
  const SHADOW_ROT_EPS = 0.03;
  let shadowsNeedUpdate = Boolean(preset.shadows);
  let lastShadowPose = null;

  function invalidateShadows() {
    if (preset.shadows) shadowsNeedUpdate = true;
  }

  function markMovingCasters() {
    if (!preset.shadows) return;
    const npcs = (residents.figures ?? []).map((f) => {
      const pos = f.group.position;
      return [pos.x, pos.z, f.group.rotation.y];
    });
    const pose = {
      px: playerState.position.x,
      pz: playerState.position.z,
      pf: playerState.facing,
      sx: sun.position.x,
      sy: sun.position.y,
      sz: sun.position.z,
      tx: sun.target.position.x,
      tz: sun.target.position.z,
      npcs,
    };
    const prev = lastShadowPose;
    let dirty = !prev;
    if (prev) {
      dirty = Math.abs(pose.px - prev.px) > SHADOW_POS_EPS
        || Math.abs(pose.pz - prev.pz) > SHADOW_POS_EPS
        || Math.abs(pose.pf - prev.pf) > SHADOW_ROT_EPS
        || Math.abs(pose.sx - prev.sx) > SHADOW_POS_EPS
        || Math.abs(pose.sy - prev.sy) > SHADOW_POS_EPS
        || Math.abs(pose.sz - prev.sz) > SHADOW_POS_EPS
        || Math.abs(pose.tx - prev.tx) > SHADOW_POS_EPS
        || Math.abs(pose.tz - prev.tz) > SHADOW_POS_EPS
        || pose.npcs.length !== prev.npcs.length;
      if (!dirty) {
        for (let i = 0; i < pose.npcs.length; i += 1) {
          const a = pose.npcs[i];
          const b = prev.npcs[i];
          if (Math.hypot(a[0] - b[0], a[1] - b[1]) > SHADOW_POS_EPS || Math.abs(a[2] - b[2]) > SHADOW_ROT_EPS) {
            dirty = true;
            break;
          }
        }
      }
    }
    if (dirty) {
      lastShadowPose = pose;
      shadowsNeedUpdate = true;
    }
  }

  // ---- seamless world (?seamless=1): outer chunks stream into this scene and
  // share its camera, light rig, fog, sky and tone mapping (world-streamer.js)
  const worldListeners = new Set();
  let worldMove = null;
  const emitWorld = (event) => worldListeners.forEach((fn) => {
    try { fn(event); } catch (err) { console.error('[world]', err); }
  });
  function getWorldMovement() {
    if (!worldMove) {
      worldMove = buildWorldMovement({
        baseBounds: layout.bounds,
        baseBlockers: layout.blockers,
        chunks: streamer ? streamer.getLoaded() : [],
      });
    }
    return worldMove;
  }
  // Compile a chunk's shaders against this scene's lights and fog, with the
  // same tone mapping and shadow switch render() uses, before it is shown, so
  // the first frame that draws it does not stall on program links.
  function compileChunk(root) {
    if (!renderer?.compileAsync) return Promise.resolve();
    const saved = { tm: renderer.toneMapping, ex: renderer.toneMappingExposure, sh: renderer.shadowMap.enabled };
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = YARD_LIGHT.exposure;
    renderer.shadowMap.enabled = preset.shadows;
    let pending;
    try {
      pending = renderer.compileAsync(root, camera, scene);
    } catch (err) {
      pending = Promise.reject(err);
    } finally {
      renderer.toneMapping = saved.tm;
      renderer.toneMappingExposure = saved.ex;
      renderer.shadowMap.enabled = saved.sh;
    }
    return pending;
  }
  function syncSeamGates() {
    if (!streamer) return;
    seamGates.forEach((gate, zoneId) => {
      const open = streamer.isAllowed(zoneId);
      if (gate.visible === open) {
        gate.visible = !open;
        invalidateShadows();
      }
    });
  }
  const streamer = worldChunks.length && typeof world?.buildChunk === 'function' ? createWorldStreamer({
    chunks: worldChunks,
    canLoad: (zoneId) => (typeof world.canEnter === 'function' ? world.canEnter(zoneId) !== false : true),
    build: (zoneId, slot) => {
      const chunk = world.buildChunk(zoneId, slot);
      chunk.setSeason?.(currentSeason);
      return chunk;
    },
    prepare: (chunk) => compileChunk(chunk.root),
    attach: (chunk) => {
      scene.add(chunk.root);
      invalidateShadows();
    },
    detach: (chunk) => {
      chunk.root.removeFromParent();
      invalidateShadows();
    },
    onChange: (event) => {
      if (event.type === 'loaded' || event.type === 'unloaded') {
        worldMove = null;
        gridDirty = true;
      }
      if (event.type === 'access') syncSeamGates();
      if (event.type === 'failed') assetErrors.push(`chunk ${event.zoneId}: ${event.error}`);
      emitWorld(event);
    },
  }) : null;
  const seamTracker = streamer ? createSeamTracker({ chunks: worldChunks }) : null;
  // The first zone change after a pose snap (restore, travel into a chunk) is
  // not a walk across the seam: reported with initial: true (no arrival toast).
  let poseJump = false;
  let lastCrossingMs = null; // main-thread cost of the zone change (store, HUD, save), measured
  const clock = () => (globalThis.performance?.now?.() ?? Date.now());
  function updateWorld(dt) {
    if (!streamer) return;
    streamer.update(playerState.position, dt);
    syncSeamGates();
    const change = seamTracker.update(playerState.position, clock());
    const jumped = poseJump;
    poseJump = false;
    if (change) {
      change.initial = jumped;
      const position = { x: playerState.position.x, y: 0, z: playerState.position.z };
      const t0 = clock();
      emitWorld({ type: 'crossing', ...change, position });
      world.onCrossing?.({ ...change, position });
      lastCrossingMs = clock() - t0;
    }
  }
  if (streamer) {
    streamer.refreshAccess();
    syncSeamGates();
  }

  // ---- credits line (attribution only; the layout file carries the text)
  let creditsEl = null;
  if (overlayParent && typeof document !== 'undefined') {
    creditsEl = document.createElement('div');
    creditsEl.className = 'village-credits';
    creditsEl.dataset.villageCredits = 'true';
    // Landmark so the attribution is not stray content (axe "region").
    creditsEl.setAttribute('role', 'region');
    creditsEl.setAttribute('aria-label', 'Map credits');
    // HUD declutter (Dec 2026): a short "© OpenStreetMap" link instead of the
    // two-line box. OSMF attribution guideline: the credit must name
    // "OpenStreetMap", stay visible without interaction, and link to the
    // licence (openstreetmap.org/copyright); the full credit line from the
    // layout file is the link's title and accessible name. Styles live in
    // village-overlays.css (.village-credits).
    const fullCredit = `Street layout: ${layout.credits.join(' · ')}`;
    const link = document.createElement('a');
    link.className = 'village-credits__link';
    link.href = 'https://www.openstreetmap.org/copyright';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = '© OpenStreetMap';
    link.title = fullCredit;
    link.setAttribute?.('aria-label', `© OpenStreetMap. ${fullCredit} (opens in a new tab)`);
    // Test doubles for document may hand back bare objects.
    if (typeof creditsEl.appendChild === 'function') creditsEl.appendChild(link);
    else creditsEl.textContent = fullCredit;
    overlayParent.appendChild(creditsEl);
  }

  // ---- tap-to-move (pointer taps on the canvas; the touch stick has its own element)
  let tapEnabled = true;
  let pointerDown = null;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  function pickGround(clientX, clientY, element = inputElement) {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // Solid objects first: a tap on the shop stand, a bin or a house must not
    // fall through to the ground behind it. An object with a trigger walks to
    // its trigger anchor (so its prompt opens); any other object walks to the
    // hit point, which findPath snaps to the nearest walkable cell.
    // Walk-through surfaces (plots: soil + edging, collides: false) are ground,
    // not objects: a tap on them walks to the tapped spot. Redirecting them to
    // the plot's trigger anchor pinned every tap inside a plot to its centre
    // and pulled taps near a plot metres off target.
    const instancedHit = raycaster.intersectObjects(instanced, false)
      .find((h) => h.instanceId != null && !isCutAway(h.object, h.instanceId)
        && h.object.userData.villageEntries?.[h.instanceId]?.collides !== false);
    // The town street is two merged meshes, not instanced grayboxes. A hit
    // counts only when it lands on a colliding house, so a tap on the mailbox
    // or the flower bed still falls through to the ground.
    const townHit = raycaster.intersectObjects(townPick, false)
      .find((h) => townHouseAt(h.point.x, h.point.z));
    const objHit = [instancedHit, townHit].filter(Boolean).sort((a, b) => a.distance - b.distance)[0];
    if (objHit) {
      if (townPick.includes(objHit.object)) {
        const house = townHouseAt(objHit.point.x, objHit.point.z);
        return { x: objHit.point.x, z: objHit.point.z, objectId: house?.id ?? null };
      }
      const entry = objHit.object.userData.villageEntries?.[objHit.instanceId];
      const item = entry && interactableById.get(entry.id);
      if (item) return { x: item.position.x, z: item.position.z, interactableId: item.id };
      return { x: objHit.point.x, z: objHit.point.z, objectId: entry?.id ?? null };
    }
    if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
    return { x: hit.x, z: hit.z };
  }
  const interactableById = new Map(layout.interactables.map((i) => [i.id, i]));
  function isCutAway(mesh, index) {
    return cutaways.some((c) => c.mesh === mesh && c.index === index && c.cut > 0.5);
  }
  function planPathTo(target, from = playerState.position) {
    return findPath(getGrid(), from, target);
  }
  // Click / tap-to-walk destination ring (12-04 list #10). Built once, reused.
  const walkRing = createWalkTargetRing({
    reducedMotion: Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
  });
  scene.add(walkRing.group);
  let walkRingGoal = null;
  function walkTo(target) {
    const path = planPathTo(target);
    if (!path || !path.length) { walker.clear(); walkRingGoal = null; return null; }
    walker.setPath(path);
    const end = path[path.length - 1];
    walkRingGoal = { x: end.x, z: end.z };
    walkRing.setTarget(walkRingGoal);
    walkRing.update(0);
    return path;
  }
  function syncWalkRing(dt) {
    if (!walker.hasPath()) walkRingGoal = null;
    walkRing.setTarget(walkRingGoal);
    walkRing.update(dt);
  }
  // A horizontal drag on the view orbits the camera (Apple HIG: direct pan on
  // the view, not a second stick; the move stick has its own element). Past
  // ORBIT_SLOP px it is a drag, so it never also counts as a tap.
  const ORBIT_SLOP = 10;
  let orbitEnabled = true;
  // One canvas gesture at a time, tracked by pointer id: while a thumb holds
  // the move stick, the canvas finger is not the primary touch, and it must
  // still be able to orbit. Only a primary pointer can tap-to-move.
  const samePointer = (start, ev) => ev.pointerId == null || start.id == null || ev.pointerId === start.id;
  const onPointerDown = (ev) => {
    if (pointerDown && pointerDown.id !== ev.pointerId) return;
    pointerDown = {
      x: ev.clientX, y: ev.clientY, lastX: ev.clientX, t: performance.now(), orbiting: false, id: ev.pointerId, primary: ev.isPrimary !== false,
    };
  };
  const onPointerMove = (ev) => {
    const start = pointerDown;
    if (!start || !orbitEnabled || !samePointer(start, ev)) return;
    if (ev.pointerType === 'mouse' && !(ev.buttons & 1)) return;
    if (!start.orbiting) {
      if (Math.abs(ev.clientX - start.x) <= ORBIT_SLOP) return;
      start.orbiting = true;
      start.lastX = ev.clientX;
      try { inputElement?.setPointerCapture?.(ev.pointerId); } catch { /* synthetic pointers */ }
      return;
    }
    const width = inputElement?.getBoundingClientRect?.().width || 1;
    const dx = ev.clientX - start.lastX;
    start.lastX = ev.clientX;
    // Grab the world: dragging right turns the scene right. A full-width drag is half a turn.
    rig.orbit(-(dx / width) * Math.PI);
  };
  const onPointerUp = (ev) => {
    const start = pointerDown;
    if (start && !samePointer(start, ev)) return;
    pointerDown = null;
    if (start?.orbiting || !start?.primary) return;
    if (!tapEnabled || !start || ev.button > 0) return;
    if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 10 || performance.now() - start.t > 450) return;
    const p = pickGround(ev.clientX, ev.clientY);
    if (p && walkTo(p)) {
      // Same soft tap the yard plays for a click-to-walk (12-04 list #10).
      // The game layer owns audio, so it listens for this event.
      try {
        globalThis.dispatchEvent?.(new CustomEvent('garden-os:village-walk-tap'));
      } catch { /* no CustomEvent (tests) */ }
    }
  };
  inputElement?.addEventListener?.('pointerdown', onPointerDown);
  inputElement?.addEventListener?.('pointerup', onPointerUp);
  inputElement?.addEventListener?.('pointermove', onPointerMove);
  const onPointerCancel = (ev) => { if (!pointerDown || samePointer(pointerDown, ev ?? {})) pointerDown = null; };
  inputElement?.addEventListener?.('pointercancel', onPointerCancel);

  // ---- per-frame
  const tmpA = { x: 0, y: 0, z: 0 };
  const tmpB = { x: 0, y: 0, z: 0 };
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();
  const yAxis = new THREE.Vector3(0, 1, 0);
  let skyTime = 0;

  function updateCutaways(dt) {
    const camPos = camera.position;
    Object.assign(tmpA, { x: camPos.x, y: camPos.y, z: camPos.z });
    Object.assign(tmpB, { x: playerState.position.x, y: 1.0, z: playerState.position.z });
    const k = dampFactor(10, dt);
    const dirty = new Set();
    for (const c of cutaways) {
      const want = segmentHitsOrientedBox(tmpA, tmpB, c.box) ? 1 : 0;
      const next = c.cut + (want - c.cut) * k;
      const settled = Math.abs(next - want) < 0.002 ? want : next;
      if (settled === c.cut) continue;
      c.cut = settled;
      // walls drop to a 0.9 m stub; roofs shrink out of view so the room stays open
      if (c.roof) {
        tmpPos.copy(c.pos);
        const hide = THREE.MathUtils.lerp(1, 0.001, c.cut);
        tmpScale.set(c.scale.x * hide, c.scale.y * hide, c.scale.z * hide);
      } else {
        tmpPos.copy(c.pos);
        tmpScale.copy(c.scale); tmpScale.y = THREE.MathUtils.lerp(c.scale.y, c.stubY, c.cut);
      }
      tmpQuat.setFromAxisAngle(yAxis, c.rotY);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      c.mesh.setMatrixAt(c.index, tmpMat);
      dirty.add(c.mesh);
    }
    dirty.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  }

  /** Shrink boundary trees standing between the follow camera and the player (north-edge treeline). */
  function updateTreeCuts(dt) {
    if (!treeCuts.length) return;
    const k = dampFactor(10, dt);
    const camPos = camera.position;
    const dirty = new Set();
    for (const c of treeCuts) {
      const want = treeInViewCorridor(c.tree, camPos, playerState.position) ? 1 : 0;
      const next = c.cut + (want - c.cut) * k;
      const settled = Math.abs(next - want) < 0.002 ? want : next;
      if (settled === c.cut) continue;
      c.cut = settled;
      const t = c.tree;
      tmpPos.set(t.x, (t.y ?? 0) - (2 * c.cut), t.z);
      tmpQuat.setFromAxisAngle(yAxis, t.rotationY ?? 0);
      tmpScale.setScalar(Math.max(0.001, (t.scale ?? 1) * (1 - c.cut)));
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      c.mesh.setMatrixAt(c.index, tmpMat);
      dirty.add(c.mesh);
    }
    dirty.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  }

  /** Wide aspects keep the 50° / 11 m rig. Narrow aspects lower the pitch and shorten the follow. */
  function syncFov() {
    const aspect = camera.aspect || 1;
    const frame = resolveFollowFrame(aspect);
    rig.setFrame(frame);
    if (Number.isFinite(frame.fov) && Math.abs(camera.fov - frame.fov) > 0.01) {
      camera.fov = frame.fov;
      camera.updateProjectionMatrix();
    }
  }

  function update(dt = 1 / 60) {
    const clamped = Math.min(0.1, Math.max(0, dt));
    syncFov();
    player.update(playerState, clamped);
    rig.update(playerState.position, clamped);
    rig.apply(camera);
    sun.target.position.copy(rig.getTarget());
    sun.position.copy(sunDir).multiplyScalar(30).add(sun.target.position);
    fill.target.position.copy(sun.target.position);
    fill.position.copy(fillDir).multiplyScalar(10).add(sun.target.position);
    rim.target.position.copy(sun.target.position);
    rim.position.copy(rimDir).multiplyScalar(10).add(sun.target.position);
    sky.position.set(camera.position.x, 0, camera.position.z);
    skyTime += clamped;
    skyMat.uniforms.uTime.value = skyTime;
    updateCutaways(clamped);
    updateTreeCuts(clamped);
    residents.update(clamped, playerState.position);
    triggers.update(playerState.position);
    syncWalkRing(clamped);
    updateWorld(clamped);
    markMovingCasters();
  }

  function render(target = renderer) {
    if (!target) return false;
    const saved = { tm: target.toneMapping, ex: target.toneMappingExposure, sh: target.shadowMap.enabled };
    target.toneMapping = THREE.NeutralToneMapping;
    target.toneMappingExposure = YARD_LIGHT.exposure;
    target.shadowMap.enabled = preset.shadows;
    if (preset.shadows && target.shadowMap && shadowsNeedUpdate) {
      target.shadowMap.needsUpdate = true;
      shadowsNeedUpdate = false;
    }
    target.render(scene, camera);
    target.toneMapping = saved.tm;
    target.toneMappingExposure = saved.ex;
    target.shadowMap.enabled = saved.sh;
    return true;
  }

  function setSeason(next) {
    currentSeason = next ?? 'spring';
    streamer?.getLoaded().forEach(({ chunk }) => chunk?.setSeason?.(currentSeason));
    pal = YARD_PALETTE[next] ?? YARD_PALETTE.spring;
    scene.fog.color.set(pal.horizon);
    hemi.color.set(pal.hemiSky); hemi.groundColor.set(pal.hemiGround);
    ambient.color.set(pal.hemiSky);
    sun.color.set(pal.sun); fill.color.set(pal.fill); rim.color.set(pal.rim);
    groundMat.color.set(pal.grassMid);
    paintSkyGradient(skyGeo, pal, skyRadius);
    skyMat.uniforms.uSunGlow.value.set(pal.sunGlow);
    invalidateShadows();
  }
  setSeason(season);

  function setPlayerState(snapshot) {
    if (!snapshot?.position) return;
    playerState = {
      position: { x: snapshot.position.x, y: snapshot.position.y ?? 0, z: snapshot.position.z },
      facing: snapshot.facing ?? playerState.facing,
      moving: Boolean(snapshot.moving),
      speed: snapshot.speed ?? 0,
      time: snapshot.time ?? playerState.time,
    };
  }

  let poseHandler = null;
  let handled = [];
  function getPlayerPose() {
    return { x: playerState.position.x, z: playerState.position.z, facingY: playerState.facing };
  }
  /**
   * Snap player + camera to a pose (no fade, no easing) and re-seed triggers so nothing stale fires.
   * The camera keeps its yaw unless `opts.resetYaw` (spawns / zone entry) cuts it home.
   */
  function setPlayerPose(pose, opts = {}) {
    if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z)) return;
    const facingY = Number.isFinite(pose.facingY) ? pose.facingY : playerState.facing;
    // Seamless restore: a pose inside a chunk loads that chunk first, so the
    // walk bounds include it before the walk sim hears about the pose.
    if (streamer) {
      poseJump = true;
      streamer.ensureLoadedAt(pose);
      const move = getWorldMovement();
      const inside = pose.x >= move.bounds.minX && pose.x <= move.bounds.maxX
        && pose.z >= move.bounds.minZ && pose.z <= move.bounds.maxZ
        && !move.blockers.some((bl) => String(bl.id ?? '').startsWith('world:') && pose.x > bl.minX && pose.x < bl.maxX && pose.z > bl.minZ && pose.z < bl.maxZ);
      if (!inside) {
        // A chunk that could not load (locked, or failed): stand at the Village end of its trail.
        const seam = worldChunks.find((c) => pose.x >= c.rect.minX && pose.x <= c.rect.maxX && pose.z >= c.rect.minZ && pose.z <= c.rect.maxZ)?.seam;
        if (seam) {
          const pt = seamTrailPoints(seam, b)[0];
          pose = { ...pose, x: pt[0], z: pt[1] };
        }
      }
      // A save made before a chunk's props were solid can stand inside one.
      const props = move.blockers.filter((bl) => String(bl.id ?? '').startsWith('prop:'));
      if (props.some((bl) => circleIntersectsRect(pose.x, pose.z, PLAYER_RADIUS, bl))) {
        pose = { ...pose, ...standBesideBlocker(pose, cameraSideOf(pose), props, PLAYER_RADIUS + 0.07) };
      }
    }
    walker.clear();
    playerState = { ...playerState, position: { x: pose.x, y: 0, z: pose.z }, facing: facingY, moving: false, speed: 0 };
    rig.snap(playerState.position, { resetYaw: Boolean(opts.resetYaw) });
    rig.apply(camera);
    updateTreeCuts(1); // snap: no trees fading in/out after a teleport
    player.update(playerState);
    triggers.reseed(playerState.position);
    poseHandler?.({ x: pose.x, z: pose.z, facingY });
  }

  return {
    id: 'village',
    scene,
    camera,
    layout,
    ready,
    update,
    render,
    setSeason,
    applyRuntimeQualityCaps(caps) {
      if (!preset.shadows) return runtimeShadowMapSize;
      const next = Number(caps?.shadowMapSize);
      if (!Number.isFinite(next) || next <= 0) return runtimeShadowMapSize;
      runtimeShadowMapSize = next;
      if (resizeShadowMap(sun, runtimeShadowMapSize)) invalidateShadows();
      return runtimeShadowMapSize;
    },
    setPlayerState,
    setPlayerPosition(pos) {
      if (!pos) return;
      const prev = playerState.position;
      const dx = pos.x - prev.x;
      const dz = pos.z - prev.z;
      const moving = Math.hypot(dx, dz) > 1e-4;
      playerState = { ...playerState, position: { x: pos.x, y: pos.y ?? 0, z: pos.z }, facing: moving ? Math.atan2(dx, dz) : playerState.facing, moving };
    },
    getPlayerPosition: () => ({ ...playerState.position }),
    setSpawnPoint(point) {
      spawnPoint = point ? { ...layout.spawn, ...point } : { ...layout.spawn };
      setPlayerPose({ x: spawnPoint.x, z: spawnPoint.z, facingY: spawnPoint.facing ?? layout.spawn.facing }, { resetYaw: true });
    },
    /**
     * Seed the follow camera from the zone just left: same yaw, and the same
     * camera offset from the gardener, then damp onto the Village follow pose.
     */
    seedCameraHandoff(handoff) {
      if (!handoff?.position || !handoff.player) return;
      const player = playerState.position;
      rig.seedHandoff({
        yaw: handoff.yaw,
        player,
        camera: {
          x: player.x + (handoff.position.x - handoff.player.x),
          y: (player.y ?? 0) + (handoff.position.y - (handoff.player.y ?? 0)),
          z: player.z + (handoff.position.z - handoff.player.z),
        },
      });
      rig.apply(camera);
    },
    getPlayerPose,
    setPlayerPose,
    playPlayerAction(kind, opts = {}) {
      const reducedMotion = opts.reducedMotion
        ?? Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      return player.playAction?.(kind, { target: opts.target ?? null, reducedMotion, duration: opts.duration }) ?? null;
    },
    getPlayerActionKind: () => player.getActionKind?.() ?? null,
    getInsideTriggers: () => triggers.getInsideTriggers(),
    /** Owner of the walk sim (ui-binder / lab) moves its own state when the pose is set. */
    setPoseHandler(fn) { poseHandler = typeof fn === 'function' ? fn : null; },
    /** Ids the game layer handles (from registerInteractables([...])). */
    getRegisteredInteractables: () => handled.map((h) => ({ ...h })),
    getSpawnPoint: () => ({ ...spawnPoint }),
    getMovementBounds: () => ({ ...(streamer ? getWorldMovement().bounds : layout.bounds) }),
    getMovementBlockers: () => (streamer ? getWorldMovement().blockers : layout.blockers).map((bl) => ({ ...bl })),
    /**
     * Seamless world API, or null when this Village hosts no chunks.
     *   getMovement() -> { bounds, blockers } for the walk sim (Village + loaded chunks)
     *   on(listener) -> unsubscribe; events: loaded | unloaded | access | failed | crossing
     *   getHostedZone(zoneId) -> { zoneId, offset, rect, seam, interactables (world),
     *     localInteractables } while that chunk is loaded, else null
     *   getChunks() -> [{ zoneId, offset, rect, seam }] (loaded or not)
     *   isOpen(zoneId) -> the chunk's gate is open (zone access allowed)
     *   getZone() -> the zone id the seam tracker derives from the position
     *   getStats() -> { chunks: [{ zoneId, state, allowed, loads, failures }], zone, crossings }
     */
    world: streamer ? {
      getMovement: () => {
        const move = getWorldMovement();
        return { bounds: { ...move.bounds }, blockers: move.blockers.map((bl) => ({ ...bl })) };
      },
      on(listener) {
        if (typeof listener !== 'function') return () => {};
        worldListeners.add(listener);
        return () => worldListeners.delete(listener);
      },
      getHostedZone(zoneId) {
        const loaded = streamer.getLoaded().find((c) => c.zoneId === zoneId);
        if (!loaded?.chunk) return null;
        return {
          zoneId,
          offset: { ...loaded.offset },
          rect: { ...loaded.rect },
          seam: { ...loaded.seam },
          interactables: loaded.chunk.interactables ?? [],
          localInteractables: loaded.chunk.localInteractables ?? [],
        };
      },
      getChunks: () => worldChunks.map((c) => ({ zoneId: c.zoneId, offset: { ...c.offset }, rect: { ...c.rect }, seam: { ...c.seam } })),
      isOpen: (zoneId) => streamer.isAllowed(zoneId),
      getZone: () => seamTracker.getZone(),
      getStats: () => ({ chunks: streamer.getStats(), zone: seamTracker.getZone(), crossings: seamTracker.getChangeCount(), lastCrossingMs }),
    } : null,
    getCameraAzimuth: () => rig.getAzimuth(),
    /** Yaw to map held movement with (latched while a move is held; see follow-camera.js). */
    getCameraInputAzimuth: (moving) => rig.getInputAzimuth(moving),
    /** Manual orbit (keys / touch overlay), radians. Ignored while camera input is locked. */
    orbitCamera(delta) { if (orbitEnabled) rig.orbit(delta); },
    setCameraOrbitEnabled(on) { orbitEnabled = Boolean(on); if (!on && pointerDown?.orbiting) pointerDown = null; },
    setCameraHeadingFollow: (on) => rig.setHeadingFollow(on),
    /** Emit-only: listener(phase: 'enter'|'leave', trigger: { id, type, prompt, target?, exit?, radius, position }). Returns unsubscribe. */
    onTrigger: (listener) => triggers.onTrigger(listener),
    /**
     * Game layer form: registerInteractables([{ id, type, prompt }]) records which
     * trigger ids it handles (events still fire for every trigger).
     * ZoneManager form: registerInteractables(registerFn) registers nothing, so
     * the legacy InteractionSystem never shows a second prompt for village
     * triggers; the game layer owns prompts.
     */
    registerInteractables(listOrRegister) {
      if (Array.isArray(listOrRegister)) {
        handled = listOrRegister.filter((h) => h && typeof h.id === 'string').map(({ id, type, prompt }) => ({ id, type, prompt }));
      }
    },
    npcFigures: residents.figures,
    setNpcMarkers: (statuses) => residents.setMarkers(statuses),
    pickGround,
    planPathTo,
    walkTo,
    clearWalk: () => walker.clear(),
    hasWalkTarget: () => walker.hasPath(),
    /** Tap-to-move vector for the walk sim (zero when there is no path). */
    getMovementVector: (dt) => walker.getVector(dt),
    setTapToMoveEnabled(on) { tapEnabled = Boolean(on); if (!on) walker.clear(); },
    getDebugState() {
      let meshes = 0;
      scene.traverse((o) => { if (o.isMesh) meshes += 1; });
      return {
        tier: quality.tier, shadows: preset.shadows, meshes, instancedKinds: instanced.map((m) => m.name),
        trees: treeMeshes.map((m) => [m.name, m.count]), props: Boolean(propsMesh), propsBounds,
        errors: [...assetErrors], cutaway: cutaways.filter((c) => c.cut > 0.5).length,
        treesCut: treeCuts.filter((c) => c.cut > 0.5).length,
        seamGates: Object.fromEntries([...seamGates].map(([zoneId, gate]) => [zoneId, gate.visible])),
        world: streamer ? { chunks: streamer.getStats(), zone: seamTracker.getZone(), crossings: seamTracker.getChangeCount() } : null,
        player: { ...playerState.position }, inside: triggers.getInside(),
        walkRing: walkRing.getDebugState(),
        camera: {
          yaw: rig.getAzimuth(), yawRate: rig.getYawRate(), lead: rig.getLead(),
          following: rig.isFollowing(), headingFollow: rig.config.headingFollow,
        },
      };
    },
    dispose() {
      disposed = true;
      walkRing.dispose();
      // Chunks first: each frees its own tracker, so nothing below walks them.
      streamer?.dispose();
      worldListeners.clear();
      residents.dispose();
      inputElement?.removeEventListener?.('pointerdown', onPointerDown);
      inputElement?.removeEventListener?.('pointerup', onPointerUp);
      inputElement?.removeEventListener?.('pointermove', onPointerMove);
      inputElement?.removeEventListener?.('pointercancel', onPointerCancel);
      triggers.dispose();
      creditsEl?.remove();
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.isMesh && o.geometry && !disposables.includes(o.geometry)) o.geometry.dispose();
        if (o.isMesh && o.material && !disposables.includes(o.material)) {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
      disposables.forEach((d) => d.dispose?.());
      sun.shadow.map?.dispose?.();
      scene.clear();
    },
  };
}
