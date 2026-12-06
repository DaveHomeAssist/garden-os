import * as THREE from 'three';
import { SEASON_PALETTE, applyBase } from './season-palette.js';
import { WORLD_MAP, getZoneExitPoints } from './world-zone-contract.js';

import { getNPCsPresentInZone } from '../npc-presence.js';
import { getQuestSitesForZone } from '../../data/quest-sites.js';
import { makeQuestSiteMesh } from './zone-interactables.js';
import { createNpcFigure } from '../npc-figure.js';
import { createPlayerCharacter } from '../player-character.js';
import { nearestPointOutsideBlockers } from '../../game/walk-autopilot.js';
import { createZoneFollowCamera } from './zone-camera.js';
import { buildTownDressing } from '../props/town-props.js';

// Where this zone puts the shared town props: houses on their WORLD_MAP
// blockers, props on their forage spots. Any zone can carry a table like this.
export const NEIGHBORHOOD_DRESSING = Object.freeze({
  houses: [
    { blocker: 'house_west', style: 'gus', door: 'east' },
    { blocker: 'house_east', style: 'maya', door: 'west' },
    { blocker: 'cottage_south', style: 'lila', door: 'front' },
  ],
  props: [
    { kind: 'corner_bed', spot: 'neighborhood_corner_bed', fallback: { x: 2.8, z: 4.8 } },
    { kind: 'mailbox_row', spot: 'neighborhood_mailbox_mint', fallback: { x: -4.8, z: 0.2 } },
    { kind: 'curb_stones', spot: 'neighborhood_curb_stones', fallback: { x: 5.3, z: -2.4 } },
  ],
});

const NPC_CLEARANCE = 0.32;
const PLAYER_SCALE = 1.35;
// Small, deterministic ambles for the street neighbors (metres from home).
const NPC_WANDER = {
  neighbor_pat: [{ dx: 0.5, dz: 0 }],
  neighbor_sam: [{ dx: 0, dz: 0.5 }],
  neighbor_jo: [{ dx: 0.45, dz: 0.2 }],
  neighbor_robin: [{ dx: 0.3, dz: -0.4 }],
  old_gus: [{ dx: 0.35, dz: -0.3 }],
};

function neighborhoodBlockers() {
  return (WORLD_MAP?.zones?.neighborhood?.blockers ?? []).map(({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ }));
}

/** Where a figure can actually stand: schedule slots inside a house footprint are pushed to its edge. */
export function npcStandPosition(position, blockers = neighborhoodBlockers()) {
  return nearestPointOutsideBlockers(position.x, position.z, blockers, NPC_CLEARANCE);
}

function wanderPoints(npcId, home, blockers) {
  return (NPC_WANDER[npcId] ?? [])
    .map(({ dx, dz }) => ({ x: home.x + dx, z: home.z + dz }))
    .filter((point) => {
      const pushed = nearestPointOutsideBlockers(point.x, point.z, blockers, NPC_CLEARANCE);
      return Math.abs(pushed.x - point.x) < 1e-6 && Math.abs(pushed.z - point.z) < 1e-6
        && Math.abs(point.x) < 7.5 && Math.abs(point.z) < 7.5;
    });
}

function makeBox(tracker, size, color, position) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 }),
  );
  mesh.position.set(position.x, position.y, position.z);
  tracker.track(mesh);
  return mesh;
}

function makeTree(tracker, x, z, season) {
  const group = new THREE.Group();
  const foliageColors = {
    spring: 0x7ebc63,
    summer: 0x4d8d43,
    fall: 0xc46f2b,
    winter: 0x7b7f88,
  };

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 1.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x5d3b22, roughness: 1 }),
  );
  trunk.position.y = 0.6;
  group.add(trunk);

  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(0.7, 1.5, 7),
    new THREE.MeshStandardMaterial({ color: foliageColors[season] ?? foliageColors.spring, roughness: 1 }),
  );
  crown.position.y = 1.65;
  group.add(crown);

  group.position.set(x, 0, z);
  tracker.track(group);
  return group;
}

