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
  maya: { shirt: 0x3da558, pants: 0x34495e, skin: 0xc68a5a, hat: 'goggles', hatColor: 0x2b2b2b, hair: 0x3b2618, height: 0.95 },
  lila: { shirt: 0xf3efe6, pants: 0x8b4595, skin: 0xe2b896, hat: 'chef', hatColor: 0xffffff, height: 0.98 },
  neighbor_pat: { shirt: 0xd9733b, pants: 0x4b6a8a, skin: 0xe8c29c, hat: 'cap', hatColor: 0x2f6d9b, height: 0.97 },
  neighbor_sam: { shirt: 0xe8d36a, pants: 0x6a6450, skin: 0x9a6a46, hat: 'veil', hatColor: 0xf2efe2, height: 1.02 },
  neighbor_jo: { shirt: 0x5d7a3a, pants: 0x5a4a3a, skin: 0xd9a77e, hat: 'beanie', hatColor: 0xb04a3a, height: 0.93 },
  neighbor_robin: { shirt: 0x7a8f9e, pants: 0x3c4a3a, skin: 0xf0cfae, hat: 'bucket', hatColor: 0x8a9a5a, hair: 0x8a5a2a, height: 0.96 },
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

function buildBody(look) {
  if (look.variant === 'old_gus') return buildOldGusBody(look);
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
  const { body, torsoPivot, arms, legs, head, topY: bodyTopY, hasCane } = buildBody(look);
  const figureScale = scale * (look.height ?? 1);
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
