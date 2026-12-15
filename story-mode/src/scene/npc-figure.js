/**
 * Cheap low-poly townsfolk for the Story Mode zones (Nov 30 town update).
 *
 * Each figure is a handful of primitives (legs, torso, arms, head, hat or
 * hair) sharing module-level geometries and one material per colour, so six
 * neighbours add a few dozen small draw calls and no textures beyond the name
 * tag and the quest marker. Nothing casts shadows.
 *
 * Behaviour, all deterministic (no randomness):
 * - idle: a gentle breathing bob and arm sway;
 * - wander: steps between its home spot and one or two nearby points, with a
 *   pause at each, staying inside its talk radius so the registered
 *   interactable (which is copied, not referenced) still lines up;
 * - when the player is close it stops and turns to face them;
 * - a floating "!" (new request) or "?" (ready to turn in) marker.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bakeVertexColoured, getVertexColourMaterial, openBottomBox } from './vertex-colour-bake.js';

export const NPC_LOOKS = {
  old_gus: {
    variant: 'old_gus',
    shirt: 0x824426,
    vest: 0x546842,
    neckerchief: 0xb0412d,
    leather: 0x442c1a,
    brass: 0xd6ab48,
    pants: 0x494038,
    boots: 0x342419,
    skin: 0xd8b48a,
    blush: 0xc68265,
    hair: 0xe2dfd7,
    eyes: 0x241813,
    hat: 'brim',
    hatColor: 0xa68e5c,
    wheat: 0xe0bd4c,
    leaf: 0x5a7d3a,
    cane: 0x5e3b20,
    height: 1.08,
  },
  maya: { role: 'inventor', build: 0.94, rigHeight: 1.06, hairStyle: 'ponytail', accent: 0x6b4423, metal: 0x9aa3a8, lens: 0x8fd6e3, boots: 0x3a2a1e, shirt: 0x3da558, pants: 0x34495e, skin: 0xc68a5a, hat: 'goggles', hatColor: 0x2b2b2b, hair: 0x3b2618, height: 0.95 },
  lila: { role: 'chef', build: 1.02, rigHeight: 1.06, hair: 0x5a3422, hairStyle: 'bun', apron: 0xffffff, accent: 0x8b4595, longSleeves: true, boots: 0x2b2b2b, shirt: 0xf3efe6, pants: 0x8b4595, skin: 0xe2b896, hat: 'chef', hatColor: 0xffffff, height: 0.98 },
  neighbor_pat: { role: 'gardener', build: 1.12, rigHeight: 1.08, hair: 0x8a6a3a, apron: 0xc9b072, boots: 0x4a3322, shirt: 0xd9733b, pants: 0x4b6a8a, skin: 0xe8c29c, hat: 'cap', hatColor: 0x2f6d9b, height: 0.97 },
  neighbor_sam: { role: 'beekeeper', build: 1.0, rigHeight: 1.1, hair: 0x1e1612, accent: 0x9a8a5a, veil: 0xdcd8c8, longSleeves: true, gloves: 0xe8d9a8, boots: 0x5a4a3a, shirt: 0xe8d36a, pants: 0x6a6450, skin: 0x9a6a46, hat: 'veil', hatColor: 0xf2efe2, height: 1.02 },
  neighbor_jo: { role: 'composter', build: 1.08, rigHeight: 1.04, hair: 0x2a1a10, accent: 0xf2efe2, gloves: 0x4f8a3a, boots: 0x2f3a2a, shirt: 0x5d7a3a, pants: 0x5a4a3a, skin: 0xd9a77e, hat: 'beanie', hatColor: 0xb04a3a, height: 0.93 },
  neighbor_robin: { role: 'birdwatcher', build: 0.92, rigHeight: 1.08, hairStyle: 'short', apron: 0x8a9a5a, accent: 0x2b2b2b, longSleeves: true, boots: 0x4a3a2a, shirt: 0x7a8f9e, pants: 0x3c4a3a, skin: 0xf0cfae, hat: 'bucket', hatColor: 0x8a9a5a, hair: 0x8a5a2a, height: 0.96 },
};
const DEFAULT_LOOK = { shirt: 0xaaaaaa, pants: 0x555555, skin: 0xdab08a, hat: null, height: 0.95 };

const geometries = {};
function geo(key, make) {
  if (!geometries[key]) geometries[key] = make();
  return geometries[key];
}
const materials = new Map();
function mat(color, { roughness = 0.92, metalness = 0 } = {}) {
  const key = `${color}:${roughness}:${metalness}`;
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }
  return materials.get(key);
}

function makeTextTexture(text, { bg = 'rgba(18, 20, 18, 0.85)', fg = '#f7f0da', border = '#e8c84a', w = 256, h = 72, font = '700 40px sans-serif' } = {}) {
  if (typeof document === 'undefined') {
    const texture = new THREE.Texture();
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  let ctx = null;
  try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  // Test DOMs (jsdom) hand back a partial or missing 2D context; the figure
  // must still build, just without painted text.
  if (ctx && typeof ctx.fillText === 'function' && typeof ctx.beginPath === 'function') {
    try {
      ctx.fillStyle = bg;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(2, 2, w - 4, h - 4, 14);
      else ctx.rect(2, 2, w - 4, h - 4);
      ctx.fill();
      if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = fg;
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 1);
    } catch {
      /* leave the tag blank */
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const markerTextures = {};
function markerTexture(kind) {
  if (!markerTextures[kind]) {
    markerTextures[kind] = makeTextTexture(kind === 'ready' ? '?' : '!', {
      bg: kind === 'ready' ? '#3d7a4f' : '#e8c84a',
      fg: kind === 'ready' ? '#ffffff' : '#1e110a',
      border: '#1e110a',
      w: 96,
      h: 96,
      font: '800 70px sans-serif',
    });
  }
  return markerTextures[kind];
}

