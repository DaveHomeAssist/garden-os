/**
 * Cedar raised beds and neighbour figures for Village V0.
 * Neighbours use the stylised baked rig from npc-figure.js. No glTF rigs.
 */
import * as THREE from 'three';
import { getNPC } from '../../data/npcs.js';
import { createNpcFigure } from '../npc-figure.js';
import { bakeVertexColoured, getVertexColourMaterial, openBottomBox } from '../vertex-colour-bake.js';
import { subscribeVillageMarkers } from '../../game/village/village-npc-bridge.js';
import { listVillageResidents } from '../../game/village/village-residents.js';
import { getNPCsPresentInZone } from '../npc-presence.js';

const BED_COLORS = [0xc45c26, 0x3d7a4f, 0xe8c84a, 0x6b4b30, 0x8b4595, 0x3d6b8a, 0xd9733b, 0x7a8f4a];

function hashString(value) {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = ((h * 31) + value.charCodeAt(i)) >>> 0;
  return h;
}

function bedColor(cropId, index) {
  return BED_COLORS[(hashString(String(cropId ?? index)) + index) % BED_COLORS.length];
}

const CEDAR = [0xa8643a, 0x965530];
const CEDAR_POST = 0x7a4426;
const SOIL = 0x4a3222;
const LEAF = [0x4f8a3a, 0x6aa84f, 0x3d7a3a];
const BED_W = 1.15;
const BED_D = 0.55;
const BOARD = 0.05;
const BOARD_H = 0.16;

/**
 * One cedar raised bed (plank sides, corner posts, soil, leafy clumps with a
 * crop-coloured accent) as [geometry, hex] parts centred on (cx, cz).
 */
function cedarBedParts(cx, cz, cropColor, seed) {
  const parts = [];
  const put = (g, x, y, z, hex) => { g.translate(cx + x, y, cz + z); parts.push([g, hex]); };
  [-1, 1].forEach((side, i) => {
    put(openBottomBox(BED_W, BOARD_H, BOARD), 0, BOARD_H / 2, side * (BED_D / 2 - BOARD / 2), CEDAR[i]);
    put(openBottomBox(BOARD, BOARD_H, BED_D - BOARD * 2), side * (BED_W / 2 - BOARD / 2), BOARD_H / 2, 0, CEDAR[1 - i]);
  });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    put(openBottomBox(0.07, 0.2, 0.07), sx * (BED_W / 2 - 0.02), 0.1, sz * (BED_D / 2 - 0.02), CEDAR_POST);
  });
  const soil = new THREE.PlaneGeometry(BED_W - BOARD * 2, BED_D - BOARD * 2);
  soil.rotateX(-Math.PI / 2);
  put(soil, 0, 0.13, 0, SOIL);
  [-0.33, 0, 0.33].forEach((x, i) => {
    const clump = new THREE.IcosahedronGeometry(0.12, 0);
    clump.rotateY(((seed + i * 7) % 10) * 0.6);
    clump.scale(1, 0.72 + ((seed + i) % 3) * 0.08, 0.95);
    put(clump, x, 0.18, ((seed + i) % 2 ? 0.03 : -0.03), LEAF[(seed + i) % LEAF.length]);
  });
  [-0.2, 0.18].forEach((x, i) => {
    const accent = new THREE.OctahedronGeometry(0.04, 0);
    put(accent, x, 0.25, i ? -0.05 : 0.06, cropColor);
  });
  return parts;
}

/**
 * Neighbour beds: up to four cedar raised beds per plot, baked into one
 * vertex-coloured mesh on the shared material (one draw per plot instead of
 * one per bed). Same slots, footprint and crop colours as the old slabs.
 */
