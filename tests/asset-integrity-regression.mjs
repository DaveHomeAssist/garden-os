#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

function pngDimensions(buffer, name) {
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${name} must be a PNG`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// Story Mode crop sprites ship as WebP (masters stay as PNG in
// story-mode/art-src/sprites/, exported by export_sprites.py). Lossy colour
// with an alpha channel is written as an extended (VP8X) WebP.
function webpInfo(buffer, name) {
  assert.equal(buffer.subarray(0, 4).toString('latin1'), 'RIFF', `${name} must be a RIFF file`);
  assert.equal(buffer.subarray(8, 12).toString('latin1'), 'WEBP', `${name} must be a WebP`);
  assert.equal(buffer.subarray(12, 16).toString('latin1'), 'VP8X', `${name} must be an extended WebP (lossy colour plus alpha)`);
  return {
    width: 1 + buffer.readUIntLE(24, 3),
    height: 1 + buffer.readUIntLE(27, 3),
    hasAlpha: Boolean(buffer[20] & 0x10),
  };
}

function assertAlphaWebp(info, name) {
  assert.ok(info.hasAlpha, `${name} must keep its alpha channel so crop billboards stay transparent`);
}

const guide = await readFile(resolve(repoRoot, 'garden-cage-build-guide.html'), 'utf8');
assert.match(guide, /images\/sheet1-cover\.png/, 'Build guide must reference its cover asset');

const coverPath = resolve(repoRoot, 'images/sheet1-cover.png');
const cover = await readFile(coverPath);
const coverSize = pngDimensions(cover, 'sheet1-cover.png');
assert.ok(coverSize.width >= 800 && coverSize.height >= 800, 'Build guide cover must be at least 800 by 800');
assert.ok((await stat(coverPath)).size <= 2500000, 'Build guide cover must stay under 2.5 MB');

// Unused PNGs were removed from the Story Mode bundle (sprint item 4). Keep
// them out: the loader's dynamic `new URL(...)` path makes Vite ship every
// file in assets/textures/, used or not.
const removedTextures = [
  'bed-cell.png', 'bed-empty.png', 'bed-grid.png', 'crop-sheet.png', 'env-grass.png', 'env-path.png',
  'env-spigot.png', 'grow-master.png', 'ui-badges.png', 'ui-month-card.png', 'ui-nav-pills.png',
];
for (const name of removedTextures) {
  await assert.rejects(stat(resolve(repoRoot, 'story-mode/assets/textures', name)), `${name} was trimmed as unused; do not re-add it without a runtime consumer`);
}

const texturesDir = resolve(repoRoot, 'story-mode/assets/textures');

// Budgets were cut when the sprites moved from PNG (4.18 MB) to WebP
// (1.27 MB); they hold that saving with some headroom.
const textureBudgets = Object.fromEntries(
  ['lettuce', 'spinach', 'arugula', 'radish', 'basil', 'marigold'].map((id) => [`grow-${id}.webp`, { maxBytes: 80000, maxDimension: 1024 }]),
);

let textureTotal = 0;
for (const [name, budget] of Object.entries(textureBudgets)) {
  const texturePath = resolve(texturesDir, name);
  const info = webpInfo(await readFile(texturePath), name);
  const bytes = (await stat(texturePath)).size;
  textureTotal += bytes;
  assertAlphaWebp(info, name);
  assert.ok(bytes <= budget.maxBytes, `${name} exceeds ${budget.maxBytes} bytes`);
  assert.ok(Math.max(info.width, info.height) <= budget.maxDimension, `${name} exceeds ${budget.maxDimension}px`);
}
assert.ok(textureTotal <= 400000, `Growth sheets exceed 400 KB total (${textureTotal})`);

const priorityCropTextures = [
  'crop-cherry_tom.webp',
  'crop-carrot.webp',
  'crop-onion.webp',
  'crop-bush_beans.webp',
  'crop-peas.webp',
];
let priorityCropTextureBytes = 0;
for (const name of priorityCropTextures) {
  const texturePath = resolve(texturesDir, name);
  const info = webpInfo(await readFile(texturePath), name);
  assert.deepEqual({ width: info.width, height: info.height }, { width: 256, height: 256 }, `${name} must be 256 by 256`);
  assertAlphaWebp(info, name);
  priorityCropTextureBytes += (await stat(texturePath)).size;
}
assert.ok(priorityCropTextureBytes <= 200000, `Priority crop textures exceed 200 KB total (${priorityCropTextureBytes})`);

// Every shipped crop sprite is an alpha WebP; PNG masters live in art-src.
const shippedSprites = (await readdir(texturesDir)).filter((name) => /^(crop|grow)-/.test(name));
const strayPngs = shippedSprites.filter((name) => name.endsWith('.png'));
assert.deepEqual(strayPngs, [], 'Crop sprites ship as WebP; keep PNG masters in story-mode/art-src/sprites/');
let spriteBytes = 0;
for (const name of shippedSprites) {
  const texturePath = resolve(texturesDir, name);
  assertAlphaWebp(webpInfo(await readFile(texturePath), name), name);
  spriteBytes += (await stat(texturePath)).size;
}
assert.ok(spriteBytes <= 1600000, `Shipped crop sprites exceed 1.6 MB total (${spriteBytes})`);

console.log(JSON.stringify({
  ok: true,
  cover: coverSize,
  optimizedTextureBytes: textureTotal,
  optimizedTextureCount: Object.keys(textureBudgets).length,
  priorityCropTextureBytes,
  priorityCropTextureCount: priorityCropTextures.length,
  spriteBytes,
  spriteCount: shippedSprites.length,
}, null, 2));