export function createNeighborhood(store, tracker, npcRegistry = null) {
  const state = store.getState();
  const season = state.season?.season ?? state.campaign?.currentSeason ?? 'spring';
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc7d2b0);
  scene.fog = new THREE.FogExp2(0xc7d2b0, 0.025);

  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
  const followCamera = createZoneFollowCamera(camera, {
    clampX: 4.6,
    clampZ: 4.6,
    minSpanWidth: 14,
  });

  const hemi = new THREE.HemisphereLight(0xf5f1da, 0x546244, 1.1);
  const sun = new THREE.DirectionalLight(0xfff3d6, 0.9);
  sun.position.set(5, 8, 3);
  scene.add(hemi, sun);

  const root = new THREE.Group();
  scene.add(root);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.MeshStandardMaterial({ color: 0x79986d, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);

  const pathMaterial = new THREE.MeshStandardMaterial({ color: 0xb39163, roughness: 1 });
  const verticalPath = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 12), pathMaterial);
  verticalPath.rotation.x = -Math.PI / 2;
  verticalPath.position.y = 0.01;
  root.add(verticalPath);
  const horizontalPath = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.8), pathMaterial);
  horizontalPath.rotation.x = -Math.PI / 2;
  horizontalPath.position.set(0, 0.01, 1.4);
  root.add(horizontalPath);

  // Houses, the corner bed and the forage props from the shared town kit:
  // each sits on its WORLD_MAP.json blocker or forage spot, so what you see
  // is what you bump into and what the minimap draws.
  buildTownDressing(NEIGHBORHOOD_DRESSING, WORLD_MAP?.zones?.neighborhood).forEach((prop) => {
    tracker.track(prop);
    root.add(prop);
  });

  const archLeft = makeBox(tracker, { x: 0.18, y: 1.8, z: 0.18 }, 0x5d3b22, { x: 0.7, y: 0.9, z: 7.1 });
  const archRight = makeBox(tracker, { x: 0.18, y: 1.8, z: 0.18 }, 0x5d3b22, { x: -0.7, y: 0.9, z: 7.1 });
  const archTop = makeBox(tracker, { x: 1.6, y: 0.18, z: 0.18 }, 0x5d3b22, { x: 0, y: 1.75, z: 7.1 });
  root.add(archLeft, archRight, archTop);
  const sign = globalThis.document?.createElement('canvas');
  if (sign) {
    sign.width = 256;
    sign.height = 64;
  }
  const signContext = sign?.getContext('2d');
  if (signContext) {
    signContext.fillStyle = '#5d3b22';
    signContext.fillRect(0, 0, sign.width, sign.height);
    signContext.fillStyle = '#f7f2ea';
    signContext.font = 'bold 36px sans-serif';
    signContext.textAlign = 'center';
    signContext.textBaseline = 'middle';
    signContext.fillText(WORLD_MAP.zones.player_plot.name, sign.width / 2, sign.height / 2);
    const texture = new THREE.CanvasTexture(sign);
    texture.colorSpace = THREE.SRGBColorSpace;
    const signboard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.39),
      new THREE.MeshBasicMaterial({ map: texture }),
    );
    // Mount the label in front of the beam on the follow camera's positive-Z side.
    signboard.position.set(0, 1.87, 7.21);
    tracker.track(signboard);
    root.add(signboard);
  }

  [
    [-7, -7], [-7, 7], [7, -7], [7, 7], [-1, 7], [6, -2], [-6, 1],
  ].forEach(([x, z]) => root.add(makeTree(tracker, x, z, season)));

  getQuestSitesForZone('neighborhood').forEach((site) => root.add(makeQuestSiteMesh(site)));

  const interactables = [];
  // NPCs whose scheduled zone is still locked (or empty) wait here; see npc-presence.js.
  const npcs = npcRegistry
    ? npcRegistry.getNPCsInZone('neighborhood', season)
    : getNPCsPresentInZone('neighborhood', state);
  const blockers = neighborhoodBlockers();
  const figures = npcs.map((npc) => {
    const home = npcStandPosition(npc.activeSchedule.position, blockers);
    const figure = createNpcFigure(npc, home, { wander: wanderPoints(npc.id, home, blockers) });
    tracker.track(figure.group);
    root.add(figure.group);
    interactables.push({
      id: `npc_${npc.id}`,
      npcId: npc.id,
      label: npc.name,
      position: { ...home },
      slotPosition: { ...npc.activeSchedule.position },
      radius: 1.2,
    });
    return figure;
  });

  // The gardener, drawn here too (the Neighborhood used to have no player
  // model at all, so walking around it was invisible).
  const player = createPlayerCharacter(tracker, state.campaign?.playerProfile ?? null);
  player.group.scale.setScalar(PLAYER_SCALE);
  root.add(player.group);
  let playerSnapshot = null;

  getZoneExitPoints('neighborhood').forEach((exit) => {
    interactables.push({
      id: exit.id,
      type: 'exit',
      label: exit.destination,
      position: { ...exit.position },
      radius: 1.4,
      destination: exit.destination,
    });
  });

  // Collect tree crowns for seasonal recoloring
  const crowns = root.children.filter(c => c.isGroup && c.children.length === 2)
    .map(g => g.children.find(m => m.geometry?.type === 'ConeGeometry')).filter(Boolean);

  tracker.track(root);

  let time = 0;
  let spawnPoint = { x: 0, z: 0 };
  let playerPosition = { ...spawnPoint };
  return {
    scene,
    camera,
    interactables,
    spawnPoints: { ...spawnPoint },
    setSpawnPoint(point) {
      if (point) {
        spawnPoint = { ...point };
        playerPosition = { ...point };
        followCamera.snap(playerPosition);
      }
    },
    npcFigures: figures,
    /**
     * Keep the whole street in view on narrow (portrait phone) screens while
     * smoothly following the player as they walk around the neighborhood.
     */
    fitCamera(aspect) {
      followCamera.fit(aspect);
    },
    getPlayerPosition() {
      return { ...playerPosition };
    },
    setPlayerPosition(position) {
      if (position) {
        playerPosition = { ...position };
        if (!playerSnapshot) player.update({ position: { ...position, y: 0 }, facing: Math.PI, moving: false, speed: 0, time });
      }
    },
    setPlayerState(snapshot) {
      if (!snapshot?.position) return;
      playerPosition = { x: snapshot.position.x, z: snapshot.position.z };
      playerSnapshot = snapshot;
      player.update({ ...snapshot, position: { x: snapshot.position.x, y: 0, z: snapshot.position.z } }, 0);
    },
    playPlayerAction(kind, opts = {}) {
      const reducedMotion = opts.reducedMotion
        ?? Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      return player.playAction?.(kind, { target: opts.target ?? null, reducedMotion, duration: opts.duration }) ?? null;
    },
    getPlayerActionKind: () => player.getActionKind?.() ?? null,
    /** statuses: { [npcId]: 'offer' | 'ready' | null } */
    setNpcMarkers(statuses = {}) {
      figures.forEach((figure) => figure.setMarker(statuses[figure.npcId] ?? null));
    },
    getNpcDebug() {
      return figures.map((figure) => ({ npcId: figure.npcId, position: figure.getPosition(), marker: figure.getMarker() }));
    },
    setSeason(s) {
      const season = s || 'spring';
      applyBase(this, season, ground, hemi, scene.fog);
      crowns.forEach(c => {
        c.material.color.setHex(SEASON_PALETTE.foliage[season]);
        c.visible = season !== 'winter';
      });
    },
    update(dt) {
      time += dt;
      if (playerSnapshot) {
        player.update({ ...playerSnapshot, position: { x: playerPosition.x, y: 0, z: playerPosition.z } }, dt);
      } else {
        player.update({ position: { x: playerPosition.x, y: 0, z: playerPosition.z }, facing: Math.PI, moving: false, speed: 0, time }, dt);
      }
      figures.forEach((figure) => figure.update(dt, playerPosition));
      followCamera.update(dt, playerPosition);
    },
    registerInteractables(register) {
      if (typeof register !== 'function') return;
      interactables.forEach((entry) => register(entry));
    },
    dispose() {
      figures.forEach((figure) => figure.dispose());
      tracker.disposeObject(root);
    },
  };
}