function addBeds(scene, plot, beds, disposables) {
  const group = new THREE.Group();
  group.name = `village-neighbour-beds:${plot.plotId ?? plot.id}`;
  const list = beds?.length ? beds : [{ cropId: 'bed', name: 'Bed' }];
  const parts = [];
  list.slice(0, 4).forEach((bed, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const seed = hashString(String(bed.cropId ?? index)) + index;
    parts.push(...cedarBedParts(-0.7 + column * 1.4, -0.45 + row * 0.9, bedColor(bed.cropId, index), seed));
  });
  const mesh = new THREE.Mesh(bakeVertexColoured(parts), getVertexColourMaterial());
  mesh.name = 'village-neighbour-bed';
  mesh.userData.bedCount = Math.min(list.length, 4);
  mesh.userData.crops = list.slice(0, 4).map((bed) => bed.cropId ?? null);
  group.add(mesh);
  disposables.push(mesh.geometry);
  group.position.set(plot.x ?? plot.position?.x ?? 0, 0, plot.z ?? plot.position?.z ?? 0);
  group.rotation.y = plot.rotation ?? 0;
  scene.add(group);
  return group;
}

/**
 * @returns figures, talk interactables, update, dispose, setMarkers
 */
export function mountVillageResidents({ scene, layout, context = {} } = {}) {
  const residents = listVillageResidents(layout, context);
  const figures = [];
  const interactables = [];
  const disposables = [];
  const groups = [];

  residents.forEach((resident) => {
    if (resident.plot) {
      groups.push(addBeds(scene, resident.plot, resident.snapshot?.beds, disposables));
    }
    const npc = resident.npcId ? getNPC(resident.npcId) : null;
    if (!npc) return;
    const figure = createNpcFigure(npc, resident.position, {
      wander: resident.wander,
      scale: resident.npcId === 'old_gus' ? 1.0 : 0.9,
      label: resident.label,
    });
    scene.add(figure.group);
    figures.push(figure);
    interactables.push({
      id: `talk_${resident.npcId}`,
      type: 'talk_npc',
      position: { x: resident.position.x, y: 0, z: resident.position.z },
      radius: 1.15,
      prompt: `Talk to ${npc.name}`,
      npcId: resident.npcId,
    });
  });

  function setMarkers(statuses = {}) {
    figures.forEach((figure) => figure.setMarker(statuses?.[figure.npcId] ?? null));
  }

  const unsubscribe = subscribeVillageMarkers(setMarkers);

  return {
    figures,
    interactables,
    setMarkers,
    update(dt, playerPosition) {
      figures.forEach((figure) => figure.update(dt, playerPosition));
    },
    dispose() {
      unsubscribe();
      figures.forEach((figure) => {
        figure.dispose();
        figure.group.removeFromParent();
      });
      groups.forEach((group) => group.removeFromParent());
      disposables.forEach((item) => item.dispose?.());
    },
  };
}

/**
 * Story neighbours stand on their schedule spots (the street south of home),
 * not on the Free Play garden plots. Talk triggers use the same ids the
 * village router already forwards to the quest UI.
 */
export function mountStoryNeighbours({ scene, state } = {}) {
  const figures = [];
  const interactables = [];
  getNPCsPresentInZone('village', state).forEach((npc) => {
    const position = npc.activeSchedule?.position;
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return;
    const figure = createNpcFigure(npc, position, { wander: false, label: npc.name });
    scene.add(figure.group);
    figures.push(figure);
    interactables.push({
      id: `talk_${npc.id}`,
      type: 'talk_npc',
      position: { x: position.x, y: 0, z: position.z },
      radius: 1.2,
      prompt: `Talk to ${npc.name}`,
      npcId: npc.id,
    });
  });

  function setMarkers(statuses = {}) {
    figures.forEach((figure) => figure.setMarker(statuses?.[figure.npcId] ?? null));
  }

  const unsubscribe = subscribeVillageMarkers(setMarkers);
  return {
    figures,
    interactables,
    setMarkers,
    update(dt, playerPosition) {
      figures.forEach((figure) => figure.update(dt, playerPosition));
    },
    dispose() {
      unsubscribe();
      figures.forEach((figure) => {
        figure.dispose();
        figure.group.removeFromParent();
      });
    },
  };
}