function buildOldGusBody(look) {
  const body = new THREE.Group();
  body.name = 'old-gus-body';

  const shirtMat = mat(look.shirt, { roughness: 0.82 });
  const vestMat = mat(look.vest, { roughness: 0.9 });
  const neckerchiefMat = mat(look.neckerchief, { roughness: 0.85 });
  const leatherMat = mat(look.leather, { roughness: 0.84 });
  const brassMat = mat(look.brass, { roughness: 0.45, metalness: 0.38 });
  const pantsMat = mat(look.pants, { roughness: 0.88 });
  const bootsMat = mat(look.boots, { roughness: 0.92 });
  const skinMat = mat(look.skin, { roughness: 0.82 });
  const blushMat = mat(look.blush, { roughness: 0.88 });
  const hairMat = mat(look.hair, { roughness: 0.9 });
  const eyesMat = mat(look.eyes, { roughness: 0.35 });
  const glintMat = geo('gus-glint-mat', () => new THREE.MeshBasicMaterial({ color: 0xfff6e8 }));
  const hatMat = mat(look.hatColor, { roughness: 0.88 });
  const wheatMat = mat(look.wheat, { roughness: 0.78 });
  const leafMat = mat(look.leaf, { roughness: 0.82 });
  const caneMat = mat(look.cane, { roughness: 0.76 });

  // --- Torso (matches player-character.js proportions, slightly broader) ---
  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'old-gus-torso';
  torsoPivot.position.y = 0.34;
  body.add(torsoPivot);

  const hipsMesh = new THREE.Mesh(geo('gus-hips', () => {
    const g = new THREE.SphereGeometry(0.105, 14, 10);
    g.scale(1.12, 0.64, 0.94);
    return g;
  }), pantsMat);
  torsoPivot.add(hipsMesh);

  const shirtMesh = new THREE.Mesh(geo('gus-shirt', () => {
    const chest = new THREE.CapsuleGeometry(0.102, 0.105, 6, 14);
    chest.scale(1.15, 0.88, 0.92);
    chest.translate(0, 0.155, 0);
    const collar = new THREE.CylinderGeometry(0.068, 0.084, 0.042, 12);
    collar.translate(0, 0.268, 0);
    return mergeSimple([chest, collar]);
  }), shirtMat);
  torsoPivot.add(shirtMesh);

  const neckerchiefMesh = new THREE.Mesh(geo('gus-neckerchief', () => {
    const band = new THREE.TorusGeometry(0.068, 0.02, 6, 14);
    band.rotateX(Math.PI / 2);
    band.translate(0, 0.272, 0.004);
    const knot = new THREE.SphereGeometry(0.024, 8, 6);
    knot.scale(1.1, 1.25, 0.75);
    knot.translate(0, 0.25, 0.072);
    return mergeSimple([band, knot]);
  }), neckerchiefMat);
  torsoPivot.add(neckerchiefMesh);

  const overallsMesh = new THREE.Mesh(geo('gus-overalls', () => {
    const bib = new RoundedBoxGeometry(0.108, 0.13, 0.026, 2, 0.01);
    bib.rotateX(0.05);
    bib.translate(0, 0.165, 0.088);

    const pocket = new RoundedBoxGeometry(0.058, 0.042, 0.012, 2, 0.004);
    pocket.translate(0, 0.152, 0.103);

    const waist = new THREE.CylinderGeometry(0.108, 0.118, 0.115, 14);
    waist.scale(1.1, 1, 0.92);
    waist.translate(0, 0.065, 0);

    const strapL = new RoundedBoxGeometry(0.024, 0.125, 0.125, 2, 0.007);
    strapL.translate(-0.056, 0.232, 0.004);

    const strapR = new RoundedBoxGeometry(0.024, 0.125, 0.125, 2, 0.007);
    strapR.translate(0.056, 0.232, 0.004);

    return mergeSimple([bib, pocket, waist, strapL, strapR]);
  }), vestMat);
  torsoPivot.add(overallsMesh);

  const beltAndPouch = new THREE.Mesh(geo('gus-belt-pouch', () => {
    const belt = new THREE.CylinderGeometry(0.113, 0.115, 0.028, 14);
    belt.scale(1.11, 1, 0.93);
    belt.translate(0, 0.055, 0);

    const pouch = new RoundedBoxGeometry(0.042, 0.065, 0.055, 2, 0.01);
    pouch.translate(-0.122, 0.045, 0.025);

    const flap = new RoundedBoxGeometry(0.044, 0.02, 0.058, 2, 0.006);
    flap.translate(-0.122, 0.072, 0.027);

    return mergeSimple([belt, pouch, flap]);
  }), leatherMat);
  torsoPivot.add(beltAndPouch);

  const brassHardware = new THREE.Mesh(geo('gus-brass', () => {
    const btnL = new THREE.SphereGeometry(0.01, 8, 6);
    btnL.translate(-0.042, 0.215, 0.103);
    const btnR = new THREE.SphereGeometry(0.01, 8, 6);
    btnR.translate(0.042, 0.215, 0.103);
    const buckle = new THREE.BoxGeometry(0.036, 0.032, 0.014);
    buckle.translate(0, 0.055, 0.105);
    return mergeSimple([btnL, btnR, buckle]);
  }), brassMat);
  torsoPivot.add(brassHardware);

  // --- Head, expressive face, silver beard & wide-brim hat -----------------
  const head = new THREE.Group();
  head.name = 'old-gus-head';
  head.position.y = 0.33;
  torsoPivot.add(head);

  const headSkin = new THREE.Mesh(geo('gus-head-skin', () => {
    const skull = new THREE.SphereGeometry(0.098, 18, 14);
    skull.scale(1.02, 0.97, 0.98);
    const earL = new THREE.SphereGeometry(0.021, 8, 6);
    earL.scale(0.65, 1.05, 0.8);
    earL.translate(-0.096, -0.005, -0.004);
    const earR = new THREE.SphereGeometry(0.021, 8, 6);
    earR.scale(0.65, 1.05, 0.8);
    earR.translate(0.096, -0.005, -0.004);
    return mergeSimple([skull, earL, earR]);
  }), skinMat);
  head.add(headSkin);

  const noseAndCheeks = new THREE.Mesh(geo('gus-nose-cheeks', () => {
    const nose = new THREE.SphereGeometry(0.019, 10, 8);
    nose.scale(0.95, 0.82, 1.08);
    nose.translate(0, -0.01, 0.096);
    const cheekL = new THREE.SphereGeometry(0.018, 8, 6);
    cheekL.scale(1, 0.62, 0.32);
    cheekL.rotateY(-0.42);
    cheekL.translate(-0.056, -0.016, 0.072);
    const cheekR = new THREE.SphereGeometry(0.018, 8, 6);
    cheekR.scale(1, 0.62, 0.32);
    cheekR.rotateY(0.42);
    cheekR.translate(0.056, -0.016, 0.072);
    return mergeSimple([nose, cheekL, cheekR]);
  }), blushMat);
  head.add(noseAndCheeks);

  const eyesMesh = new THREE.Mesh(geo('gus-eyes', () => {
    const eyeL = new THREE.SphereGeometry(0.0115, 10, 8);
    eyeL.translate(-0.034, 0.008, 0.089);
    const eyeR = new THREE.SphereGeometry(0.0115, 10, 8);
    eyeR.translate(0.034, 0.008, 0.089);
    return mergeSimple([eyeL, eyeR]);
  }), eyesMat);
  head.add(eyesMesh);

  const glintsMesh = new THREE.Mesh(geo('gus-eye-glints', () => {
    const glintL = new THREE.SphereGeometry(0.004, 6, 6);
    glintL.translate(-0.03, 0.012, 0.098);
    const glintR = new THREE.SphereGeometry(0.004, 6, 6);
    glintR.translate(0.038, 0.012, 0.098);
    return mergeSimple([glintL, glintR]);
  }), glintMat);
  head.add(glintsMesh);

  const beardAndHair = new THREE.Mesh(geo('gus-beard-hair', () => {
    const hairBack = new THREE.SphereGeometry(0.103, 14, 10);
    hairBack.scale(1.04, 0.74, 1.02);
    hairBack.translate(0, 0.022, -0.018);

    const templeL = new THREE.SphereGeometry(0.027, 8, 6);
    templeL.translate(-0.088, -0.014, 0.018);
    const templeR = new THREE.SphereGeometry(0.027, 8, 6);
    templeR.translate(0.088, -0.014, 0.018);

    const browL = new THREE.CapsuleGeometry(0.009, 0.026, 4, 8);
    browL.rotateZ(Math.PI / 2 - 0.14);
    browL.translate(-0.036, 0.035, 0.088);
    const browR = new THREE.CapsuleGeometry(0.009, 0.026, 4, 8);
    browR.rotateZ(Math.PI / 2 + 0.14);
    browR.translate(0.036, 0.035, 0.088);

    const stacheL = new THREE.CapsuleGeometry(0.014, 0.028, 4, 8);
    stacheL.rotateZ(Math.PI / 2 + 0.28);
    stacheL.translate(-0.025, -0.031, 0.095);
    const stacheR = new THREE.CapsuleGeometry(0.014, 0.028, 4, 8);
    stacheR.rotateZ(Math.PI / 2 - 0.28);
    stacheR.translate(0.025, -0.031, 0.095);

    const beardCore = new THREE.SphereGeometry(0.068, 12, 10);
    beardCore.scale(1.06, 1.12, 0.78);
    beardCore.translate(0, -0.068, 0.056);

    const beardTip = new THREE.SphereGeometry(0.044, 10, 8);
    beardTip.scale(0.92, 1.0, 0.7);
    beardTip.translate(0, -0.106, 0.061);

    const cheekBeardL = new THREE.SphereGeometry(0.038, 8, 6);
    cheekBeardL.translate(-0.052, -0.05, 0.055);
    const cheekBeardR = new THREE.SphereGeometry(0.038, 8, 6);
    cheekBeardR.translate(0.052, -0.05, 0.055);

    return mergeSimple([
      hairBack, templeL, templeR,
      browL, browR, stacheL, stacheR,
      beardCore, beardTip, cheekBeardL, cheekBeardR,
    ]);
  }), hairMat);
  beardAndHair.name = 'old-gus-beard';
  head.add(beardAndHair);

  const hatGroup = new THREE.Group();
  hatGroup.name = 'old-gus-hat';
  hatGroup.rotation.x = -0.05;
  head.add(hatGroup);

  const hatShell = new THREE.Mesh(geo('gus-hat-shell', () => {
    const brim = new THREE.CylinderGeometry(0.168, 0.175, 0.016, 20);
    brim.translate(0, 0.068, 0);
    const lip = new THREE.TorusGeometry(0.168, 0.009, 6, 20);
    lip.rotateX(Math.PI / 2);
    lip.translate(0, 0.073, 0);
    const crown = new THREE.CylinderGeometry(0.078, 0.102, 0.095, 16);
    crown.translate(0, 0.118, 0);
    const dome = new THREE.SphereGeometry(0.078, 14, 8);
    dome.scale(1, 0.32, 1);
    dome.translate(0, 0.164, 0);
    return mergeSimple([brim, lip, crown, dome]);
  }), hatMat);
  hatGroup.add(hatShell);

  const hatBand = new THREE.Mesh(geo('gus-hat-band', () => {
    const band = new THREE.CylinderGeometry(0.098, 0.105, 0.026, 16);
    band.translate(0, 0.086, 0);
    return band;
  }), leatherMat);
  hatGroup.add(hatBand);

  const wheatSprig = new THREE.Mesh(geo('gus-hat-wheat', () => {
    const ear1 = new THREE.CapsuleGeometry(0.008, 0.036, 4, 6);
    ear1.rotateZ(-0.38);
    ear1.translate(0.104, 0.126, 0.03);
    const ear2 = new THREE.CapsuleGeometry(0.007, 0.028, 4, 6);
    ear2.rotateZ(-0.62);
    ear2.translate(0.114, 0.112, 0.044);
    return mergeSimple([ear1, ear2]);
  }), wheatMat);
  hatGroup.add(wheatSprig);

  const hatLeaf = new THREE.Mesh(geo('gus-hat-leaf', () => {
    const leaf = new THREE.CapsuleGeometry(0.007, 0.026, 4, 6);
    leaf.rotateZ(-0.95);
    leaf.translate(0.112, 0.094, 0.02);
    return leaf;
  }), leafMat);
  hatGroup.add(hatLeaf);

  // --- Arms & gnarled walking staff ----------------------------------------
  const sleeveGeo = geo('gus-arm-sleeve', () => {
    const upper = new THREE.CapsuleGeometry(0.035, 0.09, 5, 10);
    upper.translate(0, -0.055, 0);
    const cuff = new THREE.CylinderGeometry(0.038, 0.038, 0.022, 10);
    cuff.translate(0, -0.102, 0);
    return mergeSimple([upper, cuff]);
  });
  const forearmHandGeo = geo('gus-arm-forearm', () => {
    const forearm = new THREE.CapsuleGeometry(0.028, 0.06, 5, 10);
    forearm.translate(0, -0.135, 0);
    const hand = new THREE.SphereGeometry(0.036, 10, 8);
    hand.translate(0, -0.185, 0);
    return mergeSimple([forearm, hand]);
  });

  const arms = [-1, 1].map((side) => {
    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'old-gus-arm-left' : 'old-gus-arm-right';
    armPivot.position.set(side * 0.132, 0.245, 0);
    armPivot.rotation.z = side * 0.11;
    torsoPivot.add(armPivot);
    armPivot.add(new THREE.Mesh(sleeveGeo, shirtMat));
    armPivot.add(new THREE.Mesh(forearmHandGeo, skinMat));
    return armPivot;
  });

  const caneGroup = new THREE.Group();
  caneGroup.name = 'old-gus-cane';
  caneGroup.position.set(0.014, -0.185, 0.032);
  caneGroup.rotation.x = 0.12;
  const caneWood = new THREE.Mesh(geo('gus-cane-wood', () => {
    const shaft = new THREE.CylinderGeometry(0.013, 0.011, 0.42, 8);
    shaft.translate(0, -0.18, 0);
    const crook = new THREE.TorusGeometry(0.032, 0.012, 6, 12, Math.PI);
    crook.rotateY(Math.PI / 2);
    crook.translate(0, 0.03, -0.032);
    return mergeSimple([shaft, crook]);
  }), caneMat);
  const caneTip = new THREE.Mesh(geo('gus-cane-tip', () => {
    const tip = new THREE.CylinderGeometry(0.012, 0.01, 0.036, 8);
    tip.translate(0, -0.382, 0);
    return tip;
  }), brassMat);
  caneGroup.add(caneWood, caneTip);
  arms[1].add(caneGroup);

  // --- Separate animated legs with sturdy work boots -----------------------
  const legTrouserGeo = geo('gus-leg-trouser', () => {
    const upper = new THREE.CapsuleGeometry(0.045, 0.08, 5, 10);
    upper.translate(0, -0.06, 0);
    const lower = new THREE.CapsuleGeometry(0.04, 0.075, 5, 10);
    lower.translate(0, -0.16, 0);
    return mergeSimple([upper, lower]);
  });
  const bootGeo = geo('gus-leg-boot', () => {
    const boot = new THREE.CapsuleGeometry(0.045, 0.05, 4, 10);
    boot.scale(1.05, 0.62, 1.48);
    boot.translate(0, -0.256, 0.024);
    return boot;
  });

  const legs = [-1, 1].map((side) => {
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'old-gus-leg-left' : 'old-gus-leg-right';
    legPivot.position.set(side * 0.064, 0.3, 0);
    body.add(legPivot);
    legPivot.add(new THREE.Mesh(legTrouserGeo, pantsMat));
    legPivot.add(new THREE.Mesh(bootGeo, bootsMat));
    return legPivot;
  });

  return { body, torsoPivot, arms, legs, head, topY: 0.89, hasCane: true };
}

