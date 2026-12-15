/**
 * Scene budget probe (dev only, served by the vite dev server as
 * /scene-budget.html?quality=low|high). Builds each zone scene the way the
 * ZoneManager does, renders one frame at phone size, and publishes the draw
 * calls and triangles three.js reports as window.__sceneBudget. Those totals
 * include the shadow-map pass (every shadow caster is drawn again into the
 * shadow map); shadowCalls/shadowTriangles show that share on its own. The CI gate
 * (tests/scene-budget.mjs) compares them with tests/scene-budget.json.
 *
 * Draw calls and triangles do not depend on the GPU, so a software GL
 * (SwiftShader) gives the same numbers as a phone. Frame times from this page
 * mean nothing and are not recorded.
 */
import * as THREE from 'three';
import { ResourceTracker } from '../scene/resource-tracker.js';
import { createMeadow } from '../scene/zones/meadow.js';
import { createRiverside } from '../scene/zones/riverside.js';
import { createForestEdge } from '../scene/zones/forest-edge.js';
import { createGreenhouse } from '../scene/zones/greenhouse.js';
import { createMarketSquare } from '../scene/zones/market-square.js';
import { createFestivalGrounds } from '../scene/zones/festival-grounds.js';
import { createPlayerPlot } from '../scene/zones/player-plot.js';
import { createVillageScene } from '../scene/village/village-scene.js';
import { createSeamlessWorldOptions } from '../scene/zones/zone-registry.js';
import { resolveArtQuality } from '../scene/yard-art/art-quality.js';

// Phone portrait by default; ?w=&h= only changes the screenshot, not the gate.
const size = new URLSearchParams(location.search);
const WIDTH = Number(size.get('w')) || 390;
const HEIGHT = Number(size.get('h')) || 844;
const quality = new URLSearchParams(location.search).get('quality') === 'high' ? 'high' : 'low';
const only = new URLSearchParams(location.search).get("only") ?? new URLSearchParams(location.search).get("shot");
// ?shot=<scene> keeps that scene on the canvas so a screenshot can show it.
const shot = new URLSearchParams(location.search).get('shot');

const store = {
  getState: () => ({
    campaign: {
      currentSeason: 'spring',
      worldState: {},
      reputation: {},
      skills: {},
      questLog: {},
      npcs: {},
      playerProfile: null,
    },
    season: { season: 'spring' },
  }),
  dispatch: () => {},
  subscribe: () => () => {},
};

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setSize(WIDTH, HEIGHT);
renderer.setPixelRatio(1);
if (shot) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
}
renderer.info.autoReset = false;
document.getElementById('app').appendChild(renderer.domElement);

// Shadow-pass draws. three.js draws every shadow caster again into the shadow
// map inside renderer.render(), before the main pass. With info.autoReset on
// (the game's setting) render() resets the counters after that pass, so
// renderer.info.render.calls in the game never shows those draws. Here
// autoReset is off and we reset before render(), so the totals include them;
// wrapping shadowMap.render splits them out so the report can show both.
let shadowPass = { calls: 0, triangles: 0 };
const shadowRender = renderer.shadowMap.render.bind(renderer.shadowMap);
renderer.shadowMap.render = (...args) => {
  const calls0 = renderer.info.render.calls;
  const tris0 = renderer.info.render.triangles;
  shadowRender(...args);
  shadowPass.calls += renderer.info.render.calls - calls0;
  shadowPass.triangles += renderer.info.render.triangles - tris0;
};

const result = { quality, viewport: [WIDTH, HEIGHT], scenes: {}, errors: [] };

const outerZones = {
  player_plot: createPlayerPlot,
  meadow: createMeadow,
  riverside: createRiverside,
  forest_edge: createForestEdge,
  greenhouse: createGreenhouse,
  market_square: createMarketSquare,
  festival_grounds: createFestivalGrounds,
};

function countScene(scene) {
  let meshes = 0;
  const materials = new Set();
  scene.traverse((object) => {
    if (!object.isMesh) return;
    meshes += 1;
    (Array.isArray(object.material) ? object.material : [object.material]).forEach((m) => materials.add(m));
  });
  return { meshes, materials: materials.size };
}

