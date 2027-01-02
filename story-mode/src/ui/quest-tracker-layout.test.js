// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { showEventCard } from './event-card.js';

// jsdom swaps in its own URL class, so resolve the stylesheet by path.
const questCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../assets/css/hud-quests.css'), 'utf8');
const STEP_ASIDE = 'body:has(#panel-container .panel-sheet) .quest-tracker';

function mountPlayScreen() {
  document.body.dataset.storyScreen = 'play';
  document.body.innerHTML = '<div id="panel-container"></div><aside class="quest-tracker"></aside>';
  return document.getElementById('panel-container');
}

describe('quest tracker layout', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete document.body.dataset.storyScreen;
  });

  it('hides the tracker while a panel sheet is open', () => {
    const rule = questCss.match(/body:has\(#panel-container \.panel-sheet\) \.quest-tracker,[^{]*\{([^}]*)\}/);
    expect(rule, 'step-aside rule missing from hud-quests.css').not.toBeNull();
    expect(rule[1]).toMatch(/display:\s*none/);
  });

  it('matches the step-aside rule for the season event card (Late Frost, Windy Week, Spring Rain)', () => {
    const container = mountPlayScreen();
    expect(document.querySelector(STEP_ASIDE)).toBeNull();
    showEventCard(container, {
      id: 'late_frost',
      title: 'Late Frost Advisory',
      category: 'weather',
      valence: 'negative',
      description: 'Frost-sensitive crops take the hit.',
      interventionOptions: [],
    }, 3, () => {});
    expect(document.querySelector('#event-card-panel.panel-sheet')).not.toBeNull();
    expect(document.querySelector(STEP_ASIDE)).not.toBeNull();
  });

  it('matches the step-aside rule for the Select Crop palette sheet', () => {
    const container = mountPlayScreen();
    const sheet = document.createElement('div');
    // Same markup contract as showCropPalette() in ui-binder.js.
    sheet.className = 'panel-sheet is-open';
    sheet.id = 'crop-palette-panel';
    container.appendChild(sheet);
    expect(document.querySelector(STEP_ASIDE)).not.toBeNull();
  });

  it('keeps the objective banner out of the tracker column on laptop widths', () => {
    expect(questCss).toMatch(/@media \(min-width: 901px\)\s*\{\s*body\[data-design-language="field-kit"\]\[data-story-screen="play"\]:has\(\.quest-tracker\) #phase-helper\s*\{\s*max-width: min\(690px, calc\(100vw - 2 \* \(270px \+ var\(--hud-safe-inline, 12px\) \+ 16px\)\)\);/);
  });
});

describe('quest tracker header vs Goals chip', () => {
  it('keeps the tracker at full width at 900px and below so the count and Q key do not spill over Goals', () => {
    const rule = questCss.match(/@media \(max-width: 900px\) \{\s*\.quest-tracker:not\(\.is-collapsed\) \{\s*width:\s*min\(270px, calc\(100vw - 24px\)\);/);
    expect(rule, 'full-width tracker rule for <=900px missing').not.toBeNull();
    // It must come after the 220px rule so it wins the cascade.
    const narrow = questCss.search(/width: min\(220px, calc\(100vw - 24px\)\)/);
    expect(narrow).toBeGreaterThan(-1);
    expect(questCss.indexOf(rule[0])).toBeGreaterThan(narrow);
  });
});

describe('objective banner vs a docked sheet', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../assets/css/hud-declutter.css'), 'utf8');
  const layout = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../assets/css/layout.css'), 'utf8');
  const DOCKED = 'body[data-design-language="field-kit"][data-story-screen="play"]:has(#panel-container .panel-sheet.is-open:not(.quest-log, .trade-panel)) #phase-helper';
  const ruleFor = (media) => {
    const from = css.indexOf(`@media ${media} {`);
    expect(from, `docked-sheet block missing for ${media}`).toBeGreaterThan(-1);
    const at = css.indexOf(`${DOCKED} {`, from);
    expect(at).toBeGreaterThan(from);
    return css.slice(at, css.indexOf('}', at));
  };

  it('docks sheets in a 340px right column from 768px, the width the banner rules subtract', () => {
    expect(layout).toMatch(/@media \(min-width: 768px\) \{\s*#panel-container \{[^}]*right: 0;\s*width: 340px;/);
  });

  it('keeps the banner between the season card and the sheet from 1024px to 1399px', () => {
    const shift = Number(ruleFor('(min-width: 1024px) and (max-width: 1399px) and (min-height: 501px)').match(/left: calc\(50vw - (\d+)px\)/)?.[1]);
    for (let vw = 1024; vw <= 1399; vw += 1) {
      const width = Math.min(690, vw - 2 * (270 + 12 + 16)); // hud-quests.css cap while the tracker is mounted
      const centre = vw / 2 - shift;
      expect(centre + width / 2, `right end at ${vw}px`).toBeLessThanOrEqual(vw - 340);
      expect(centre - width / 2, `left end at ${vw}px`).toBeGreaterThanOrEqual(200);
    }
  });

  it('runs the banner from the left edge to the sheet from 768px to 1023px', () => {
    const rule = ruleFor('(min-width: 768px) and (max-width: 1023px) and (min-height: 501px)');
    expect(rule).toMatch(/top: var\(--hud-objective-bottom/);
    expect(rule).toMatch(/left: 10px;/);
    expect(rule).toMatch(/width: calc\(100vw - 340px - 20px\);/);
    expect(rule).toMatch(/transform: none;/);
  });
});