function buildBody(look, key = 'default') {
  if (look.variant === 'old_gus') return buildOldGusBody(look);
  if (look.role) return buildNeighbourBody(look, key);
  const body = new THREE.Group();
  const legs = new THREE.Mesh(geo('legs', () => {
    const g = new THREE.BoxGeometry(0.2, 0.34, 0.12);
    g.translate(0, 0.17, 0);
    return g;
  }), mat(look.pants));
  body.add(legs);
  const torso = new THREE.Mesh(geo('torso', () => {
    const g = new THREE.CylinderGeometry(0.12, 0.15, 0.36, 8);
    g.translate(0, 0.18, 0);
    return g;
  }), mat(look.shirt));
  torso.position.y = 0.33;
  body.add(torso);
  const armGeo = geo('arm', () => {
    const g = new THREE.BoxGeometry(0.06, 0.3, 0.07);
    g.translate(0, -0.15, 0);
    return g;
  });
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Mesh(armGeo, mat(look.shirt));
    arm.position.set(side * 0.17, 0.66, 0);
    body.add(arm);
    return arm;
  });
  const head = new THREE.Mesh(geo('head', () => new THREE.SphereGeometry(0.12, 10, 8)), mat(look.skin));
  head.position.y = 0.82;
  body.add(head);
  if (look.hair) {
    const hair = new THREE.Mesh(geo('hair', () => {
      const g = new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      return g;
    }), mat(look.hair));
    hair.position.y = 0.83;
    body.add(hair);
  }
  const hatColor = look.hatColor ?? 0x333333;
  let hat = null;
  switch (look.hat) {
    case 'brim':
      hat = new THREE.Mesh(geo('hat-brim', () => {
        const brim = new THREE.CylinderGeometry(0.2, 0.2, 0.02, 12);
        const crown = new THREE.CylinderGeometry(0.1, 0.11, 0.1, 10);
        crown.translate(0, 0.06, 0);
        return mergeSimple([brim, crown]);
      }), mat(hatColor));
      hat.position.y = 0.92;
      break;
    case 'cap':
      hat = new THREE.Mesh(geo('hat-cap', () => {
        const dome = new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        const bill = new THREE.BoxGeometry(0.16, 0.015, 0.12);
        bill.translate(0, 0.005, 0.13);
        return mergeSimple([dome, bill]);
      }), mat(hatColor));
      hat.position.y = 0.85;
      break;
    case 'chef':
      hat = new THREE.Mesh(geo('hat-chef', () => new THREE.CylinderGeometry(0.11, 0.09, 0.16, 10)), mat(hatColor));
      hat.position.y = 0.99;
      break;
    case 'beanie':
      hat = new THREE.Mesh(geo('hat-beanie', () => new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat(hatColor));
      hat.position.y = 0.85;
      hat.scale.y = 1.25;
      break;
    case 'bucket':
      hat = new THREE.Mesh(geo('hat-bucket', () => new THREE.CylinderGeometry(0.11, 0.17, 0.09, 10)), mat(hatColor));
      hat.position.y = 0.93;
      break;
    case 'veil':
      hat = new THREE.Mesh(geo('hat-veil', () => {
        const brim = new THREE.CylinderGeometry(0.2, 0.2, 0.02, 12);
        const veil = new THREE.CylinderGeometry(0.16, 0.18, 0.16, 10, 1, true);
        veil.translate(0, -0.08, 0);
        return mergeSimple([brim, veil]);
      }), mat(hatColor));
      hat.position.y = 0.93;
      break;
    case 'goggles':
      hat = new THREE.Mesh(geo('hat-goggles', () => {
        const band = new THREE.TorusGeometry(0.125, 0.015, 4, 14);
        band.rotateX(Math.PI / 2);
        return band;
      }), mat(hatColor));
      hat.position.y = 0.86;
      break;
    default:
      break;
  }
  if (hat) body.add(hat);
  return { body, torsoPivot: null, arms, legs: null, head, topY: 1.05, hasCane: false };
}

