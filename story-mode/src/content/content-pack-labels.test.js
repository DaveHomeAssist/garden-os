// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { installPackContent, resetPackContent } from './content-registry.js';
import { isOfficialContent } from './official-content.js';
import { loadContentPacks } from '../game/pack-loader.js';
import { createGameState } from '../game/state.js';

const PACK_DIR = resolve(process.cwd(), '../examples/packs');
const readPack = (name) => JSON.parse(readFileSync(resolve(PACK_DIR, name), 'utf8'));

const MARKUP_NAME = '<b>Bold</b> Mint';
const STYLE_TITLE = '<style>body{background:red}</style>Porch';
const QUOTED_LABEL = 'Ask "Gus" about it';

function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((entry) => collectStrings(entry, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((entry) => collectStrings(entry, out));
  return out;
}

afterEach(() => {
  resetPackContent();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('installed content pack labels', () => {
  it('load as plain text that cannot add markup, attributes, or page styles', () => {
    const herbs = readPack('spring-herbs.json');
    herbs.content.crops[0].name = MARKUP_NAME;
    herbs.title = STYLE_TITLE;
    const porch = readPack('porch-quest.json');
    porch.content.quests[0].title = STYLE_TITLE;
    porch.content.quests[0].description = QUOTED_LABEL;

    const result = loadContentPacks(createGameState(), [herbs, porch], { isOfficial: isOfficialContent });
    expect(result.rejected).toEqual([]);
    installPackContent(result.content, { isOfficial: isOfficialContent, packs: result.loaded });

    const strings = collectStrings([result.content, result.loaded]);
    for (const text of strings) {
      expect(text).not.toMatch(/[<>"']/);
    }

    // Labels still read the same to a player.
    const crop = result.content.crops[0];
    expect(crop.name).toContain('Bold');
    expect(crop.name).toContain('Mint');
    expect(result.content.quests[0].description).toContain('Gus');

    // Rendered the way several panels do (template string into innerHTML),
    // a label stays inside its element and attribute.
    const quest = result.content.quests[0];
    const before = document.styleSheets.length;
    document.body.innerHTML = `<button aria-label="${quest.description}">${crop.name} ${quest.title} ${result.loaded[0].title}</button>`;
    const button = document.body.querySelector('button');
    expect(document.body.children).toHaveLength(1);
    expect(button.children).toHaveLength(0);
    expect(button.getAttributeNames()).toEqual(['aria-label']);
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(document.styleSheets.length).toBe(before);
    expect(button.textContent).toContain('Mint');
  });
});
