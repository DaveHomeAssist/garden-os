import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergePropPlacements, propKitGeometriesFromGltf } from './prop-kit.js';
import { PROP_SET1_PLACEMENTS } from './yard-layout.js';

const propKitUrl = new URL('../../../assets/art/yard/props_set1.glb', import.meta.url);

async function loadProps(bytes) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return propKitGeometriesFromGltf(await loader.parseAsync(buffer, ''));
}

it('merges all four props from the original GLB without errors', async () => {
  const props = await loadProps(readFileSync(propKitUrl));
  const errors = [];
  const merged = mergePropPlacements(props, PROP_SET1_PLACEMENTS, 'yard-art-props-set1', errors);

  expect(Object.keys(props).sort()).toEqual(['birdhouse', 'garden_bench', 'rain_barrel', 'wheelbarrow']);
  expect(errors).toEqual([]);
  const vertexCount = Object.values(props).reduce((count, prop) => count + prop.getAttribute('position').count, 0);
  expect(merged.getAttribute('position').count).toBe(vertexCount);
  expect(merged.getAttribute('uv').count).toBe(vertexCount);
});

it('reports MISSING_PART for a renamed wheelbarrow and still places the other props', async () => {
  const bytes = readFileSync(propKitUrl);
  const original = await loadProps(bytes);
  // Rename the node and mesh in the GLB JSON without changing its chunk length.
  const jsonStart = 20;
  const jsonEnd = jsonStart + bytes.readUInt32LE(12);
  const renamedJson = bytes.toString('utf8', jsonStart, jsonEnd)
    .replaceAll('"wheelbarrow"', '"wheelbarrox"');
  bytes.write(renamedJson, jsonStart, jsonEnd - jsonStart, 'utf8');
  const renamed = await loadProps(bytes);
  const errors = [];
  const merged = mergePropPlacements(renamed, PROP_SET1_PLACEMENTS, 'yard-art-props-set1', errors);
  const remaining = PROP_SET1_PLACEMENTS.filter(({ prop }) => prop !== 'wheelbarrow');
  const expected = mergePropPlacements(original, remaining, 'yard-art-props-set1');

  expect(renamed.wheelbarrox).toBeDefined();
  expect(errors).toEqual(['MISSING_PART: missing prop wheelbarrow']);
  expect(merged.getAttribute('position').array).toEqual(expected.getAttribute('position').array);
  expect(merged.getAttribute('uv').array).toEqual(expected.getAttribute('uv').array);
});
