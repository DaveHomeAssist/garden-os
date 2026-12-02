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

export const NPC_LOOKS = {
  old_gus: { shirt: 0x6b4226, pants: 0x4a4038, skin: 0xd8b48a, hat: 'brim', hatColor: 0x8a7a52, height: 1.0 },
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
function mat(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 }));
  return materials.get(color);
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

function buildBody(look) {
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
  return { body, arms, head };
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
  const { body, arms, head } = buildBody(look);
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
  const topY = 1.05 * figureScale;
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
    arms[1].rotation.x = -swing;
    body.position.y = walking ? Math.abs(Math.sin(time * 8)) * 0.03 : Math.sin(time * 2.2) * 0.008;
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
    dispose() {
      tagTexture.dispose();
      tag.material.dispose();
      markerMaterial.dispose();
    },
  };
}
