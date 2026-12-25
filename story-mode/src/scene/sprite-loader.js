/**
 * Sprite Loader — loads PNG sprite assets and sprite sheets for Three.js.
 *
 * All textures live in assets/textures/ and are resolved by Vite at build time.
 * Sprite sheets are sliced into individual frames via UV offset/repeat.
 *
 * Loading is ON DEMAND (perf audit PERF-01): nothing is fetched at scene init.
 * The first getGrowthTexture()/getCropIcon() call for a crop starts that one
 * crop's fetch and returns the procedural placeholder meanwhile; when the PNG
 * arrives, onSpriteLoaded() listeners fire so the scene can swap it in.
 *
 * Usage:
 *   import { getGrowthTexture, onSpriteLoaded } from './sprite-loader.js';
 *   const off = onSpriteLoaded(() => resyncAccents());
 *   const tex = getGrowthTexture('lettuce', 2);  // placeholder now, PNG later
 *   await whenSpritesSettled();                  // every requested PNG settled
 */
import * as THREE from 'three';
import { getCropById } from '../data/crops.js';

/* ── Asset Manifest ─────────────────────────────────────────────────── */

const CROP_TEXTURE_IDS = [
  'beet',
  'beit_cucumber',
  'bok_choy',
  'broccoli',
  'bush_cucumber',
  'chard',
  'chives',
  'cilantro',
  'compact_cabbage',
  'compact_tomato',
  'dill',
  'eggplant',
  'garlic',
  'ghost_pepper',
  'head_lettuce',
  'kale',
  'kohlrabi',
  'lemon_tree',
  'marsh_marigold',
  'meadow_sage',
  'mizuna',
  'mustard_greens',
  'nasturtium',
  'parsley',
  'pepper',
  'pole_beans',
  'prairie_onion',
  'red_lettuce',
  'scallion',
  'shiitake_mushroom',
  'slicing_cucumber',
  'tatsoi',
  'turnip',
  'vanilla_orchid',
  'watercress',
  'wild_clover',
  'wild_garlic',
  'wild_rice',
  'woodland_strawberry',
  'zucchini',
];

const SINGLE_ASSETS = {
  'crop-lettuce':  { file: 'crop-lettuce.webp',  w: 256,  h: 256 },
  'crop-spinach':  { file: 'crop-spinach.webp',  w: 256,  h: 256 },
  'crop-arugula':  { file: 'crop-arugula.webp',  w: 256,  h: 256 },
  'crop-radish':   { file: 'crop-radish.webp',   w: 256,  h: 256 },
  'crop-basil':    { file: 'crop-basil.webp',    w: 256,  h: 256 },
  'crop-marigold': { file: 'crop-marigold.webp', w: 256,  h: 256 },
  'crop-cherry_tom': { file: 'crop-cherry_tom.webp', w: 256, h: 256 },
  'crop-carrot':     { file: 'crop-carrot.webp',     w: 256, h: 256 },
  'crop-onion':      { file: 'crop-onion.webp',      w: 256, h: 256 },
  'crop-bush_beans': { file: 'crop-bush_beans.webp', w: 256, h: 256 },
  'crop-peas':       { file: 'crop-peas.webp',       w: 256, h: 256 },
  ...Object.fromEntries(CROP_TEXTURE_IDS.map((id) => [`crop-${id}`, { file: `crop-${id}.webp`, w: 256, h: 256 }])),
};

const SHEET_ASSETS = {
  'grow-lettuce':  { file: 'grow-lettuce.webp',  w: 1024, h: 256, cols: 4, rows: 1 },
  'grow-spinach':  { file: 'grow-spinach.webp',  w: 1024, h: 256, cols: 4, rows: 1 },
  'grow-arugula':  { file: 'grow-arugula.webp',  w: 1024, h: 256, cols: 4, rows: 1 },
  'grow-radish':   { file: 'grow-radish.webp',   w: 1024, h: 256, cols: 4, rows: 1 },
  'grow-basil':    { file: 'grow-basil.webp',    w: 1024, h: 256, cols: 4, rows: 1 },
  'grow-marigold': { file: 'grow-marigold.webp', w: 1024, h: 256, cols: 4, rows: 1 },
};

/** Every texture file the loader fetches (for asset-trim tests). */
export function getSpriteManifestFiles() {
  return [...Object.values(SINGLE_ASSETS), ...Object.values(SHEET_ASSETS)].map(({ file }) => file);
}

