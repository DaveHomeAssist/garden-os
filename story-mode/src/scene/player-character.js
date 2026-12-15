import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { getPlayerProfilePalette, normalizePlayerProfile } from '../data/player-profile.js';
import { createPlantAction, facingToward, lerpAngle } from './plant-action.js';
import { createCharacterActions } from './character-actions.js';

// Canonical humanoid template. Future characters derive from this rig by
// overriding palette/features via buildCharacterModel(options) instead of
// building their own geometry from scratch.
export const CHARACTER_TEMPLATE = {
  palette: {
    skin: 0xd8b08c,
    hat: 0x6d4d33,
    // Brick shirt: 3.4:1 WCAG luminance contrast on the spring lawn (grassMid
    // 0x76a046). The old sage 0x7f9a62 was 1.03:1 and the body vanished in the grass.
    shirt: 0x6c2d1f,
    apron: 0xc9b072,
    pants: 0x4a5b76,
    boots: 0x38281d,
    hair: 0x3b2c20,
    eyes: 0x241813,
    mouth: 0x7c4a35,
  },
  features: {
    hat: true,
    apron: true,
    blush: true,
  },
};

const shadeHex = (hex, factor) => new THREE.Color(hex).multiplyScalar(factor).getHex();
const blushHex = (skinHex) => new THREE.Color(skinHex).lerp(new THREE.Color(0xe2574d), 0.38).getHex();

// Hat brim tilted front-up so the eyes and brows clear the brim from the
// 50 degree follow camera when the gardener walks toward it. The whole hat
// tilts about the brim centre (a pushed-back sun hat), so crown and band
// stay seated. 12° cleared the eyes (100% at 50°) but hid the brows (0%);
// 20° leaves the brows open (~97%) without tipping the brim off the head.
export const HAT_TILT = THREE.MathUtils.degToRad(20);

// Joint groups. Every mesh under one joint is baked into a single mesh with
// per-vertex colour, so the gardener costs one draw per joint instead of one
// per part, and the joints still animate as before.
const JOINT_NAMES = ['torso', 'head', 'arm-l', 'arm-r', 'leg-l', 'leg-r', 'knee-l', 'knee-r'];

/**
 * One material for the whole gardener: vertex colours (linear, like every
 * three.js colour attribute) plus a `surface` attribute carrying each part's
 * roughness (x) and an unlit mix (y). y = 1 draws the vertex colour unlit,
 * the way the old MeshBasicMaterial eye glints did.
 */
export function createGardenerMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.name = 'gardener-vertex-colour';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 surface;\nvarying vec2 vSurface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSurface = surface;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSurface;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n\tvec3 gardenerGlow = diffuseColor.rgb * vSurface.y;\n\tdiffuseColor.rgb *= 1.0 - vSurface.y;',
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vSurface.x;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += gardenerGlow;');
  };
  material.customProgramCacheKey = () => 'gardener-vertex-surface-v1';
  return material;
}

