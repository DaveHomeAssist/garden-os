// Engine interface used by the game layer (garden-os #77 village-trigger-adapter.js).
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createGameState } from '../../game/state.js';
import { resolveNpcPresence } from '../npc-presence.js';
import { createVillageScene } from './village-scene.js';
import { getVillageLayout } from './village-layout.js';

const make = () => createVillageScene({ renderer: null, quality: { tier: 'low', choice: 'low', source: 'test' }, overlayParent: null, loadProps: false });

describe('village engine interface', () => {
  const layout = getVillageLayout();

  it('builds one InstancedMesh per graybox asset part plus one road and one sidewalk mesh', () => {
    const v = make();
    const names = [];
    v.scene.traverse((o) => { if (o.isMesh) names.push(o.name); });
    expect(names.filter((n) => n === 'village-road')).toHaveLength(1);
    expect(names.filter((n) => n === 'village-sidewalk')).toHaveLength(1);
    expect(names.filter((n) => n.startsWith('village-house_graybox-walls-')).length).toBeGreaterThanOrEqual(1);
    expect(names.filter((n) => n === 'village-compost_bin_graybox-bin')).toHaveLength(1);
    expect(names.filter((n) => n === 'village-seed_box_graybox-box')).toHaveLength(1);
    expect(names.filter((n) => n === 'village-market_stand_graybox-stand')).toHaveLength(1);
    expect(names.filter((n) => n === 'town-dressing:opaque')).toHaveLength(1);
    expect(names.filter((n) => n === 'town-dressing:glass')).toHaveLength(1);
    expect(v.getDebugState().instancedKinds.length).toBeGreaterThanOrEqual(10);
    v.dispose();
  });

  it('draws the compost bin as a vertex-coloured town-kit mesh, not a scaled unit box', () => {
    const v = make();
    const mesh = v.scene.getObjectByName('village-compost_bin_graybox-bin');
    expect(mesh).toBeTruthy();
    expect(mesh.material.vertexColors).toBe(true);
    expect(mesh.geometry.attributes.color).toBeTruthy();
    expect(mesh.geometry.attributes.position.count).toBeGreaterThan(36);
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(0, matrix);
    const scale = new THREE.Vector3();
    matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
    expect(scale.x).toBeCloseTo(1);
    expect(scale.y).toBeCloseTo(1);
    expect(scale.z).toBeCloseTo(1);
    v.dispose();
  });

  it('collapses authored house walls to a 0.9 m stub when the cutaway is fully on', () => {
    const v = make();
    const house = layout.entries.find((entry) => entry.id === 'house_home');
    const mesh = v.scene.children.find((child) => child.userData?.villageEntries?.some((entry) => entry.id === 'house_home') && child.name.includes('walls'));
    expect(mesh).toBeTruthy();
    const index = mesh.userData.villageEntries.findIndex((entry) => entry.id === 'house_home');
    v.setPlayerPose({ x: house.x, z: house.z - 5, facingY: 0 });
    for (let i = 0; i < 120; i += 1) v.update(1 / 30);
    expect(v.getDebugState().cutaway).toBeGreaterThan(0);
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(index, matrix);
    const scale = new THREE.Vector3();
    matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
    mesh.geometry.computeBoundingBox();
    const authoredH = mesh.geometry.boundingBox.max.y;
    expect(scale.y * authoredH).toBeLessThan(1.05);
    expect(scale.y * authoredH).toBeGreaterThan(0.7);
    v.dispose();
  });

  it('hides every cutaway roof while the camera looks inside, then restores it', () => {
    const v = make();
    const ids = ['house_home', 'house_np_1', 'house_np_2', 'house_np_3', 'house_np_4', 'house_np_5', 'house_np_6', 'shop_building', 'tool_shed'];
    const roofsFor = (id) => v.scene.children.filter((child) => (
      child.userData?.villageEntries?.some((entry) => entry.id === id) && child.name.includes('roof')
    ));
    const scaleOf = (mesh, index) => {
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(index, matrix);
      const scale = new THREE.Vector3();
      matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
      return scale;
    };
    ids.forEach((id) => {
      const entry = layout.entries.find((item) => item.id === id);
      expect(entry, id).toBeTruthy();
      const roofs = roofsFor(id);
      expect(roofs.length, id).toBeGreaterThan(0);
      const ahead = entry.footprint.d / 2 + 0.9;
      const poses = [
        { x: entry.x, z: entry.z - 5 },
        { x: entry.x + Math.sin(entry.rotation ?? 0) * ahead, z: entry.z + Math.cos(entry.rotation ?? 0) * ahead },
        { x: entry.x - Math.sin(entry.rotation ?? 0) * ahead, z: entry.z - Math.cos(entry.rotation ?? 0) * ahead },
        { x: entry.x - 5, z: entry.z },
        { x: entry.x + 5, z: entry.z },
      ];
      let cut = 0;
      for (const pose of poses) {
        v.setPlayerPose({ ...pose, facingY: entry.rotation ?? 0 });
        for (let i = 0; i < 120; i += 1) v.update(1 / 30);
        cut = v.getDebugState().cutaway;
        if (cut > 0) break;
      }
      expect(cut, id).toBeGreaterThan(0);
      roofs.forEach((mesh) => {
        const index = mesh.userData.villageEntries.findIndex((item) => item.id === id);
        if (index < 0) return;
        const scale = scaleOf(mesh, index);
        expect(scale.x, `${id} roof x`).toBeLessThan(0.05);
        expect(scale.y, `${id} roof y`).toBeLessThan(0.05);
        expect(scale.z, `${id} roof z`).toBeLessThan(0.05);
      });
    });
    const spawn = layout.spawn;
    v.setPlayerPose({ x: spawn.x, z: spawn.z, facingY: spawn.facing ?? 0 });
    for (let i = 0; i < 120; i += 1) v.update(1 / 30);
    ids.forEach((id) => {
      roofsFor(id).forEach((mesh) => {
        const index = mesh.userData.villageEntries.findIndex((item) => item.id === id);
        if (index < 0) return;
        const scale = scaleOf(mesh, index);
        expect(scale.x, `${id} restored x`).toBeGreaterThan(0.95);
        expect(scale.y, `${id} restored y`).toBeGreaterThan(0.95);
        expect(scale.z, `${id} restored z`).toBeGreaterThan(0.95);
      });
    });
    v.dispose();
  });

  it('getPlayerPose / setPlayerPose snap player and camera without stale triggers', () => {
    const v = make();
    const listener = vi.fn();
    const off = v.onTrigger(listener);
    expect(typeof off).toBe('function');
    const handler = vi.fn();
    v.setPoseHandler(handler);
    const home = layout.interactables.find((i) => i.type === 'enter_plot');
    // stand in the plot: one enter
    v.setPlayerState({ position: { x: home.position.x + 3, z: home.position.z }, facing: 0 });
    v.update(1 / 60);
    v.setPlayerState({ position: { ...home.position }, facing: 0 });
    v.update(1 / 60);
    expect(listener).toHaveBeenCalledWith('enter', expect.objectContaining({ id: 'plot_home', type: 'enter_plot', exit: home.exit }));
    const calls = listener.mock.calls.length;
    // Back to village: snap to the exit spot, camera follows instantly, no leave/enter fires
    v.setPlayerPose(home.exit);
    expect(v.getPlayerPose()).toEqual({ x: home.exit.x, z: home.exit.z, facingY: home.exit.facingY });
    expect(handler).toHaveBeenCalledWith({ x: home.exit.x, z: home.exit.z, facingY: home.exit.facingY });
    const cam = v.camera.position;
    expect(Math.abs(cam.x - home.exit.x)).toBeLessThan(0.01);
    v.setPlayerState({ position: { x: home.exit.x, z: home.exit.z }, facing: home.exit.facingY });
    v.update(1 / 60);
    expect(listener.mock.calls.length).toBe(calls);
    off();
    v.dispose();
  });

  it('accepts registerInteractables([{ id, type, prompt }]) and ignores the ZoneManager function form', () => {
    const v = make();
    v.registerInteractables([{ id: 'seed_box', type: 'open_seeds', prompt: 'Seed box' }]);
    expect(v.getRegisteredInteractables()).toEqual([{ id: 'seed_box', type: 'open_seeds', prompt: 'Seed box' }]);
    const register = vi.fn();
    v.registerInteractables(register);
    expect(register).not.toHaveBeenCalled();
    v.dispose();
  });

  it('every plot carries an exit sidewalk spot', () => {
    const plots = layout.interactables.filter((i) => i.type === 'enter_plot' || i.type === 'neighbour_plot_reserved');
    expect(plots).toHaveLength(7);
    plots.forEach((p) => expect(p.exit).toEqual(expect.objectContaining({ x: expect.any(Number), z: expect.any(Number), facingY: expect.any(Number) })));
  });

  it('a tap on the shop stand picks the stand (its trigger anchor), not the ground behind it', () => {
    const v = make();
    const shop = layout.interactables.find((i) => i.type === 'open_shop');
    v.setPlayerPose({ x: shop.position.x, z: shop.position.z, facingY: 0 });
    v.update(1 / 60);
    v.scene.updateMatrixWorld(true);
    v.camera.updateMatrixWorld(true);
    const el = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    const toScreen = (p) => {
      const ndc = new THREE.Vector3(p.x, p.y, p.z).project(v.camera);
      return [((ndc.x + 1) / 2) * 800, ((1 - ndc.y) / 2) * 600];
    };
    const [sx, sy] = toScreen({ x: shop.objectPosition.x, y: 0.6, z: shop.objectPosition.z });
    const picked = v.pickGround(sx, sy, el);
    expect(picked).toEqual(expect.objectContaining({ interactableId: shop.id, x: shop.position.x, z: shop.position.z }));
    const gus = layout.entries.find((entry) => entry.id === 'gus_house');
    v.setPlayerPose({ x: gus.x, z: gus.z + 6, facingY: 0 });
    v.update(1 / 60);
    v.scene.updateMatrixWorld(true);
    v.camera.updateMatrixWorld(true);
    const [hx, hy] = toScreen({ x: gus.x, y: 1.2, z: gus.z });
    const housePick = v.pickGround(hx, hy, el);
    expect(housePick?.objectId).toBe('gus_house');
    expect(Math.hypot(housePick.x - gus.x, housePick.z - gus.z)).toBeLessThan(gus.footprint.w);
    // Open ground still returns a plain ground point
    const ground = v.pickGround(400, 599, el);
    expect(ground?.interactableId).toBeUndefined();
    v.dispose();
  });
  it('a tap on plot soil walks to the tapped spot, not the plot trigger centre (live playtest 2026-10-28)', () => {
    const v = make();
    const home = layout.interactables.find((i) => i.id === 'plot_home');
    const el = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    const toScreen = (p) => {
      const ndc = new THREE.Vector3(p.x, p.y, p.z).project(v.camera);
      return [((ndc.x + 1) / 2) * 800, ((1 - ndc.y) / 2) * 600];
    };
    const check = (standAt, target) => {
      v.setPlayerPose({ x: standAt.x, z: standAt.z, facingY: 0 });
      v.update(1 / 60);
      v.scene.updateMatrixWorld(true);
      v.camera.updateMatrixWorld(true);
      const [sx, sy] = toScreen({ x: target.x, y: 0.05, z: target.z });
      const picked = v.pickGround(sx, sy, el);
      expect(picked?.interactableId).toBeUndefined();
      expect(Math.hypot(picked.x - target.x, picked.z - target.z)).toBeLessThan(0.1);
    };
    // standing on the exit sidewalk, tapping 2.8 m into the plot (first tap after arrival)
    const ex = home.exit;
    const dx = home.position.x - ex.x; const dz = home.position.z - ex.z; const dl = Math.hypot(dx, dz);
    check(ex, { x: ex.x + (dx / dl) * 2.8, z: ex.z + (dz / dl) * 2.8 });
    // standing inside a neighbour plot, tapping 2 m away on the same soil
    const np = layout.interactables.find((i) => i.type === 'neighbour_plot_reserved');
    check({ x: np.position.x + 1, z: np.position.z + 1 }, { x: np.position.x - 1, z: np.position.z + 2.5 });
    v.dispose();
  });

  it('stands a story\'s Gus and Lila on their street spots, with a talk trigger', () => {
    const state = createGameState();
    const v = createVillageScene({
      renderer: null,
      quality: { tier: 'low', choice: 'low', source: 'test' },
      overlayParent: null,
      loadProps: false,
      store: { getState: () => state },
    });
    for (const npcId of ['old_gus', 'lila']) {
      const spot = resolveNpcPresence(npcId, state);
      expect(spot.zone).toBe('village');
      const figure = v.npcFigures.find((entry) => entry.npcId === npcId);
      expect(figure.getPosition()).toMatchObject({ x: spot.position.x, z: spot.position.z });
      v.setPlayerPose({ x: spot.position.x, z: spot.position.z, facingY: 0 });
      const inside = v.getInsideTriggers().find((trigger) => trigger.npcId === npcId);
      expect(inside).toMatchObject({ type: 'talk_npc', npcId });
    }
    v.dispose();
  });

  it('refreshes the shadow map when the gardener moves, not every still frame', () => {
    // The game renderer has shadowMap.autoUpdate = false. The Village has to
    // set needsUpdate when a caster (or the sun) moves, or her shadow freezes.
    const target = {
      toneMapping: 0,
      toneMappingExposure: 1,
      shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false },
      render() {},
    };
    const v = createVillageScene({
      renderer: null,
      quality: { tier: 'high', choice: 'high', source: 'test' },
      overlayParent: null,
      loadProps: false,
    });
    const spawn = layout.spawn;
    v.setPlayerPose({ x: spawn.x, z: spawn.z, facingY: spawn.facing ?? 0 });
    for (let i = 0; i < 45; i += 1) {
      target.shadowMap.needsUpdate = false;
      v.update(1 / 60);
      v.render(target);
    }
    expect(target.shadowMap.needsUpdate).toBe(false);
    v.setPlayerState({
      position: { x: spawn.x + 2.5, y: 0, z: spawn.z + 1.5 },
      facing: 0.8,
      moving: true,
      speed: 2,
      time: 1,
    });
    v.update(1 / 60);
    v.render(target);
    expect(target.shadowMap.needsUpdate).toBe(true);
    v.dispose();
  });
});