/** Named growth stage indices */
export const GROWTH_STAGE = { SEED: 0, SPROUT: 1, GROWING: 2, HARVEST: 3 };



/* ── Internal State ─────────────────────────────────────────────────── */

const texLoader = new THREE.TextureLoader();
const textureCache = new Map();   // key → THREE.Texture
const frameCache = new Map();     // 'sheetKey:frameIndex' → THREE.Texture
let loadPromise = null;
let missingAssets = [];
const pendingLoads = new Map();   // key → Promise<THREE.Texture|null> (queued or in flight)
const loadQueue = [];             // [{ key, file, resolve }] waiting for a fetch slot
let activeLoads = 0;
let loaderGeneration = 0;         // bumped by disposeSprites(); stale loads are dropped

/** At most this many crop PNG fetches run at once (the rest wait in order). */
export const MAX_CONCURRENT_SPRITE_LOADS = 4;
const failedKeys = new Set();     // keys whose PNG failed (never refetched)
const loadListeners = new Set();  // (key, texture|null) => void

/* ── Texture path resolution ────────────────────────────────────────── */

/** Resolve asset path relative to Vite base */
function assetPath(filename) {
  return new URL(`../../assets/textures/${filename}`, import.meta.url).href;
}

/* ── Loading ────────────────────────────────────────────────────────── */