// Proportion targets (rig-local units, character ~0.84 tall with hat):
// hips at y 0.34, head center at y 0.66, roughly 3 heads tall — short legs,
// round torso, oversized head. Adjacent parts always overlap so animation
// bob never opens seams.
export function buildCharacterModel(options = {}) {
  const palette = { ...CHARACTER_TEMPLATE.palette, ...(options.palette ?? {}) };
  const features = { ...CHARACTER_TEMPLATE.features, ...(options.features ?? {}) };

  const rig = new THREE.Group();

  // Tones (one per old material): a linear colour and a roughness. Parts
  // reference a tone by key; the baked colour attribute is painted from it.
  const tone = (color, roughness = 0.85, glow = 0) => ({ color: new THREE.Color(color), roughness, glow });

  const tones = {
    skin: tone(palette.skin, 0.82),
    skinShade: tone(shadeHex(palette.skin, 0.88), 0.82),
    blush: tone(blushHex(palette.skin), 0.95),
    hair: tone(palette.hair, 0.9),
    shirt: tone(palette.shirt, 0.78),
    shirtAccent: tone(shadeHex(palette.shirt, 0.84), 0.82),
    apron: tone(palette.apron, 0.92),
    apronShade: tone(shadeHex(palette.apron, 0.86), 0.9),
    pants: tone(palette.pants, 0.84),
    pantsCuff: tone(shadeHex(palette.pants, 0.84), 0.88),
    boots: tone(palette.boots, 0.92),
    hat: tone(palette.hat, 0.88),
    hatBand: tone(shadeHex(palette.hat, 0.68), 0.86),
    sprout: tone(0x69a34e, 0.78),
    eyes: tone(palette.eyes, 0.4),
    mouth: tone(palette.mouth, 0.6),
    glint: tone(0xfff6e8, 1, 1),
  };
  // Kept under the old name: materials.<key>.color is the tone's colour.
  const materials = tones;
  const material = createGardenerMaterial();
  const hatTilt = options.hatTilt ?? HAT_TILT;

  // Retint the whole model from a partial palette; derived tints (nose shade,
  // blush, hat band, cuffs, straps) follow their base color automatically.
  function applyPalette(next = {}) {
    if (next.skin != null) {
      materials.skin.color.setHex(next.skin);
      materials.skinShade.color.setHex(shadeHex(next.skin, 0.88));
      materials.blush.color.setHex(blushHex(next.skin));
    }
    if (next.hair != null) materials.hair.color.setHex(next.hair);
    if (next.shirt != null) {
      materials.shirt.color.setHex(next.shirt);
      materials.shirtAccent.color.setHex(shadeHex(next.shirt, 0.84));
    }
    if (next.apron != null) {
      materials.apron.color.setHex(next.apron);
      materials.apronShade.color.setHex(shadeHex(next.apron, 0.86));
    }
    if (next.pants != null) {
      materials.pants.color.setHex(next.pants);
      materials.pantsCuff.color.setHex(shadeHex(next.pants, 0.84));
    }
    if (next.boots != null) materials.boots.color.setHex(next.boots);
    if (next.hat != null) {
      materials.hat.color.setHex(next.hat);
      materials.hatBand.color.setHex(shadeHex(next.hat, 0.68));
    }
    paint();
  }

  // Parts are built as plain meshes under their joint (easy to place), then
  // baked into one mesh per joint by bakeJoints() below.
  const addMesh = (parent, geometry, partTone) => {
    const mesh = new THREE.Mesh(geometry);
    mesh.userData.tone = partTone;
    parent.add(mesh);
    return mesh;
  };

  // --- Torso ---------------------------------------------------------------
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.34;
  rig.add(torsoPivot);

  const hips = addMesh(torsoPivot, new THREE.SphereGeometry(0.1, 18, 14), materials.pants);
  hips.scale.set(1.05, 0.62, 0.88);

  const torsoBody = addMesh(torsoPivot, new THREE.CapsuleGeometry(0.095, 0.09, 8, 16), materials.shirt);
  torsoBody.scale.set(1.12, 0.85, 0.88);
  torsoBody.position.y = 0.15;

  const collar = addMesh(torsoPivot, new THREE.CylinderGeometry(0.06, 0.075, 0.036, 14), materials.shirtAccent);
  collar.name = 'gardener-collar';
  collar.position.y = 0.256;

  if (features.apron) {
    // Closed geometry only — an open-ended cylinder here reads as a floating
    // crescent once backfaces cull.
    const bib = addMesh(torsoPivot, new RoundedBoxGeometry(0.094, 0.115, 0.022, 3, 0.008), materials.apron);
    bib.position.set(0, 0.156, 0.078);
    bib.rotation.x = 0.06;

    const pocket = addMesh(torsoPivot, new RoundedBoxGeometry(0.062, 0.042, 0.012, 2, 0.004), materials.apronShade);
    pocket.name = 'gardener-apron-pocket';
    pocket.position.set(0, 0.142, 0.09);

    for (const side of [-1, 1]) {
      const strap = addMesh(torsoPivot, new RoundedBoxGeometry(0.02, 0.108, 0.11, 2, 0.006), materials.apronShade);
      strap.position.set(side * 0.046, 0.218, 0.002);
    }

    const skirt = addMesh(torsoPivot, new THREE.CylinderGeometry(0.052, 0.09, 0.13, 18), materials.apron);
    skirt.scale.set(1.05, 1, 0.42);
    skirt.position.set(0, 0.045, 0.058);
    skirt.rotation.x = -0.05;

    // Back waist sash & tied bow knot (clearly visible from the default follow camera)
    const waistSash = addMesh(torsoPivot, new THREE.CylinderGeometry(0.104, 0.106, 0.022, 16), materials.apronShade);
    waistSash.scale.set(1.09, 1, 0.89);
    waistSash.position.set(0, 0.088, 0);

    const bowKnot = addMesh(torsoPivot, new THREE.SphereGeometry(0.022, 10, 8), materials.apron);
    bowKnot.name = 'gardener-apron-bow';
    bowKnot.scale.set(1.2, 0.85, 0.75);
    bowKnot.position.set(0, 0.086, -0.094);
  }

  // --- Head ----------------------------------------------------------------
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.32;
  torsoPivot.add(headPivot);

  const head = addMesh(headPivot, new THREE.SphereGeometry(0.095, 24, 18), materials.skin);
  head.scale.set(1, 0.96, 0.97);

  for (const side of [-1, 1]) {
    const ear = addMesh(headPivot, new THREE.SphereGeometry(0.019, 8, 6), materials.skin);
    ear.scale.set(0.65, 1.05, 0.8);
    ear.position.set(side * 0.093, -0.004, -0.004);
  }

  // Sits up and back so the face stays clear; shows at the sides, back, and
  // under the hat brim without masking the eyes.
  const hair = addMesh(headPivot, new THREE.SphereGeometry(0.099, 20, 16), materials.hair);
  hair.scale.set(1.02, 0.72, 1);
  hair.position.set(0, 0.03, -0.015);

  // Face sits on +z, the rig's forward side.
  for (const side of [-1, 1]) {
    const eye = addMesh(headPivot, new THREE.SphereGeometry(0.0115, 12, 10), materials.eyes);
    eye.position.set(side * 0.034, 0.006, 0.086);

    const glint = addMesh(headPivot, new THREE.SphereGeometry(0.0038, 8, 6), materials.glint);
    glint.name = 'gardener-eye-glint';
    glint.position.set(side * 0.038, 0.01, 0.095);

    const brow = addMesh(headPivot, new THREE.CapsuleGeometry(0.006, 0.02, 4, 8), materials.hair);
    brow.position.set(side * 0.035, 0.037, 0.083);
    brow.rotation.z = Math.PI / 2 + side * 0.18;

    if (features.blush) {
      const blush = addMesh(headPivot, new THREE.SphereGeometry(0.016, 10, 8), materials.blush);
      blush.scale.set(1, 0.6, 0.25);
      blush.position.set(side * 0.056, -0.021, 0.068);
      blush.rotation.y = side * 0.42;
    }
  }

  const nose = addMesh(headPivot, new THREE.SphereGeometry(0.0135, 12, 10), materials.skinShade);
  nose.scale.set(0.85, 0.75, 0.9);
  nose.position.set(0, -0.012, 0.09);

  const mouth = addMesh(
    headPivot,
    new THREE.TorusGeometry(0.016, 0.0048, 6, 14, Math.PI * 0.72),
    materials.mouth,
  );
  mouth.position.set(0, -0.028, 0.084);
  mouth.rotation.z = Math.PI + (Math.PI - Math.PI * 0.72) / 2;

  if (features.hat) {
    // Positions are relative to the brim centre (head y 0.068); negative x
    // rotation lifts the front (+z) edge.
    const hat = new THREE.Group();
    hat.name = 'gardener-hat';
    hat.position.y = 0.068;
    hat.rotation.x = -hatTilt;
    headPivot.add(hat);
    const brim = addMesh(hat, new THREE.CylinderGeometry(0.145, 0.148, 0.014, 24), materials.hat);
    brim.name = 'gardener-hat-brim';
    const brimLip = addMesh(hat, new THREE.TorusGeometry(0.145, 0.007, 6, 24), materials.hat);
    brimLip.rotation.x = Math.PI / 2;
    brimLip.position.y = 0.004;
    const crown = addMesh(hat, new THREE.CylinderGeometry(0.08, 0.098, 0.082, 20), materials.hat);
    crown.position.y = 0.046;
    const crownTop = addMesh(hat, new THREE.SphereGeometry(0.08, 16, 8), materials.hat);
    crownTop.scale.set(1, 0.3, 1);
    crownTop.position.y = 0.086;
    const band = addMesh(hat, new THREE.CylinderGeometry(0.09, 0.102, 0.026, 20), materials.hatBand);
    band.position.y = 0.014;
    const hatLeaf = addMesh(hat, new THREE.CapsuleGeometry(0.008, 0.028, 4, 6), materials.sprout);
    hatLeaf.name = 'gardener-hat-sprout';
    hatLeaf.position.set(0.095, 0.04, 0.026);
    hatLeaf.rotation.z = -0.45;
  }

  // --- Arms ----------------------------------------------------------------
  const armPivots = [];
  for (const side of [-1, 1]) {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.122, 0.24, 0);
    armPivot.rotation.z = side * 0.12;
    torsoPivot.add(armPivot);

    const upperArm = addMesh(armPivot, new THREE.CapsuleGeometry(0.03, 0.09, 5, 10), materials.shirt);
    upperArm.position.y = -0.06;

    const cuff = addMesh(armPivot, new THREE.CylinderGeometry(0.033, 0.033, 0.018, 10), materials.shirtAccent);
    cuff.position.y = -0.098;

    const forearm = addMesh(armPivot, new THREE.CapsuleGeometry(0.026, 0.06, 5, 10), materials.skin);
    forearm.position.y = -0.135;

    const hand = addMesh(armPivot, new THREE.SphereGeometry(0.034, 12, 10), materials.skin);
    hand.position.y = -0.185;

    armPivots.push(armPivot);
  }

  // --- Legs ----------------------------------------------------------------
  const legPivots = [];
  const kneePivots = [];
  for (const side of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.06, 0.3, 0);
    rig.add(legPivot);

    const upperLeg = addMesh(legPivot, new THREE.CapsuleGeometry(0.042, 0.08, 6, 12), materials.pants);
    upperLeg.position.y = -0.06;

    // Knee joint: shin + rolled cuff + boot hang from it (at rest it reads cleanly).
    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.11;
    legPivot.add(kneePivot);

    const lowerLeg = addMesh(kneePivot, new THREE.CapsuleGeometry(0.037, 0.07, 5, 10), materials.pants);
    lowerLeg.position.y = -0.05;

    const ankleCuff = addMesh(kneePivot, new THREE.CylinderGeometry(0.041, 0.041, 0.018, 10), materials.pantsCuff);
    ankleCuff.position.y = -0.105;

    const boot = addMesh(kneePivot, new THREE.CapsuleGeometry(0.042, 0.045, 4, 10), materials.boots);
    boot.scale.set(1, 0.62, 1.45);
    boot.position.set(0, -0.155, 0.025);

    legPivots.push(legPivot);
    kneePivots.push(kneePivot);
  }

  // --- Bake: one mesh per joint ------------------------------------------
  const joints = [torsoPivot, headPivot, ...armPivots, ...legPivots, ...kneePivots];
  joints.forEach((joint, i) => { joint.name = `gardener-joint-${JOINT_NAMES[i]}`; });
  const jointSet = new Set(joints);
  const parts = []; // { name, tone, mesh (baked), start, count }
  const baked = {};
  rig.updateMatrixWorld(true);
  const toJoint = new THREE.Matrix4();
  const partMatrix = new THREE.Matrix4();
  joints.forEach((joint, i) => {
    const sources = [];
    const collect = (node) => {
      node.children.forEach((child) => {
        if (jointSet.has(child)) return; // a child joint bakes on its own
        if (child.isMesh && child.userData.tone) sources.push(child);
        else if (child.children.length) collect(child);
      });
    };
    collect(joint);
    toJoint.copy(joint.matrixWorld).invert();
    const geometries = sources.map((src) => {
      let geometry = src.geometry.index ? src.geometry.clone() : mergeVertices(src.geometry);
      partMatrix.multiplyMatrices(toJoint, src.matrixWorld);
      geometry.applyMatrix4(partMatrix);
      const count = geometry.attributes.position.count;
      geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geometry.setAttribute('surface', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      return geometry;
    });
    const merged = mergeGeometries(geometries, false);
    if (!merged) throw new Error(`gardener: could not merge joint ${JOINT_NAMES[i]}`);
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `gardener-${JOINT_NAMES[i]}`;
    mesh.castShadow = true;
    mesh.userData.parts = [];
    let start = 0;
    sources.forEach((src, k) => {
      const count = geometries[k].attributes.position.count;
      parts.push({ name: src.name || null, tone: src.userData.tone, mesh, start, count });
      if (src.name) mesh.userData.parts.push(src.name);
      start += count;
      geometries[k].dispose();
      src.geometry.dispose();
      src.removeFromParent();
    });
    // Drop helper groups (the hat) that only held baked parts.
    [...joint.children].forEach((child) => {
      if (!jointSet.has(child) && !child.isMesh && !child.children.length) child.removeFromParent();
    });
    joint.add(mesh);
    baked[JOINT_NAMES[i]] = mesh;
  });

  // Write each part's tone into the baked colour and surface attributes.
  function paint() {
    const dirty = new Set();
    parts.forEach(({ tone: t, mesh, start, count }) => {
      const color = mesh.geometry.attributes.color;
      const surface = mesh.geometry.attributes.surface;
      for (let v = start; v < start + count; v += 1) {
        color.setXYZ(v, t.color.r, t.color.g, t.color.b);
        surface.setXY(v, t.roughness, t.glow);
      }
      dirty.add(mesh);
    });
    dirty.forEach((mesh) => {
      mesh.geometry.attributes.color.needsUpdate = true;
      mesh.geometry.attributes.surface.needsUpdate = true;
    });
  }
  paint();

  // The breathing scale used to act on the torso capsule alone; it now acts on
  // the whole torso joint mesh (0.8% at most, so the collar moves ~2 mm).
  const torso = baked.torso;
  const partNames = parts.map((p) => p.name).filter(Boolean);

  return {
    rig, torsoPivot, headPivot, armPivots, legPivots, kneePivots, torso,
    materials, material, meshes: Object.values(baked), partNames, applyPalette,
  };
}

