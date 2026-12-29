// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phone Village sheets (seed box, seed stand, compost bin) are tall and centred,
// so their x sits under the body-level objective line, which paints above the
// isolated #app. The objective must step aside while a Village sheet is open.
const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, '../../assets/css/village-overlays.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function ruleFor(sheetSelector) {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  return rules.find(([, sel]) => sel.split(',').map((s) => s.trim()).includes('body:has(' + sheetSelector + ') #hud-objective'));
}

describe('Village sheets and the objective line', () => {
  for (const sheet of ['#shop-panel', '#compost-panel', '#neighbour-plot-sheet']) {
    it('steps #hud-objective aside while ' + sheet + ' is open', () => {
      const rule = ruleFor(sheet);
      expect(rule, 'no rule hides #hud-objective while ' + sheet + ' is open').toBeTruthy();
      expect(rule[2]).toMatch(/visibility:\s*hidden/);
      expect(rule[2]).toMatch(/pointer-events:\s*none/);
    });
  }
});