function loadOne(key, filename, generation = loaderGeneration) {
  if (!filename) {
    console.warn(`[sprite-loader] missing texture filename for: ${key}`);
    missingAssets.push(key);
    return Promise.resolve(null);
  }

  return new Promise((resolve, reject) => {
    texLoader.load(
      assetPath(filename),
      (texture) => {
        if (generation !== loaderGeneration) {
          // Scene torn down while this PNG was in flight: don't resurrect it.
          texture.dispose();
          resolve(null);
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        textureCache.set(key, texture);
        resolve(texture);
      },
      undefined,
      () => {
        console.warn(`[sprite-loader] missing texture: ${filename}`);
        missingAssets.push(key);
        resolve(null);
      },
    );
  });
}

function notifyLoaded(key, texture) {
  for (const listener of [...loadListeners]) {
    try { listener(key, texture); } catch (err) { console.warn('[sprite-loader] listener failed', err); }
  }
}

/**
 * Start fetching one manifest texture if it is not cached, in flight or failed.
 * Returns the in-flight promise (or a resolved one). No-op outside a browser.
 */
export function requestTexture(key) {
  if (textureCache.has(key)) return Promise.resolve(textureCache.get(key));
  if (pendingLoads.has(key)) return pendingLoads.get(key);
  if (failedKeys.has(key)) return Promise.resolve(null);
  const asset = SINGLE_ASSETS[key] ?? SHEET_ASSETS[key];
  if (!asset || typeof document === 'undefined') return Promise.resolve(null);
  const generation = loaderGeneration;
  const promise = new Promise((resolve) => {
    loadQueue.push({ key, file: asset.file, resolve });
    pumpLoadQueue();
  }).then((texture) => {
    if (generation !== loaderGeneration) return null;
    pendingLoads.delete(key);
    if (!texture) failedKeys.add(key);
    notifyLoaded(key, texture);
    return texture;
  });
  pendingLoads.set(key, promise);
  return promise;
}

/** Start queued fetches while fewer than MAX_CONCURRENT_SPRITE_LOADS are active. */
function pumpLoadQueue() {
  while (activeLoads < MAX_CONCURRENT_SPRITE_LOADS && loadQueue.length > 0) {
    const { key, file, resolve } = loadQueue.shift();
    activeLoads += 1;
    loadOne(key, file).then((texture) => {
      activeLoads -= 1;
      resolve(texture);
      pumpLoadQueue();
    });
  }
}

/** Fetches currently running (never above MAX_CONCURRENT_SPRITE_LOADS). */
export function getActiveSpriteLoadCount() {
  return activeLoads;
}

/** Subscribe to on-demand loads. Returns an unsubscribe function. */
export function onSpriteLoaded(listener) {
  loadListeners.add(listener);
  return () => loadListeners.delete(listener);
}

/** Number of sprite fetches still in flight. */
export function getPendingSpriteCount() {
  return pendingLoads.size;
}

/** Resolves once every texture requested so far has loaded or failed. */
export async function whenSpritesSettled() {
  while (pendingLoads.size > 0) await Promise.all([...pendingLoads.values()]);
}

/**
 * Optional warm-up: fetch the sprites for the given crop ids only (e.g. the
 * crops already planted in a save). With no ids it fetches nothing, so scene
 * init stays free of crop PNG traffic. Safe to call repeatedly.
 */
export function loadSprites(cropIds = []) {
  for (const cropId of cropIds) requestTexture(spriteKeyForCrop(cropId));
  loadPromise = whenSpritesSettled();
  return loadPromise;
}

/** The one texture a crop's growth accent uses: its sheet, else its icon. */
function spriteKeyForCrop(cropId) {
  const sheetKey = `grow-${cropId}`;
  return SHEET_ASSETS[sheetKey] ? sheetKey : `crop-${cropId}`;
}

/* ── Accessors ──────────────────────────────────────────────────────── */

/**
 * Get a loaded single texture by key (e.g. 'crop-lettuce', 'bed-empty').
 * Returns null if the asset was missing or not yet loaded.
 */
export function getTexture(key) {
  return textureCache.get(key) ?? null;
}

/**
 * Slice a single frame from a sprite sheet.
 * Uses UV offset/repeat on a cloned texture — no canvas copy needed.
 *
 * @param {string} sheetKey  e.g. 'grow-lettuce'
 * @param {number} index     0-based frame index (left to right, top to bottom)
 * @returns {THREE.Texture|null}
 */
export function getFrame(sheetKey, index) {
  const cacheKey = `${sheetKey}:${index}`;
  if (frameCache.has(cacheKey)) return frameCache.get(cacheKey);

  const sheet = SHEET_ASSETS[sheetKey];
  if (!sheet) return null;

  const baseTex = textureCache.get(sheetKey);
  if (!baseTex) return null;

  const { cols, rows } = sheet;
  const col = index % cols;
  const row = Math.floor(index / cols);

  const frame = baseTex.clone();
  frame.repeat.set(1 / cols, 1 / rows);
  frame.offset.set(col / cols, 1 - (row + 1) / rows);
  frame.needsUpdate = true;

  frameCache.set(cacheKey, frame);
  return frame;
}

/**
 * Convenience: get the crop icon texture for a crop ID.
 * Tries the individual PNG first, falls back to the sprite sheet.
 *
 * @param {string} cropId  e.g. 'lettuce', 'basil'
 * @returns {THREE.Texture|null}
 */
export function getCropIcon(cropId) {
  const key = `crop-${cropId}`;
  const single = getTexture(key);
  if (!single) requestTexture(key);
  return single ?? null;
}

/**
 * Get a growth-stage texture for a crop at a given stage.
 *
 * @param {string} cropId  e.g. 'lettuce'
 * @param {number} stage   GROWTH_STAGE.SEED through GROWTH_STAGE.HARVEST
 * @returns {THREE.Texture|null}
 */
export function getGrowthTexture(cropId, stage) {
  const sheetKey = `grow-${cropId}`;
  if (SHEET_ASSETS[sheetKey] && !failedKeys.has(sheetKey)) {
    // Hand-drawn sheet wins; fetch only it (not the icon) and show the
    // procedural placeholder until it lands.
    const frame = getFrame(sheetKey, stage);
    if (frame) return frame;
    requestTexture(sheetKey);
    return getProceduralGrowthTexture(cropId, stage);
  }
  return getCropIcon(cropId) ?? getProceduralGrowthTexture(cropId, stage);
}

/* ── Procedural crop sprites ─────────────────────────────────────────
 * 43 of 50 crops have no hand-drawn sheets. Rather than rendering blobs,
 * synthesize a stylized billboard per crop: faction-tinted foliage plus the
 * crop's emoji glyph, staged by growth. Deterministic (seeded by crop id),
 * cached, zero binary assets. Hand-drawn sheets still win when present. */

const FACTION_STYLE = {
  greens:      { leaf: '#5d9c4a', deep: '#40763a', shape: 'rosette' },
  brassicas:   { leaf: '#4f8f5a', deep: '#35673f', shape: 'rosette' },
  roots:       { leaf: '#5b8f46', deep: '#3d6a32', shape: 'tuft' },
  herbs:       { leaf: '#6aa457', deep: '#4a7a3e', shape: 'sprigs' },
  fruiting:    { leaf: '#4f7f42', deep: '#365e2f', shape: 'bush' },
  climbers:    { leaf: '#55904c', deep: '#3a6a36', shape: 'vine' },
  fast_cycles: { leaf: '#66a355', deep: '#47793c', shape: 'tuft' },
  companions:  { leaf: '#5d9c4a', deep: '#40763a', shape: 'sprigs' },
};

function cropSeed(id) {
  let h = 2166136261;
  const s = String(id);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h >>> 0);
}

