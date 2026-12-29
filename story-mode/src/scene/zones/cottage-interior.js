/**
 * Playable V1 Cottage Interior ("Kitchen & Mudroom").
 *
 * A warm, sunlit single-room interior entered from the backyard stepping stones
 * (`player_plot` back door). Gives physical in-world homes to five existing
 * Garden OS systems:
 *  - Kitchen Counter & Stove -> Recipes / Crafting
 *  - Keepsake Mantel Shelf   -> Unlocked Keepsakes (with 3D shelf trophies)
 *  - Garden Journal Desk     -> Season Journal archive
 *  - Mudroom Wardrobe Mirror -> Gardener Profile customizer (updates live!)
 *  - Calvin's Hearth Bed     -> Inspect & Pet Calvin indoors
 */
import * as THREE from 'three';
import { createPlayerCharacter } from '../player-character.js';
import { createZoneFollowCamera } from './zone-camera.js';
import { zoneFollowCameraApi } from '../camera-feel.js';

export const COTTAGE_ZONE_ID = 'cottage_interior';

export const COTTAGE_BOUNDS = Object.freeze({
  minX: -4.3,
  maxX: 4.3,
  minZ: -3.0,
  maxZ: 3.25,
});

export const COTTAGE_SPAWN = Object.freeze({ x: 0, y: 0, z: 2.55 });

/** Spot just outside the cottage back door on the stepping-stone path in `player_plot`. */
export const COTTAGE_OUTSIDE_DOOR = Object.freeze({ x: -2.89, y: 0, z: -5.25 });

export const COTTAGE_BLOCKERS = Object.freeze([
  // North-west kitchen counter & stove
  { id: 'cottage_counter', minX: -4.6, maxX: -1.7, minZ: -3.9, maxZ: -2.45 },
  // North-east brick hearth & keepsake mantel
  { id: 'cottage_hearth', minX: 1.85, maxX: 4.6, minZ: -3.9, maxZ: -2.5 },
  // Center farmhouse kitchen table
  { id: 'cottage_table', minX: -0.95, maxX: 0.95, minZ: -1.05, maxZ: 0.05 },
  // West wall garden journal desk
  { id: 'cottage_desk', minX: -4.65, maxX: -3.25, minZ: -0.25, maxZ: 1.55 },
  // East wall mudroom wardrobe & mirror
  { id: 'cottage_wardrobe', minX: 3.35, maxX: 4.65, minZ: 0.35, maxZ: 2.0 },
]);

export const COTTAGE_STATIONS = Object.freeze([
  {
    id: 'cottage_kitchen',
    kind: 'crafting',
    label: 'Cook & Craft Recipes',
    position: { x: -3.1, y: 0, z: -2.1 },
    radius: 1.35,
  },
  {
    id: 'cottage_keepsakes',
    kind: 'keepsakes',
    label: 'Inspect Keepsake Shelf',
    position: { x: 3.2, y: 0, z: -2.1 },
    radius: 1.35,
  },
  {
    id: 'cottage_calvin',
    kind: 'calvin',
    label: 'Inspect Calvin',
    position: { x: 2.45, y: 0, z: -1.15 },
    radius: 1.35,
  },
  {
    id: 'cottage_journal',
    kind: 'journal',
    label: 'Read Garden Journal',
    position: { x: -2.9, y: 0, z: 0.65 },
    radius: 1.3,
  },
  {
    id: 'cottage_wardrobe',
    kind: 'profile',
    label: 'Change Gardener Look',
    position: { x: 2.95, y: 0, z: 1.15 },
    radius: 1.3,
  },
  {
    id: 'cottage_exit',
    kind: 'exit',
    label: 'Step Outside to Your Garden',
    destination: 'player_plot',
    spawnPoint: COTTAGE_OUTSIDE_DOOR,
    position: { x: 0, y: 0, z: 3.05 },
    radius: 1.35,
  },
]);