export function createPlayerCharacter(tracker = null, initialProfile = null) {
  const group = new THREE.Group();
  group.name = 'player-character';

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 18),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  group.add(shadow);

  const model = buildCharacterModel();
  const { rig, torsoPivot, headPivot, armPivots, legPivots, kneePivots, torso } = model;
  rig.position.y = 0.02;
  group.add(rig);

  const toolGroup = new THREE.Group();
  toolGroup.position.set(0.01, -0.19, 0.03);
  armPivots[1].add(toolGroup);

  // Handcrafted miniature 3D tools (only the active tool is visible).
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c502c, roughness: 0.8 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.4, metalness: 0.45 });
  const brassToolMat = new THREE.MeshStandardMaterial({ color: 0xd8b24c, roughness: 0.45, metalness: 0.35 });

  const waterTool = new THREE.Group();
  waterTool.name = 'tool-water';
  const canMat = new THREE.MeshStandardMaterial({ color: 0x4b8ec6, roughness: 0.48, metalness: 0.12 });
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.085, 10), canMat);
  canBody.position.set(0.015, -0.045, 0.035);
  const canSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.095, 8), canMat);
  canSpout.rotation.x = 0.95;
  canSpout.position.set(0.015, -0.025, 0.095);
  const canRose = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.01, 0.016, 8), brassToolMat);
  canRose.rotation.x = 0.95;
  canRose.position.set(0.015, 0.004, 0.138);
  const canHandle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 6, 12, Math.PI), canMat);
  canHandle.rotation.y = Math.PI / 2;
  canHandle.position.set(0.015, -0.01, 0.02);
  waterTool.add(canBody, canSpout, canRose, canHandle);

  const plantTool = new THREE.Group();
  plantTool.name = 'tool-plant';
  const trowelHandle = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.055, 4, 8), woodMat);
  trowelHandle.rotation.x = Math.PI / 2;
  trowelHandle.position.set(0.01, -0.01, 0.015);
  const trowelBlade = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.085, 6), steelMat);
  trowelBlade.rotation.x = Math.PI / 2;
  trowelBlade.scale.set(1.15, 1, 0.42);
  trowelBlade.position.set(0.01, -0.012, 0.085);
  plantTool.add(trowelHandle, trowelBlade);

  const harvestTool = new THREE.Group();
  harvestTool.name = 'tool-harvest';
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xc59a50, roughness: 0.88 });
  const basketBody = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.068, 10), basketMat);
  basketBody.position.set(0.015, -0.055, 0.035);
  const basketRim = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.007, 6, 12), woodMat);
  basketRim.rotation.x = Math.PI / 2;
  basketRim.position.set(0.015, -0.021, 0.035);
  const basketArc = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.006, 6, 12, Math.PI), woodMat);
  basketArc.position.set(0.015, -0.02, 0.035);
  harvestTool.add(basketBody, basketRim, basketArc);

  const protectTool = new THREE.Group();
  protectTool.name = 'tool-protect';
  const clocheDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xa6c8d8, roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.72 }),
  );
  clocheDome.position.set(0.015, -0.045, 0.045);
  const clocheRim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.006, 6, 12), steelMat);
  clocheRim.rotation.x = Math.PI / 2;
  clocheRim.position.set(0.015, -0.045, 0.045);
  protectTool.add(clocheDome, clocheRim);

  const mulchTool = new THREE.Group();
  mulchTool.name = 'tool-mulch';
  const scoopHandle = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.045, 4, 8), woodMat);
  scoopHandle.rotation.x = Math.PI / 2;
  scoopHandle.position.set(0.012, -0.015, 0.012);
  const mulchMound = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x6c4c28, roughness: 0.94 }),
  );
  mulchMound.scale.set(1.1, 0.68, 1.0);
  mulchMound.position.set(0.012, -0.022, 0.058);
  mulchTool.add(scoopHandle, mulchMound);

  const toolMeshes = {
    water: waterTool,
    plant: plantTool,
    harvest: harvestTool,
    protect: protectTool,
    mulch: mulchTool,
  };

  Object.values(toolMeshes).forEach((toolObj) => {
    toolObj.traverse((child) => {
      if (child.isMesh) child.castShadow = true;
    });
    toolObj.visible = false;
    toolGroup.add(toolObj);
  });

  let lastSnapshot = {
    position: { x: 0, y: 0, z: 2.55 },
    facing: Math.PI,
    moving: false,
    speed: 0,
    time: 0,
  };
  let equippedToolId = 'hand';
  let profile = normalizePlayerProfile(initialProfile);

  function setProfile(nextProfile) {
    profile = normalizePlayerProfile(nextProfile ?? profile);
    model.applyPalette(getPlayerProfilePalette(profile));
  }

  const torsoBaseScaleY = torso.scale.y;
  const rigBaseY = rig.position.y;
  const armBaseZ = armPivots.map((a) => a.rotation.z);
  const plantAction = createPlantAction();
  const characterActions = createCharacterActions();
  let lastActionTime = null;
  let lastWallMs = null;

  // Seconds since the previous update: the sim clock when it advances, else the
  // wall clock (the sim clock can sit still while movement is disabled).
  function frameDelta(snapshot) {
    const now = globalThis.performance?.now?.() ?? Date.now();
    const wall = lastWallMs == null ? 0 : (now - lastWallMs) / 1000;
    lastWallMs = now;
    const simT = Number.isFinite(snapshot.time) ? snapshot.time : null;
    const sim = simT != null && lastActionTime != null ? simT - lastActionTime : 0;
    lastActionTime = simT;
    return Math.min(0.1, Math.max(0, sim > 0 ? sim : wall));
  }

  /**
   * Kneel-and-plant toward a bed square (root-space {x, z}). Never blocks
   * input: moving skips it; rapid plants queue as quicker pats.
   * Returns { skipped, queued, hitInSec } — hitInSec is when the trowel meets the soil.
   */
  function playPlantAction(target, opts = {}) {
    characterActions.cancel();
    return plantAction.trigger(target, opts);
  }

  /**
   * Play an expressive tool or social action (`water`, `harvest`, `mulch`,
   * `protect`, `pet`, `wave`, `celebrate`). Never blocks movement.
   */
  function playAction(kind, opts = {}) {
    plantAction.cancel();
    return characterActions.trigger(kind, opts);
  }

  function applyCharacterActionPose(pose, snapshot) {
    if (pose.target) {
      group.rotation.y = lerpAngle(
        snapshot.facing,
        facingToward(snapshot.position, pose.target),
        pose.turn,
      );
    }

    switch (pose.kind) {
      case 'water': {
        // Gentle forward lean, pouring sweep with the watering can hand
        torsoPivot.rotation.x = 0.24 * pose.pour;
        torsoPivot.rotation.z = pose.sweep * 0.08;
        headPivot.rotation.x = 0.16 * pose.pour;
        armPivots[1].rotation.x = -1.18 * pose.pour;
        armPivots[1].rotation.z = armBaseZ[1] + 0.34 * pose.pour + pose.sweep * 0.26;
        armPivots[0].rotation.x = -0.22 * pose.pour;
        armPivots[0].rotation.z = armBaseZ[0] - 0.18 * pose.pour;
        toolGroup.rotation.x = 0.42 * pose.pour;
        break;
      }
      case 'harvest': {
        // Light crouch & double-hand tug followed by an upbeat lift
        const dip = pose.crouch * 0.09;
        rig.position.y = rigBaseY - dip + pose.lift * 0.03;
        legPivots[0].rotation.x = -0.45 * pose.crouch;
        kneePivots[0].rotation.x = 0.8 * pose.crouch;
        legPivots[1].rotation.x = -0.45 * pose.crouch;
        kneePivots[1].rotation.x = 0.8 * pose.crouch;
        torsoPivot.rotation.x = 0.45 * pose.crouch - 0.12 * pose.lift;
        armPivots[0].rotation.x = -0.95 * pose.crouch - 0.15 * pose.tug - 1.35 * pose.lift;
        armPivots[1].rotation.x = -1.05 * pose.crouch - 0.15 * pose.tug - 1.45 * pose.lift;
        armPivots[0].rotation.z = armBaseZ[0] - 0.18 * pose.lift;
        armPivots[1].rotation.z = armBaseZ[1] + 0.18 * pose.lift;
        headPivot.rotation.x = 0.14 * pose.crouch - 0.16 * pose.lift;
        break;
      }
      case 'mulch': {
        // Scoop low, then flick a wide wrist arc across the row
        rig.position.y = rigBaseY - 0.06 * pose.scoop;
        torsoPivot.rotation.x = 0.35 * pose.scoop + 0.16 * pose.scatter;
        torsoPivot.rotation.z = -0.14 * pose.arc;
        armPivots[1].rotation.x = -0.9 * pose.scoop - 1.25 * pose.scatter;
        armPivots[1].rotation.z = armBaseZ[1] + 0.55 * pose.arc;
        armPivots[0].rotation.x = -0.35 * pose.scoop;
        break;
      }
      case 'protect': {
        // Bend forward placing both hands gently over the crop row
        rig.position.y = rigBaseY - 0.07 * pose.place;
        legPivots[0].rotation.x = -0.35 * pose.place;
        kneePivots[0].rotation.x = 0.65 * pose.place;
        legPivots[1].rotation.x = -0.35 * pose.place;
        kneePivots[1].rotation.x = 0.65 * pose.place;
        torsoPivot.rotation.x = 0.42 * pose.place;
        armPivots[0].rotation.x = -(1.15 + 0.2 * pose.press) * pose.place;
        armPivots[1].rotation.x = -(1.15 + 0.2 * pose.press) * pose.place;
        armPivots[0].rotation.z = armBaseZ[0] + 0.22 * pose.place;
        armPivots[1].rotation.z = armBaseZ[1] - 0.22 * pose.place;
        break;
      }
      case 'pet': {
        // Warm crouch and gentle patting strokes (Calvin!)
        rig.position.y = rigBaseY - 0.11 * pose.crouch;
        legPivots[0].rotation.x = -0.75 * pose.crouch;
        kneePivots[0].rotation.x = 1.05 * pose.crouch;
        legPivots[1].rotation.x = -0.35 * pose.crouch;
        kneePivots[1].rotation.x = 0.75 * pose.crouch;
        torsoPivot.rotation.x = 0.48 * pose.crouch;
        headPivot.rotation.x = 0.16 * pose.crouch;
        headPivot.rotation.z = 0.1 * pose.crouch;
        armPivots[1].rotation.x = -1.25 * pose.crouch + 0.24 * pose.pat;
        armPivots[1].rotation.z = armBaseZ[1] + 0.22 * pose.crouch;
        armPivots[0].rotation.x = -0.4 * pose.crouch;
        break;
      }
      case 'wave': {
        // Friendly high overhead wave with gentle head tilt & cheerful sway
        torsoPivot.position.y = 0.34 + 0.018 * pose.raise;
        torsoPivot.rotation.z = -0.07 * pose.raise + 0.04 * pose.wag;
        headPivot.rotation.z = 0.12 * pose.raise;
        // The wave uses the empty hand (armPivots[0]); the tool rides on
        // armPivots[1], so it stays down instead of being waved about.
        armPivots[0].rotation.x = -2.45 * pose.raise;
        armPivots[0].rotation.z = armBaseZ[0] - 0.42 * pose.raise - 0.34 * pose.wag;
        armPivots[1].rotation.z = armBaseZ[1] + 0.14 * pose.raise;
        break;
      }
      case 'celebrate': {
        // Joyful double-hop with both arms raised in a fist pump
        const hopHeight = 0.14 * pose.hop;
        rig.position.y = rigBaseY + hopHeight;
        torsoPivot.rotation.x = -0.1 * pose.cheer;
        headPivot.rotation.x = -0.15 * pose.cheer;
        armPivots[0].rotation.x = -2.55 * pose.cheer + 0.22 * pose.pump;
        armPivots[1].rotation.x = -2.55 * pose.cheer - 0.22 * pose.pump;
        armPivots[0].rotation.z = armBaseZ[0] - 0.38 * pose.cheer;
        armPivots[1].rotation.z = armBaseZ[1] + 0.38 * pose.cheer;
        legPivots[0].rotation.x = 0.25 * pose.hop;
        legPivots[1].rotation.x = 0.25 * pose.hop;
        kneePivots[0].rotation.x = 0.55 * pose.hop;
        kneePivots[1].rotation.x = 0.55 * pose.hop;
        shadow.scale.setScalar(Math.max(0.68, 1 - hopHeight * 1.8));
        shadow.material.opacity = Math.max(0.08, 0.18 - hopHeight * 0.55);
        break;
      }
      default:
        break;
    }
  }

  function applyPlantPose(pose, snapshot) {
    const pos = snapshot.position;
    const dx = pose.target.x - pos.x;
    const dz = pose.target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    group.rotation.y = lerpAngle(snapshot.facing, facingToward(pos, pose.target), pose.turn);
    // Step in toward the square as he goes down (visual only; the controller
    // owns the real position, so he settles back as he stands).
    const step = dist > 0.001 ? Math.min(plantAction.config.stepMax, Math.max(0, dist - 0.55)) : 0;
    if (step > 0) {
      group.position.x += (dx / dist) * step * pose.kneel;
      group.position.z += (dz / dist) * step * pose.kneel;
    }
    // Full kneel when the square is in reach after the step; from further away
    // a lighter crouch-and-reach.
    const near = dist - step <= plantAction.config.reach ? 1 : 0.45;
    const kneel = pose.kneel * near;
    // One-knee kneel: hips drop, front (left) thigh forward with the shin
    // upright, back (right) knee to the ground with the shin trailing.
    rig.position.y = rigBaseY - 0.15 * kneel;
    legPivots[0].rotation.x = -1.4 * kneel;
    kneePivots[0].rotation.x = 1.25 * kneel;
    legPivots[1].rotation.x = 0.12 * kneel;
    kneePivots[1].rotation.x = 1.45 * kneel;
    torsoPivot.position.y = 0.34;
    torsoPivot.rotation.x = 0.7 * kneel;
    torsoPivot.rotation.z = 0;
    headPivot.rotation.x = 0.12 * kneel;
    // Tool hand reaches to the soil and pats; the other hand braces on the knee.
    const reach = pose.reach * (0.55 + 0.45 * near);
    armPivots[1].rotation.x = -(1.3 * reach) + 0.45 * pose.dig * reach;
    // Out to the side a little so the trowel hand reads from the follow camera behind.
    armPivots[1].rotation.z = armBaseZ[1] * (1 + 1.6 * reach);
    armPivots[0].rotation.x = -0.55 * kneel;
    shadow.scale.setScalar(1 + 0.15 * kneel);
    shadow.material.opacity = 0.18;
  }

  // frameDt: the game loop's step (seconds). Falls back to the snapshot clock.
  function update(snapshot, frameDt) {
    if (!snapshot) return;
    lastSnapshot = snapshot;
    const fallbackDt = frameDelta(snapshot);
    const dt = Number.isFinite(frameDt) && frameDt >= 0 ? Math.min(0.1, frameDt) : fallbackDt;
    const strideStrength = snapshot.moving ? Math.min(1, snapshot.speed / 1.7) : 0;
    const stride = Math.sin(snapshot.time * 9.5) * 0.55 * strideStrength;
    const bob = Math.abs(Math.sin(snapshot.time * 9.5)) * 0.025 * strideStrength;
    const breathe = Math.sin(snapshot.time * 2.4) * 0.008 * (1 - strideStrength);

    group.position.set(snapshot.position.x, snapshot.position.y ?? 0, snapshot.position.z);
    group.rotation.y = snapshot.facing;
    torsoPivot.position.y = 0.34 + bob;
    torsoPivot.rotation.z = stride * 0.06;
    headPivot.rotation.z = -stride * 0.04;
    torso.scale.y = torsoBaseScaleY * (1 + breathe);
    shadow.scale.setScalar(1 - bob * 0.8);
    shadow.material.opacity = 0.18 - bob * 0.4;

    armPivots[0].rotation.x = stride;
    armPivots[1].rotation.x = -stride;
    legPivots[0].rotation.x = -stride * 0.9;
    legPivots[1].rotation.x = stride * 0.9;
    kneePivots[0].rotation.x = 0;
    kneePivots[1].rotation.x = 0;
    rig.position.y = rigBaseY;
    torsoPivot.rotation.x = 0;
    headPivot.rotation.x = 0;
    armPivots[0].rotation.z = armBaseZ[0];
    armPivots[1].rotation.z = armBaseZ[1];
    toolGroup.rotation.set(0, 0, 0);

    const pose = plantAction.update(dt, { moving: Boolean(snapshot.moving) });
    const actionPose = characterActions.update(dt, { moving: Boolean(snapshot.moving) });
    if (pose) applyPlantPose(pose, snapshot);
    else if (actionPose) applyCharacterActionPose(actionPose, snapshot);
  }

  function getFocusTarget(target = new THREE.Vector3()) {
    target.copy(group.position);
    target.y += 0.66; // head height for this rig's proportions
    return target;
  }

  function setEquippedTool(toolId) {
    equippedToolId = toolId ?? 'hand';
    Object.entries(toolMeshes).forEach(([id, mesh]) => {
      mesh.visible = id === equippedToolId;
    });
  }

  tracker?.trackObject(group);

  update(lastSnapshot);
  setProfile(profile);
  setEquippedTool(equippedToolId);

  return {
    group,
    update,
    getFocusTarget,
    setEquippedTool,
    setProfile,
    playPlantAction,
    playAction,
    isPlanting: () => plantAction.isActive(),
    isActing: () => characterActions.isActive() || plantAction.isActive(),
    getActionKind: () => (plantAction.isActive() ? 'plant' : characterActions.getKind()),
    getActionPose: () => characterActions.getPose(),
    getPlantPose: () => plantAction.getPose(),
    /** Arm joint rotations: [0] is the empty hand, [1] the tool hand (tests and playtest hooks). */
    getArmPose: () => armPivots.map((arm) => ({ x: arm.rotation.x, z: arm.rotation.z })),
  };
}