function drawLeaf(ctx, x, y, len, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, -len / 2, len / 4.2, len / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const proceduralCache = new Map();

export function getProceduralGrowthTexture(cropId, stage) {
  const key = `${cropId}:${stage}`;
  if (proceduralCache.has(key)) return proceduralCache.get(key);
  const crop = getCropById(cropId);
  if (!crop || typeof document === 'undefined') return null;

  const style = FACTION_STYLE[crop.faction] ?? FACTION_STYLE.greens;
  const seed = cropSeed(cropId);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const cx = size / 2;
  const groundY = size * 0.86;

  // Soft contact shadow
  ctx.fillStyle = 'rgba(30, 22, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY, size * (0.14 + stage * 0.05), size * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();

  if (stage === 0) {
    // Seed mound + fleck
    ctx.fillStyle = '#6b4e33';
    ctx.beginPath();
    ctx.ellipse(cx, groundY - 4, 26, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.ellipse(cx, groundY - 10, 5, 7, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Foliage: leaf fan scaled by stage, layout varied per crop + faction shape
    const growth = stage / 3;
    const leafCount = style.shape === 'sprigs' ? 5 + (seed % 3) : 6 + (seed % 4);
    const spread = style.shape === 'vine' ? 1.35 : style.shape === 'rosette' ? 1.0 : 0.8;
    const maxLen = size * (0.16 + growth * (style.shape === 'bush' ? 0.30 : 0.36));
    for (let i = 0; i < leafCount; i++) {
      const t = leafCount === 1 ? 0.5 : i / (leafCount - 1);
      const angle = (t - 0.5) * Math.PI * spread + ((seed >> (i % 8)) % 7 - 3) * 0.03;
      const len = maxLen * (0.7 + (((seed >> i) % 5) / 5) * 0.45);
      drawLeaf(ctx, cx, groundY - 2, len, angle, i % 2 ? style.leaf : style.deep);
    }
    // Emoji glyph — the recognizable identity, appears as the plant matures
    if (crop.emoji && stage >= 2) {
      const em = size * (0.22 + growth * 0.16);
      ctx.font = `${em}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(25, 18, 10, 0.35)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      ctx.fillText(crop.emoji, cx, groundY - maxLen * 0.72);
      ctx.shadowColor = 'transparent';
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  proceduralCache.set(key, texture);
  return texture;
}

/**
 * Returns a flat map of all loaded texture keys and their status.
 * Useful for debugging which assets are present.
 */
export function getSpriteMap() {
  const map = {};
  for (const key of Object.keys(SINGLE_ASSETS)) {
    map[key] = textureCache.has(key) && textureCache.get(key) !== null;
  }
  for (const key of Object.keys(SHEET_ASSETS)) {
    map[key] = textureCache.has(key) && textureCache.get(key) !== null;
  }
  return map;
}

/**
 * Returns the list of asset keys that failed to load.
 * Useful for showing user-facing feedback after loadSprites() resolves.
 */
export function getMissingAssets() {
  return [...missingAssets];
}

/**
 * Dispose every texture the loader created (PNG, sheet frames, procedural
 * placeholders) and drop queued fetches. Call on scene teardown; in-flight
 * fetches that land afterwards are disposed instead of cached.
 */
export function disposeSprites() {
  for (const tex of textureCache.values()) {
    if (tex) tex.dispose();
  }
  for (const tex of frameCache.values()) {
    if (tex) tex.dispose();
  }
  for (const tex of proceduralCache.values()) {
    if (tex) tex.dispose();
  }
  textureCache.clear();
  frameCache.clear();
  proceduralCache.clear();
  loaderGeneration += 1;
  for (const { resolve } of loadQueue.splice(0)) resolve(null);
  pendingLoads.clear();
  failedKeys.clear();
  loadPromise = null;
}