const WINDOW_SKY_COLORS = {
  spring: 0x9fd0ee,
  summer: 0x7bc2f5,
  fall: 0xe3b87e,
  winter: 0xdbe6f0,
};

/**
 * The room follows the year outside: a barely-lit hearth and bright sun in
 * summer, a roaring fire and a low gold sun in fall, a fire-lit room under pale
 * light in winter. Spring is the original look (hearth 1.35, sun 0.95).
 * `sun`/`hemi` are light colours, `patch` the sunlit floor patch.
 */
export const COTTAGE_SEASON_AMBIANCE = Object.freeze({
  spring: Object.freeze({ hearth: 1.35, sun: 0xfff1cc, sunPower: 0.95, hemi: 0xfff4df, hemiPower: 1.15, patch: 0xfff5cf, patchOpacity: 0.14 }),
  summer: Object.freeze({ hearth: 0.8, sun: 0xfff6d0, sunPower: 1.2, hemi: 0xfffbe8, hemiPower: 1.28, patch: 0xfff8d8, patchOpacity: 0.2 }),
  fall: Object.freeze({ hearth: 1.65, sun: 0xffd59a, sunPower: 0.8, hemi: 0xffe3bd, hemiPower: 1.05, patch: 0xffd9a0, patchOpacity: 0.12 }),
  winter: Object.freeze({ hearth: 2.0, sun: 0xdbe8ff, sunPower: 0.6, hemi: 0xe6eeff, hemiPower: 0.95, patch: 0xdce8f8, patchOpacity: 0.08 }),
});

const PLAYER_SCALE = 1.25;

function box(w, h, d, color, { roughness = 0.88, metalness = 0, emissive = null, emissiveIntensity = 0 } = {}) {
  const matOpts = { color, roughness, metalness };
  if (emissive != null) {
    matOpts.emissive = emissive;
    matOpts.emissiveIntensity = emissiveIntensity;
  }
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial(matOpts));
}

function buildIndoorCalvin() {
  const group = new THREE.Group();
  group.name = 'cottage-calvin-bed';

  // Cozy quilted dog bed
  const cushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.6, 0.14, 18),
    new THREE.MeshStandardMaterial({ color: 0xb65239, roughness: 0.94 }),
  );
  cushion.position.y = 0.07;
  group.add(cushion);

  const innerPad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.48, 0.1, 16),
    new THREE.MeshStandardMaterial({ color: 0xefe3c6, roughness: 0.95 }),
  );
  innerPad.position.y = 0.11;
  group.add(innerPad);

  // Curled stylized Old English Sheepdog (white head/chest, charcoal-grey saddle)
  const dog = new THREE.Group();
  dog.name = 'cottage-calvin';
  dog.position.set(0, 0.15, 0);
  dog.rotation.y = -0.55;
  group.add(dog);

  const whiteFur = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.92 });
  const darkFur = new THREE.MeshStandardMaterial({ color: 0x4b4e54, roughness: 0.94 });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0x221b18, roughness: 0.4 });
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xe27a88, roughness: 0.65 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.28, 6, 12), darkFur);
  body.rotation.z = Math.PI / 2;
  body.scale.set(1, 1, 0.92);
  body.position.set(-0.04, 0.14, 0);
  dog.add(body);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), whiteFur);
  chest.position.set(0.15, 0.16, 0.02);
  dog.add(chest);

  const headPivot = new THREE.Group();
  headPivot.position.set(0.24, 0.3, 0.04);
  dog.add(headPivot);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), whiteFur);
  skull.scale.set(1.04, 0.96, 1.0);
  headPivot.add(skull);

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), whiteFur);
  muzzle.position.set(0.1, -0.03, 0);
  headPivot.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), noseMat);
  nose.position.set(0.175, -0.015, 0);
  headPivot.add(nose);

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), tongueMat);
  tongue.scale.set(1.1, 0.5, 0.85);
  tongue.position.set(0.155, -0.075, 0);
  tongue.visible = false;
  headPivot.add(tongue);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.09, 4, 8), whiteFur);
    ear.position.set(-0.02, -0.03, side * 0.13);
    ear.rotation.x = side * 0.25;
    headPivot.add(ear);
  }

  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.24, 0.18, 0);
  dog.add(tailPivot);

  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 4, 8), whiteFur);
  tail.rotation.z = 0.7;
  tail.position.set(-0.05, 0.05, 0);
  tailPivot.add(tail);

  return { group, dog, headPivot, tailPivot, tongue };
}

