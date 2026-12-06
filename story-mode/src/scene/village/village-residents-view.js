/**
 * Primitive beds and neighbour figures for Village V0.
 * Same low-poly figures as the story zones. No glTF rigs.
 */
import * as THREE from 'three';
import { getNPC } from '../../data/npcs.js';
import { createNpcFigure } from '../npc-figure.js';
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

function addBeds(scene, plot, beds, disposables) {
  const group = new THREE.Group();
  group.name = `village-neighbour-beds:${plot.plotId ?? plot.id}`;
  const list = beds?.length ? beds : [{ cropId: 'bed', name: 'Bed' }];
  list.slice(0, 4).forEach((bed, index) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.16, 0.55),
      new THREE.MeshStandardMaterial({ color: bedColor(bed.cropId, index), roughness: 0.95, metalness: 0 }),
    );
    mesh.name = 'village-neighbour-bed';
    const column = index % 2;
    const row = Math.floor(index / 2);
    mesh.position.set(-0.7 + column * 1.4, 0.1, -0.45 + row * 0.9);
    group.add(mesh);
    disposables.push(mesh.geometry, mesh.material);
  });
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