// --- Stylised neighbours (Dec 15 2026) --------------------------------------
// The six Village neighbours share Old Gus's proportions (hips at 0.34, a big
// round head, short legs) but are baked the gardener way: every part under a
// joint is merged into one vertex-coloured mesh and all of them share one
// material (vertex-colour-bake.js), so a neighbour costs six draws (torso,
// head, two arms, two legs) and one shader program covers all six.

const shade = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getHex();

function neighbourTorsoParts(look) {
  const w = look.build ?? 1;
  const parts = [];
  const hips = new THREE.SphereGeometry(0.1, 8, 4);
  hips.scale(1.1 * w, 0.62, 0.92);
  parts.push([hips, look.pants]);
  const chest = new THREE.CylinderGeometry(0.098, 0.11, 0.2, 8, 1, true);
  chest.scale(w, 1, 0.9);
  chest.translate(0, 0.12, 0);
  parts.push([chest, look.shirt]);
  const shoulders = new THREE.SphereGeometry(0.1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  shoulders.scale(1.12 * w, 0.42, 0.9);
  shoulders.translate(0, 0.218, 0);
  parts.push([shoulders, look.shirt]);
  const collar = new THREE.CylinderGeometry(0.048, 0.058, 0.035, 6, 1, true);
  collar.translate(0, 0.262, 0);
  parts.push([collar, look.collar ?? shade(look.shirt, 0.8)]);
  const neck = new THREE.CylinderGeometry(0.032, 0.036, 0.06, 6, 1, true);
  neck.translate(0, 0.29, 0);
  parts.push([neck, look.skin]);
  const z = 0.098 * Math.min(1, 0.9 * w) + 0.012;
  switch (look.role) {
    case 'inventor': {
      const belt = new THREE.CylinderGeometry(0.112 * w, 0.114 * w, 0.026, 8, 1, true);
      belt.scale(1, 1, 0.92);
      belt.translate(0, 0.035, 0);
      const pouch = new THREE.BoxGeometry(0.04, 0.055, 0.045);
      pouch.translate(-0.1 * w, 0.02, 0.05);
      const wrench = new THREE.BoxGeometry(0.014, 0.075, 0.012);
      wrench.rotateZ(0.3);
      wrench.translate(0.085 * w, 0.02, 0.085);
      parts.push([belt, look.accent], [pouch, look.accent], [wrench, look.metal]);
      break;
    }
    case 'chef': {
      const apron = new THREE.BoxGeometry(0.15 * w, 0.17, 0.012);
      apron.translate(0, 0.0, z - 0.004);
      const btnL = new THREE.BoxGeometry(0.016, 0.016, 0.01);
      btnL.translate(-0.03, 0.17, z - 0.006);
      const btnR = new THREE.BoxGeometry(0.016, 0.016, 0.01);
      btnR.translate(0.03, 0.17, z - 0.006);
      const scarf = new THREE.TorusGeometry(0.052, 0.014, 4, 8);
      scarf.rotateX(Math.PI / 2);
      scarf.translate(0, 0.262, 0.006);
      parts.push([apron, look.apron], [btnL, look.accent], [btnR, look.accent], [scarf, look.pants]);
      break;
    }
    case 'gardener': {
      const bib = new THREE.BoxGeometry(0.13 * w, 0.17, 0.012);
      bib.translate(0, 0.07, z);
      const carrot = new THREE.ConeGeometry(0.012, 0.05, 5);
      carrot.rotateZ(Math.PI);
      carrot.translate(0.032, 0.15, z + 0.01);
      const tops = new THREE.BoxGeometry(0.02, 0.022, 0.006);
      tops.translate(0.032, 0.185, z + 0.01);
      parts.push([bib, look.apron], [carrot, 0xe07b28], [tops, 0x4f8a3a]);
      break;
    }
    case 'beekeeper': {
      const zip = new THREE.BoxGeometry(0.01, 0.2, 0.006);
      zip.translate(0, 0.12, z - 0.006);
      const pocket = new THREE.BoxGeometry(0.04, 0.035, 0.008);
      pocket.translate(-0.045, 0.165, z - 0.008);
      parts.push([zip, look.accent], [pocket, shade(look.shirt, 0.88)]);
      break;
    }
    case 'composter': {
      const bib = new THREE.BoxGeometry(0.11 * w, 0.12, 0.014);
      bib.translate(0, 0.14, z);
      const strapL = new THREE.BoxGeometry(0.02, 0.1, 0.012);
      strapL.translate(-0.045, 0.215, z - 0.012);
      const strapR = new THREE.BoxGeometry(0.02, 0.1, 0.012);
      strapR.translate(0.045, 0.215, z - 0.012);
      parts.push([bib, look.pants], [strapL, look.pants], [strapR, look.pants]);
      break;
    }
    case 'birdwatcher': {
      const barrelL = new THREE.CylinderGeometry(0.017, 0.017, 0.05, 6);
      barrelL.rotateX(Math.PI / 2);
      barrelL.translate(-0.022, 0.16, z + 0.02);
      const barrelR = new THREE.CylinderGeometry(0.017, 0.017, 0.05, 6);
      barrelR.rotateX(Math.PI / 2);
      barrelR.translate(0.022, 0.16, z + 0.02);
      const vest = new THREE.BoxGeometry(0.15 * w, 0.06, 0.01);
      vest.translate(0, 0.06, z - 0.004);
      parts.push([barrelL, look.accent], [barrelR, look.accent], [vest, look.apron]);
      break;
    }
    default:
      break;
  }
  return parts;
}

function neighbourHeadParts(look) {
  const parts = [];
  const skull = new THREE.SphereGeometry(0.1, 9, 7);
  skull.scale(1, 0.96, 0.97);
  parts.push([skull, look.skin]);
  [-1, 1].forEach((side) => {
    const ear = new THREE.SphereGeometry(0.02, 4, 3);
    ear.scale(0.65, 1, 0.8);
    ear.translate(side * 0.098, -0.006, -0.004);
    parts.push([ear, look.skin]);
    const eye = new THREE.SphereGeometry(0.012, 5, 3);
    eye.translate(side * 0.034, 0.006, 0.09);
    parts.push([eye, 0x241813]);
    const cheek = new THREE.SphereGeometry(0.016, 4, 3);
    cheek.scale(1, 0.6, 0.35);
    cheek.translate(side * 0.055, -0.024, 0.078);
    parts.push([cheek, blushOf(look.skin)]);
  });
  const nose = new THREE.SphereGeometry(0.017, 5, 3);
  nose.translate(0, -0.012, 0.097);
  parts.push([nose, shade(look.skin, 0.9)]);
  const mouth = new THREE.BoxGeometry(0.028, 0.006, 0.006);
  mouth.translate(0, -0.046, 0.091);
  parts.push([mouth, 0x7c4a35]);

  const hair = look.hair ?? shade(look.skin, 0.35);
  const cap = new THREE.SphereGeometry(0.104, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.56);
  cap.rotateX(-0.32);
  cap.translate(0, 0.006, -0.012);
  parts.push([cap, hair]);
  if (look.hairStyle === 'ponytail') {
    const tail = new THREE.SphereGeometry(0.038, 5, 4);
    tail.scale(0.8, 1.5, 0.8);
    tail.translate(0, -0.03, -0.11);
    parts.push([tail, hair]);
  } else if (look.hairStyle === 'bun') {
    const bun = new THREE.SphereGeometry(0.04, 5, 4);
    bun.translate(0, -0.005, -0.105);
    parts.push([bun, hair]);
  }

  const hat = look.hatColor ?? 0x333333;
  let top = 0.1;
  switch (look.hat) {
    case 'goggles': {
      const band = new THREE.TorusGeometry(0.103, 0.011, 3, 12);
      band.rotateX(Math.PI / 2 - 0.3);
      band.translate(0, 0.045, 0.004);
      parts.push([band, hat]);
      [-1, 1].forEach((side) => {
        const rim = new THREE.CylinderGeometry(0.027, 0.027, 0.024, 8);
        rim.rotateX(Math.PI / 2 - 0.3);
        rim.translate(side * 0.036, 0.07, 0.088);
        const lens = new THREE.CylinderGeometry(0.019, 0.019, 0.006, 8);
        lens.rotateX(Math.PI / 2 - 0.3);
        lens.translate(side * 0.036, 0.072, 0.1);
        parts.push([rim, look.metal ?? 0xc9a54a], [lens, look.lens ?? 0x8fd6e3]);
      });
      top = 0.12;
      break;
    }
    case 'chef': {
      const band = new THREE.CylinderGeometry(0.097, 0.1, 0.05, 10, 1, true);
      band.translate(0, 0.075, 0);
      const puff = new THREE.SphereGeometry(0.112, 8, 5);
      puff.scale(1, 0.72, 1);
      puff.translate(0, 0.15, 0);
      parts.push([band, hat], [puff, hat]);
      top = 0.23;
      break;
    }
    case 'cap': {
      const dome = new THREE.SphereGeometry(0.108, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.translate(0, 0.012, 0);
      const bill = new THREE.BoxGeometry(0.13, 0.012, 0.085);
      bill.rotateX(-0.12);
      bill.translate(0, 0.018, 0.13);
      const button = new THREE.SphereGeometry(0.012, 5, 3);
      button.translate(0, 0.12, 0);
      parts.push([dome, hat], [bill, shade(hat, 0.82)], [button, shade(hat, 0.82)]);
      top = 0.13;
      break;
    }
    case 'veil': {
      // Beekeeper's hat with the veil rolled up round the crown.
      const brim = new THREE.CylinderGeometry(0.17, 0.17, 0.014, 12);
      brim.translate(0, 0.07, 0);
      const crown = new THREE.CylinderGeometry(0.082, 0.098, 0.085, 10);
      crown.translate(0, 0.118, 0);
      const roll = new THREE.TorusGeometry(0.1, 0.022, 4, 10);
      roll.rotateX(Math.PI / 2);
      roll.translate(0, 0.09, 0);
      parts.push([brim, hat], [crown, hat], [roll, look.veil ?? 0xd8d4c4]);
      top = 0.16;
      break;
    }
    case 'beanie': {
      const dome = new THREE.SphereGeometry(0.11, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.scale(1, 1.18, 1);
      dome.translate(0, 0.012, 0);
      const cuff = new THREE.CylinderGeometry(0.111, 0.113, 0.04, 10, 1, true);
      cuff.translate(0, 0.022, 0);
      const pom = new THREE.SphereGeometry(0.03, 5, 3);
      pom.translate(0, 0.15, 0);
      parts.push([dome, hat], [cuff, shade(hat, 0.82)], [pom, look.accent ?? 0xf2efe2]);
      top = 0.17;
      break;
    }
    case 'bucket': {
      const crown = new THREE.CylinderGeometry(0.088, 0.106, 0.075, 10);
      crown.translate(0, 0.085, 0);
      const brim = new THREE.CylinderGeometry(0.106, 0.155, 0.03, 12);
      brim.translate(0, 0.04, 0);
      const band = new THREE.CylinderGeometry(0.104, 0.107, 0.016, 10, 1, true);
      band.translate(0, 0.06, 0);
      parts.push([crown, hat], [brim, hat], [band, shade(hat, 0.7)]);
      top = 0.125;
      break;
    }
    default:
      break;
  }
  return { parts, top };
}

function neighbourArmParts(look, side) {
  const sleeve = new THREE.CylinderGeometry(0.034, 0.03, 0.12, 6, 1, true);
  sleeve.translate(0, -0.06, 0);
  const forearm = new THREE.CylinderGeometry(0.026, 0.024, 0.08, 6, 1, true);
  forearm.translate(0, -0.155, 0);
  const hand = new THREE.SphereGeometry(0.032, 5, 4);
  hand.translate(0, -0.205, 0);
  const parts = [
    [sleeve, look.shirt],
    [forearm, look.longSleeves ? look.shirt : look.skin],
    [hand, look.gloves ?? look.skin],
  ];
  if (side > 0 && look.role === 'birdwatcher') {
    const notebook = new THREE.BoxGeometry(0.05, 0.065, 0.012);
    notebook.translate(0, -0.215, 0.035);
    parts.push([notebook, 0xb0412d]);
  }
  return parts;
}

function neighbourLegParts(look) {
  // Trouser runs from the hip (+0.005) down into the boot top (-0.24) so the
  // leg never shows a gap above the boot, standing or mid-stride.
  const trouser = new THREE.CylinderGeometry(0.042, 0.036, 0.255, 6, 1, true);
  trouser.translate(0, -0.1225, 0);
  const boot = openBottomBox(0.075, 0.06, 0.12);
  boot.translate(0, -0.27, 0.018);
  return [[trouser, look.pants], [boot, look.boots ?? 0x3a2a1e]];
}

function blushOf(skin) {
  return new THREE.Color(skin).lerp(new THREE.Color(0xe2574d), 0.35).getHex();
}

const neighbourHatTops = new Map();

function buildNeighbourBody(look, key) {
  const material = getVertexColourMaterial();
  const w = look.build ?? 1;
  const body = new THREE.Group();
  body.name = 'neighbour-body';
  const bakedMesh = (name, make) => {
    const mesh = new THREE.Mesh(geo('nb:' + key + ':' + name, () => bakeVertexColoured(make())), material);
    mesh.name = 'neighbour-' + name + '-mesh';
    return mesh;
  };

  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'neighbour-torso';
  torsoPivot.position.y = 0.34;
  body.add(torsoPivot);
  torsoPivot.add(bakedMesh('torso', () => neighbourTorsoParts(look)));

  const head = new THREE.Group();
  head.name = 'neighbour-head';
  head.position.y = 0.36;
  torsoPivot.add(head);
  head.add(bakedMesh('head', () => {
    const { parts, top } = neighbourHeadParts(look);
    neighbourHatTops.set(key, top);
    return parts;
  }));
  const hatTop = neighbourHatTops.get(key) ?? 0.1;

  const arms = [-1, 1].map((side) => {
    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'neighbour-arm-left' : 'neighbour-arm-right';
    armPivot.position.set(side * 0.124 * w, 0.232, 0);
    armPivot.rotation.z = side * 0.1;
    torsoPivot.add(armPivot);
    armPivot.add(bakedMesh(side < 0 ? 'arm-l' : 'arm-r', () => neighbourArmParts(look, side)));
    return armPivot;
  });

  const legs = [-1, 1].map((side) => {
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'neighbour-leg-left' : 'neighbour-leg-right';
    legPivot.position.set(side * 0.062 * Math.min(w, 1.1), 0.3, 0);
    body.add(legPivot);
    legPivot.add(bakedMesh('leg', () => neighbourLegParts(look)));
    return legPivot;
  });

  return { body, torsoPivot, arms, legs, head, topY: 0.34 + 0.36 + hatTop, hasCane: false };
}

/** Merge a few small non-indexed geometries without pulling in BufferGeometryUtils. */
function mergeSimple(parts) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = flat.reduce((sum, g) => sum + g.attributes.position.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  let offset = 0;
  flat.forEach((g) => {
    position.set(g.attributes.position.array, offset * 3);
    normal.set(g.attributes.normal.array, offset * 3);
    offset += g.attributes.position.count;
  });
  flat.forEach((g, index) => {
    if (g !== parts[index]) g.dispose();
    parts[index].dispose?.();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return merged;
}

function hashString(value) {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = ((h * 31) + value.charCodeAt(i)) >>> 0;
  return h;
}

const FACE_DISTANCE = 2.6;
const WALK_SPEED = 0.45;

/**
 * @param {object} npc runtime NPC ({ id, name, ... })
 * @param {{ x: number, z: number }} home standing spot (outside blockers)
 * @param {object} [options]
 * @param {Array<{x:number,z:number}>} [options.wander] extra points to amble between (keep within ~0.5 m)
 * @param {number} [options.scale]
 */
export function createNpcFigure(npc, home, { wander = null, scale = 1.35, label = npc.name } = {}) {
  const look = NPC_LOOKS[npc.id] ?? DEFAULT_LOOK;
  const group = new THREE.Group();
  group.name = `npc:${npc.id}`;
  const { body, torsoPivot, arms, legs, head, topY: bodyTopY, hasCane } = buildBody(look, NPC_LOOKS[npc.id] ? npc.id : 'default');
  // Stylised neighbours carry their own height on the rig (rigHeight); the
  // primitive fallback keeps height.
  const figureScale = scale * ((look.role ? look.rigHeight : null) ?? look.height ?? 1);
  body.scale.setScalar(figureScale);
  group.add(body);

  const shadow = new THREE.Mesh(
    geo('shadow', () => new THREE.CircleGeometry(0.26, 14)),
    geo('shadow-mat', () => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false })),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  shadow.scale.setScalar(figureScale);
  group.add(shadow);

  const tagTexture = makeTextTexture(label);
  // Name tags and markers keep a fixed on-screen size (sizeAttenuation off)
  // so they stay readable on a phone however far back the camera sits:
  // about 3.2% of the viewport height, i.e. ~27 px tall with ~14 px text on
  // an 844 px phone screen.
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTexture, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: false }));
  const topY = (bodyTopY ?? 1.05) * figureScale;
  tag.position.y = topY + 0.12;
  tag.center.set(0.5, 0);
  tag.scale.set(0.111, 0.031, 1);
  tag.renderOrder = 6;
  group.add(tag);

  const markerMaterial = new THREE.SpriteMaterial({ map: markerTexture('offer'), transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: false });
  const marker = new THREE.Sprite(markerMaterial);
  // Same anchor as the tag, shifted up by the tag's height plus a gap so the
  // "!"/"?" never covers the name at any camera distance.
  marker.position.y = topY + 0.12;
  marker.center.set(0.5, -0.8);
  marker.scale.set(0.046, 0.046, 1);
  marker.renderOrder = 7;
  marker.visible = false;
  group.add(marker);

  const points = [{ x: home.x, z: home.z }, ...(Array.isArray(wander) ? wander : [])];
  const seed = hashString(npc.id);
  let time = (seed % 1000) / 100;
  let pointIndex = 0;
  let pauseLeft = 1.5 + (seed % 3);
  let markerKind = null;
  let facing = (seed % 628) / 100;
  const position = { x: home.x, z: home.z };
  group.position.set(home.x, 0, home.z);
  group.rotation.y = facing;

  function setMarker(kind) {
    const next = kind === 'ready' || kind === 'offer' ? kind : null;
    if (next === markerKind) return;
    markerKind = next;
    marker.visible = Boolean(next);
    if (next) {
      markerMaterial.map = markerTexture(next);
      markerMaterial.needsUpdate = true;
    }
  }

  function turnTowards(target, dt) {
    let delta = target - facing;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    facing += delta * Math.min(1, dt * 6);
    group.rotation.y = facing;
  }

  function update(dt = 1 / 60, playerPosition = null) {
    const step = Math.min(0.1, Math.max(0, dt));
    time += step;
    let walking = false;
    const near = playerPosition
      && Math.hypot(playerPosition.x - position.x, playerPosition.z - position.z) < FACE_DISTANCE;
    if (near) {
      turnTowards(Math.atan2(playerPosition.x - position.x, playerPosition.z - position.z), step);
    } else if (points.length > 1) {
      if (pauseLeft > 0) {
        pauseLeft -= step;
      } else {
        const target = points[pointIndex];
        const dx = target.x - position.x;
        const dz = target.z - position.z;
        const distance = Math.hypot(dx, dz);
        if (distance < 0.03) {
          pointIndex = (pointIndex + 1) % points.length;
          pauseLeft = 2.5 + ((seed + pointIndex * 7) % 4);
        } else {
          const move = Math.min(distance, WALK_SPEED * step);
          position.x += (dx / distance) * move;
          position.z += (dz / distance) * move;
          turnTowards(Math.atan2(dx, dz), step);
          walking = true;
        }
      }
    }
    group.position.set(position.x, 0, position.z);
    const swing = walking ? Math.sin(time * 8) * 0.5 : Math.sin(time * 1.6) * 0.06;
    arms[0].rotation.x = swing;
    arms[1].rotation.x = hasCane
      ? (walking ? -0.14 - swing * 0.45 : -0.16 + Math.sin(time * 1.4) * 0.025)
      : -swing;
    if (legs) {
      const legSwing = walking ? Math.sin(time * 8) * 0.48 : 0;
      legs[0].rotation.x = walking ? -legSwing : 0;
      legs[1].rotation.x = walking ? legSwing : 0;
    }
    if (torsoPivot) {
      const bob = walking ? Math.abs(Math.sin(time * 8)) * 0.024 : Math.sin(time * 2.2) * 0.007;
      torsoPivot.position.y = 0.34 + bob;
      torsoPivot.rotation.z = walking ? Math.sin(time * 8) * 0.032 : 0;
      head.rotation.x = Math.sin(time * 1.3) * 0.025;
    } else {
      body.position.y = walking ? Math.abs(Math.sin(time * 8)) * 0.03 : Math.sin(time * 2.2) * 0.008;
    }
    head.rotation.z = Math.sin(time * 0.7) * 0.05;
    if (marker.visible) marker.position.y = topY + 0.12 + Math.sin(time * 3) * 0.05;
  }

  return {
    npcId: npc.id,
    group,
    home: { ...home },
    getPosition: () => ({ ...position }),
    setMarker,
    getMarker: () => markerKind,
    update,
    /** World anchor and sprite scale of the name tag (HUD label dodge, hud-label-dodge.js). */
    getTagInfo: () => ({
      anchor: { x: position.x, y: tag.position.y, z: position.z },
      scaleX: tag.scale.x,
      scaleY: tag.scale.y,
    }),
    /** Fade the tag (and its '!' / '?') while it sits under a HUD box. */
    setTagDodged(dodged) {
      const opacity = dodged ? 0.15 : 1;
      if (tag.material.opacity === opacity) return;
      tag.material.opacity = opacity;
      markerMaterial.opacity = opacity;
    },
    isTagDodged: () => tag.material.opacity < 1,
    dispose() {
      tagTexture.dispose();
      tag.material.dispose();
      markerMaterial.dispose();
    },
  };
}