export function createCottageInterior(store, tracker) {
  const state = store?.getState?.() ?? { campaign: {}, season: {} };
  const initialSeason = state.season?.season ?? state.campaign?.currentSeason ?? 'spring';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2d241c);

  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 60);
  const followCamera = createZoneFollowCamera(camera, {
    diorama: true,
    headingFollow: false,
    orbit: false,
    baseOffset: { x: 0, y: 6.4, z: 7.4 },
    lookHeight: 0.75,
    clampX: 2.1,
    clampZ: 1.7,
    minSpanWidth: 10.5,
  });

  // Warm cottage lighting
  const hemi = new THREE.HemisphereLight(0xfff4df, 0x6b4e34, 1.15);
  const windowSun = new THREE.DirectionalLight(0xfff1cc, 0.95);
  windowSun.position.set(0.5, 7, -4);
  const hearthLight = new THREE.PointLight(0xff9b42, 1.35, 7.5);
  hearthLight.position.set(3.2, 0.8, -2.5);
  const lampLight = new THREE.PointLight(0xffdd8c, 0.75, 5.5);
  lampLight.position.set(-3.7, 1.55, 0.35);
  scene.add(hemi, windowSun, hearthLight, lampLight);

  const root = new THREE.Group();
  root.name = 'cottage-interior-root';
  scene.add(root);

  // --- Room Shell (10m x 8m) -----------------------------------------------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 8),
    new THREE.MeshStandardMaterial({ color: 0xa4794d, roughness: 0.86 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  // Subtle floorboard seam strips
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x87603a, roughness: 0.92 });
  for (let z = -3.4; z <= 3.4; z += 0.85) {
    const seam = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 0.03), seamMat);
    seam.rotation.x = -Math.PI / 2;
    seam.position.set(0, 0.004, z);
    root.add(seam);
  }

  // Woven centerpiece rug
  const rugOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.75, 0.02, 24),
    new THREE.MeshStandardMaterial({ color: 0x9c4c38, roughness: 0.96 }),
  );
  rugOuter.scale.set(1.3, 1, 0.92);
  rugOuter.position.set(0, 0.01, -0.4);
  root.add(rugOuter);

  const rugInner = new THREE.Mesh(
    new THREE.CylinderGeometry(1.32, 1.32, 0.024, 24),
    new THREE.MeshStandardMaterial({ color: 0xe6d6b4, roughness: 0.96 }),
  );
  rugInner.scale.set(1.3, 1, 0.92);
  rugInner.position.set(0, 0.012, -0.4);
  root.add(rugInner);

  // Back wall (North, z = -4) and side walls (West x = -5, East x = +5)
  const northWall = box(10.2, 3.4, 0.22, 0xf0e4cb, { roughness: 0.94 });
  northWall.position.set(0, 1.7, -4.0);
  root.add(northWall);

  const northWainscot = box(10.0, 1.0, 0.06, 0x8a643f, { roughness: 0.88 });
  northWainscot.position.set(0, 0.5, -3.88);
  root.add(northWainscot);

  const westWall = box(0.22, 3.4, 8.0, 0xe8dac0, { roughness: 0.94 });
  westWall.position.set(-5.0, 1.7, 0);
  root.add(westWall);

  const westWainscot = box(0.06, 1.0, 7.8, 0x825d39, { roughness: 0.88 });
  westWainscot.position.set(-4.88, 0.5, 0);
  root.add(westWainscot);

  const eastWall = box(0.22, 3.4, 8.0, 0xe8dac0, { roughness: 0.94 });
  eastWall.position.set(5.0, 1.7, 0);
  root.add(eastWall);

  const eastWainscot = box(0.06, 1.0, 7.8, 0x825d39, { roughness: 0.88 });
  eastWainscot.position.set(4.88, 0.5, 0);
  root.add(eastWainscot);

  // Sunlit backyard window on north wall
  const windowFrame = box(2.5, 1.55, 0.14, 0xf8f3e6, { roughness: 0.8 });
  windowFrame.position.set(0, 1.95, -3.88);
  root.add(windowFrame);

  const windowSkyMat = new THREE.MeshBasicMaterial({ color: WINDOW_SKY_COLORS[initialSeason] ?? WINDOW_SKY_COLORS.spring });
  const windowGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 1.3), windowSkyMat);
  windowGlass.position.set(0, 1.95, -3.8);
  root.add(windowGlass);

  const mullionV = box(0.07, 1.32, 0.04, 0xf8f3e6);
  mullionV.position.set(0, 1.95, -3.79);
  const mullionH = box(2.26, 0.07, 0.04, 0xf8f3e6);
  mullionH.position.set(0, 1.95, -3.79);
  const sill = box(2.7, 0.1, 0.28, 0x7c5432);
  sill.position.set(0, 1.16, -3.8);
  root.add(mullionV, mullionH, sill);

  // 3 windowsill terracotta herb pots
  [-0.75, 0, 0.75].forEach((hx) => {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.08, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0xb95c38, roughness: 0.85 }),
    );
    pot.position.set(hx, 1.29, -3.77);
    const herb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x4c8a44, roughness: 0.9 }),
    );
    herb.scale.set(1.1, 0.85, 1);
    herb.position.set(hx, 1.42, -3.77);
    root.add(pot, herb);
  });

  // Soft sunlit glow patch on floor beneath window
  const sunPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 1.8),
    new THREE.MeshBasicMaterial({ color: 0xfff5cf, transparent: true, opacity: 0.14, depthWrite: false }),
  );
  sunPatch.rotation.x = -Math.PI / 2;
  sunPatch.position.set(0, 0.018, -2.5);
  root.add(sunPatch);

  // --- Station 1: Kitchen Counter & Stove (NW) -----------------------------
  const kitchenGroup = new THREE.Group();
  kitchenGroup.name = 'station-kitchen';
  const cabinet = box(2.7, 0.92, 1.15, 0x627c5e, { roughness: 0.84 });
  cabinet.position.set(-3.2, 0.46, -3.25);
  const counterTop = box(2.82, 0.09, 1.25, 0xc89a64, { roughness: 0.72 });
  counterTop.position.set(-3.2, 0.96, -3.22);
  const stoveTop = box(0.92, 0.04, 0.92, 0x333438, { roughness: 0.55, metalness: 0.25 });
  stoveTop.position.set(-3.85, 1.02, -3.22);
  const saucePot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.2, 0.24, 14),
    new THREE.MeshStandardMaterial({ color: 0xb86636, roughness: 0.42, metalness: 0.45 }),
  );
  saucePot.position.set(-3.85, 1.16, -3.22);
  const cuttingBoard = box(0.65, 0.035, 0.45, 0xdfbe8c, { roughness: 0.78 });
  cuttingBoard.position.set(-2.65, 1.02, -3.18);
  const tomato = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd64531, roughness: 0.55 }),
  );
  tomato.position.set(-2.58, 1.1, -3.2);
  kitchenGroup.add(cabinet, counterTop, stoveTop, saucePot, cuttingBoard, tomato);
  root.add(kitchenGroup);

  // --- Station 2: Brick Hearth & Keepsake Mantel Shelf (NE) ----------------
  const hearthGroup = new THREE.Group();
  hearthGroup.name = 'station-keepsakes';
  const chimney = box(2.4, 3.2, 1.1, 0x8f4c3a, { roughness: 0.94 });
  chimney.position.set(3.25, 1.6, -3.35);
  const firebox = box(1.25, 0.95, 0.2, 0x261a14, { roughness: 0.95 });
  firebox.position.set(3.25, 0.52, -2.76);
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff7b29,
    emissive: 0xff621a,
    emissiveIntensity: 1.1,
    roughness: 0.6,
  });
  const embers = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.24), emberMat);
  embers.position.set(3.25, 0.22, -2.72);
  const mantel = box(2.7, 0.14, 0.46, 0x6b4528, { roughness: 0.8 });
  mantel.position.set(3.25, 1.48, -2.72);
  hearthGroup.add(chimney, firebox, embers, mantel);

  // Physical keepsake trophies along the mantel shelf
  const unlockedCount = Math.max(1, (state.campaign?.keepsakes ?? []).length);
  const trophyDefs = [
    { x: 2.25, color: 0xe8c84a, w: 0.22, h: 0.28, d: 0.08 }, // framed photo
    { x: 2.75, color: 0x7a9e7e, w: 0.16, h: 0.24, d: 0.16 }, // seed jar
    { x: 3.25, color: 0xc96c40, w: 0.26, h: 0.18, d: 0.14 }, // recipe stand
    { x: 3.75, color: 0xd9a84c, w: 0.18, h: 0.26, d: 0.16 }, // brass trophy
    { x: 4.2, color: 0xe6e0d0, w: 0.22, h: 0.22, d: 0.1 },   // ceramic plate
  ];
  trophyDefs.slice(0, Math.min(trophyDefs.length, unlockedCount + 1)).forEach((t) => {
    const piece = box(t.w, t.h, t.d, t.color, { roughness: 0.55, metalness: 0.15 });
    piece.position.set(t.x, 1.55 + t.h / 2, -2.68);
    hearthGroup.add(piece);
  });
  root.add(hearthGroup);

  // --- Station 3: Calvin's Cozy Hearth Bed ---------------------------------
  const calvinRig = buildIndoorCalvin();
  calvinRig.group.position.set(2.45, 0, -1.15);
  root.add(calvinRig.group);

  // --- Center Farmhouse Table ----------------------------------------------
  const tableTop = box(1.75, 0.09, 1.0, 0x8f6239, { roughness: 0.78 });
  tableTop.position.set(0, 0.76, -0.5);
  root.add(tableTop);
  [[-0.75, -0.9], [0.75, -0.9], [-0.75, -0.1], [0.75, -0.1]].forEach(([lx, lz]) => {
    const leg = box(0.09, 0.74, 0.09, 0x704928);
    leg.position.set(lx, 0.37, lz);
    root.add(leg);
  });
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0xebe2cf, roughness: 0.6 }),
  );
  vase.position.set(0, 0.92, -0.5);
  const bloom = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xeec442, roughness: 0.8 }),
  );
  bloom.position.set(0, 1.1, -0.5);
  root.add(vase, bloom);

  // --- Station 4: Garden Journal Desk (West Wall) --------------------------
  const deskGroup = new THREE.Group();
  deskGroup.name = 'station-journal';
  const deskBody = box(1.0, 0.78, 1.55, 0x7c5432, { roughness: 0.82 });
  deskBody.position.set(-4.15, 0.39, 0.65);
  const openBook = box(0.45, 0.04, 0.6, 0xf8f0dc, { roughness: 0.9 });
  openBook.position.set(-4.05, 0.8, 0.78);
  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.06, 10),
    new THREE.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.4, metalness: 0.45 }),
  );
  lampBase.position.set(-4.2, 0.82, 0.25);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.18, 10),
    new THREE.MeshStandardMaterial({ color: 0x3d7a4f, emissive: 0x3d7a4f, emissiveIntensity: 0.35, roughness: 0.5 }),
  );
  lampShade.position.set(-4.2, 1.12, 0.25);
  const lampStem = box(0.035, 0.28, 0.035, 0xc99c3c, { roughness: 0.4, metalness: 0.45 });
  lampStem.position.set(-4.2, 0.96, 0.25);
  deskGroup.add(deskBody, openBook, lampBase, lampStem, lampShade);
  root.add(deskGroup);

  // --- Station 5: Mudroom Wardrobe & Mirror (East Wall) --------------------
  const wardrobeGroup = new THREE.Group();
  wardrobeGroup.name = 'station-wardrobe';
  const wardrobe = box(0.95, 2.25, 1.35, 0x5c735a, { roughness: 0.85 });
  wardrobe.position.set(4.15, 1.125, 1.2);
  const mirrorFrame = box(0.12, 1.45, 0.75, 0x78502e, { roughness: 0.75 });
  mirrorFrame.position.set(3.64, 1.25, 1.2);
  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 1.3),
    new THREE.MeshStandardMaterial({ color: 0xc8e0e8, roughness: 0.15, metalness: 0.45 }),
  );
  mirrorGlass.rotation.y = -Math.PI / 2;
  mirrorGlass.position.set(3.57, 1.25, 1.2);
  wardrobeGroup.add(wardrobe, mirrorFrame, mirrorGlass);
  root.add(wardrobeGroup);

  // --- Station 6: South Back-Porch Doormat & Exit Threshold ----------------
  const doormat = box(1.3, 0.03, 0.72, 0x8b623c, { roughness: 0.98 });
  doormat.position.set(0, 0.015, 3.35);
  const threshold = box(1.65, 0.05, 0.18, 0xd8b454, { roughness: 0.65, metalness: 0.2 });
  threshold.position.set(0, 0.025, 3.82);
  root.add(doormat, threshold);

  // --- Player Character inside the Cottage ---------------------------------
  const player = createPlayerCharacter(tracker, state.campaign?.playerProfile ?? null);
  player.group.scale.setScalar(PLAYER_SCALE);
  root.add(player.group);

  tracker?.track?.(root);

  // Season ambiance: window sky (WINDOW_SKY_COLORS) plus the hearth, sun and
  // floor patch. The hearth's flicker rides on top of its seasonal base.
  let hearthBase = COTTAGE_SEASON_AMBIANCE.spring.hearth;
  function applyAmbiance(season) {
    const a = COTTAGE_SEASON_AMBIANCE[season] ?? COTTAGE_SEASON_AMBIANCE.spring;
    windowSkyMat.color.setHex(WINDOW_SKY_COLORS[season] ?? WINDOW_SKY_COLORS.spring);
    windowSun.color.setHex(a.sun);
    windowSun.intensity = a.sunPower;
    hemi.color.setHex(a.hemi);
    hemi.intensity = a.hemiPower;
    sunPatch.material.color.setHex(a.patch);
    sunPatch.material.opacity = a.patchOpacity;
    hearthBase = a.hearth;
    hearthLight.intensity = hearthBase;
  }
  applyAmbiance(initialSeason);

  let time = 0;
  let petTimerMs = 0;
  let spawnPoint = { ...COTTAGE_SPAWN };
  let playerPosition = { ...COTTAGE_SPAWN };
  let playerSnapshot = null;
  followCamera.snap(playerPosition);

  const interactables = COTTAGE_STATIONS.map((station) => ({
    ...station,
    position: { ...station.position },
  }));

  return {
    scene,
    camera,
    zoneId: COTTAGE_ZONE_ID,
    interactables,
    spawnPoints: { ...COTTAGE_SPAWN },
    setSpawnPoint(point) {
      if (point) {
        spawnPoint = { ...point };
        playerPosition = { ...point };
        followCamera.snap(playerPosition);
      }
    },
    fitCamera(aspect) {
      followCamera.fit(aspect);
    },
    ...zoneFollowCameraApi(followCamera),
    getPlayerPosition() {
      return { ...playerPosition };
    },
    setPlayerPosition(pos) {
      if (!pos) return;
      playerPosition = { x: pos.x, y: pos.y ?? 0, z: pos.z };
      if (!playerSnapshot) {
        player.update({ position: { x: pos.x, y: 0, z: pos.z }, facing: Math.PI, moving: false, speed: 0, time });
      }
    },
    setPlayerState(snapshot) {
      if (!snapshot?.position) return;
      playerPosition = { x: snapshot.position.x, y: 0, z: snapshot.position.z };
      playerSnapshot = snapshot;
      player.update({ ...snapshot, position: { x: snapshot.position.x, y: 0, z: snapshot.position.z } }, 0);
    },
    setPlayerProfile(profile) {
      player.setProfile?.(profile);
    },
    playPlayerAction(kind, opts = {}) {
      const reducedMotion = opts.reducedMotion
        ?? Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      return player.playAction?.(kind, { target: opts.target ?? null, reducedMotion, duration: opts.duration }) ?? null;
    },
    getPlayerActionKind: () => player.getActionKind?.() ?? null,
    petCalvin() {
      petTimerMs = 2400;
      calvinRig.tongue.visible = true;
      return true;
    },
    getCalvinState() {
      return {
        visible: true,
        petting: petTimerMs > 0,
        position: { x: 2.45, y: 0, z: -1.15 },
      };
    },
    setSeason(season) {
      applyAmbiance(season || 'spring');
    },
    getAmbiance() {
      return {
        hearth: hearthBase,
        hearthNow: hearthLight.intensity,
        sun: windowSun.intensity,
        sunColor: windowSun.color.getHex(),
        hemi: hemi.intensity,
        sky: windowSkyMat.color.getHex(),
        patchOpacity: sunPatch.material.opacity,
      };
    },
    update(dt = 1 / 60) {
      time += dt;
      if (playerSnapshot) {
        player.update({ ...playerSnapshot, position: { x: playerPosition.x, y: 0, z: playerPosition.z } }, dt);
      } else {
        player.update({ position: { x: playerPosition.x, y: 0, z: playerPosition.z }, facing: Math.PI, moving: false, speed: 0, time }, dt);
      }
      // Gentle hearth glow flicker
      const flicker = Math.sin(time * 5.2) * 0.14 + Math.cos(time * 8.7) * 0.08;
      hearthLight.intensity = hearthBase + flicker;
      emberMat.emissiveIntensity = (1.05 * (hearthBase / 1.35)) + flicker * 0.9;

      // Indoor Calvin breathing & joyful pet wag
      const petting = petTimerMs > 0;
      if (petting) {
        petTimerMs = Math.max(0, petTimerMs - dt * 1000);
        if (petTimerMs <= 0) calvinRig.tongue.visible = false;
      }
      calvinRig.headPivot.rotation.z = Math.sin(time * (petting ? 5.5 : 1.1)) * (petting ? 0.14 : 0.05);
      calvinRig.tailPivot.rotation.y = Math.sin(time * (petting ? 15 : 2.2)) * (petting ? 0.65 : 0.22);
      calvinRig.dog.position.y = 0.15 + (petting ? Math.abs(Math.sin(time * 9)) * 0.035 : Math.sin(time * 2) * 0.005);

      followCamera.update(dt, playerPosition);
    },
    registerInteractables(register) {
      if (typeof register !== 'function') return;
      interactables.forEach((entry) => register(entry));
    },
    dispose() {
      tracker?.disposeObject?.(root);
    },
  };
}