async function measure(name, make, { pose = null } = {}) {
  const tracker = new ResourceTracker();
  try {
    const instance = make(tracker);
    instance.setSeason?.('spring');
    if (pose) {
      // Seamless frame: the pose inside the chunk builds it synchronously (restore path).
      instance.setPlayerPose?.({ x: pose.x, z: pose.z, facingY: pose.facingY ?? 0 });
      instance.setPlayerState?.({ position: { x: pose.x, y: 0, z: pose.z }, facing: pose.facingY ?? 0, moving: false, speed: 0, time: 0 });
    } else if (instance.layout?.spawn) {
      instance.setSpawnPoint?.(instance.layout.spawn);
      instance.setPlayerState?.({
        position: { x: instance.layout.spawn.x, y: 0, z: instance.layout.spawn.z },
        facing: 0, moving: false, speed: 0, time: 0,
      });
    } else {
      instance.setSpawnPoint?.({ x: 0, z: 0 });
    }
    if (!pose) instance.setPlayerPose?.({ x: instance.layout?.spawn?.x ?? 0, z: instance.layout?.spawn?.z ?? 0, facingY: 0 });
    if (instance.ready) await instance.ready;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    for (let i = 0; i < 3; i += 1) instance.update?.(1 / 60);
    // One frame that also refreshes the shadow map (the game refreshes it
    // whenever a caster such as the gardener moves), so `calls`/`triangles`
    // are the worst steady frame: main pass + shadow pass.
    const renderOnce = () => {
      renderer.info.reset();
      shadowPass = { calls: 0, triangles: 0 };
      renderer.shadowMap.needsUpdate = true;
      if (instance.render) instance.render(renderer);
      else renderer.render(instance.scene, instance.camera);
      const { calls, triangles } = renderer.info.render;
      return {
        calls,
        triangles,
        shadowCalls: shadowPass.calls,
        shadowTriangles: shadowPass.triangles,
      };
    };
    // Set the aspect the way the game does (ui-binder syncTownGuides): the camera's
    // aspect, then fitCamera(aspect), which pulls an outer-zone camera back on a
    // portrait screen to keep a minimum visible width. Wide first (a desktop 16:9
    // window sees the most), then the phone frame last, so the canvas a screenshot
    // grabs is the phone one.
    const setAspect = (aspect) => {
      if (instance.camera) {
        instance.camera.aspect = aspect;
        instance.camera.updateProjectionMatrix();
      }
      instance.fitCamera?.(aspect);
      instance.update?.(1 / 60);
    };
    setAspect(16 / 9);
    const wide = renderOnce();
    setAspect(WIDTH / HEIGHT);
    const phone = renderOnce();
    result.scenes[name] = {
      calls: phone.calls,
      triangles: phone.triangles,
      wideCalls: wide.calls,
      wideTriangles: wide.triangles,
      // Breakdown only (already inside calls/triangles above): the shadow pass.
      shadowCalls: phone.shadowCalls,
      shadowTriangles: phone.shadowTriangles,
      wideShadowCalls: wide.shadowCalls,
      wideShadowTriangles: wide.shadowTriangles,
      ...countScene(instance.scene),
    };
    window.__lastScene = instance.scene;
    if (name !== shot) instance.dispose?.();
  } catch (error) {
    result.errors.push(`${name}: ${String(error?.message ?? error).slice(0, 200)}`);
  } finally {
    if (name !== shot) tracker.disposeAll();
  }
}

for (const [name, factory] of Object.entries(outerZones)) {
  if (only && only !== name) continue;
  await measure(name, (tracker) => factory(store, tracker));
}
if (!only || only === 'village') {
  await measure('village', () => createVillageScene({
    renderer,
    quality: resolveArtQuality({ search: `?quality=${quality}` }),
    profile: null,
  }));
}

// The real seamless frame (slice 1, ?seamless=1): the Village with the Meadow
// chunk streamed in, the player just past the x=41 seam so both sides are drawn.
if (!only || only === 'village_meadow') {
  await measure('village_meadow', () => createVillageScene({
    renderer,
    quality: resolveArtQuality({ search: `?quality=${quality}` }),
    profile: null,
    store,
    world: createSeamlessWorldOptions({ store, canEnter: () => true }),
  }), { pose: { x: 41.8, z: -1, facingY: Math.PI / 2 } });
  const seam = result.scenes.village_meadow;
  const base = result.scenes.village;
  if (seam && base && seam.meshes <= base.meshes) result.errors.push('village_meadow: the Meadow chunk was not drawn');
}

window.__sceneBudget = result;
document.title = 'done';
