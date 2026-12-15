// @vitest-environment jsdom
// HUD declutter (Dec 2026): objective line, one-time hints, minimap default,
// map credit, name-tag dodge and the layout audit.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { buildObjectiveLine, createWayfindingChip, formatObjectiveDistance } from './wayfinding-hud.js';
import { buildShortGoalText } from './plain-text.js';
import { initialMinimapCollapsed, MINIMAP_COLLAPSED_KEY, MINIMAP_PHONE_QUERY } from './minimap.js';
import { planTagDodges, rectsOverlap, spriteScreenRect } from './hud-label-dodge.js';
import { auditHudLayout, HUD_ITEMS, overlapArea, PHONE_PERSISTENT_LIMIT } from './hud-layout-audit.js';
import { PHONE_HUD_QUERY } from './phone-hud.js';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, '../../assets/css/hud-declutter.css'), 'utf8');
const binder = readFileSync(join(here, 'ui-binder.js'), 'utf8');
const main = readFileSync(join(here, '../main.js'), 'utf8');
const indexHtml = readFileSync(join(here, '../../index.html'), 'utf8');
const villageScene = readFileSync(join(here, '../scene/village/village-scene.js'), 'utf8');
const e2eCi = readFileSync(join(here, '../../scripts/village-e2e-ci.sh'), 'utf8');

afterEach(() => { document.body.innerHTML = ''; });

describe('objective line', () => {
  it('keeps the quest name and puts the distance last', () => {
    const line = buildObjectiveLine({
      objectiveText: 'Pat has a request: “Starter Rows”',
      fallbackText: 'Spring: plant 8 crops (0/8)',
      pointer: { distance: 17.2, via: 'here', destination: 'village' },
      destinationName: 'The Village',
    });
    expect(line).toEqual({ text: 'Pat has a request: “Starter Rows”', distance: '17 m', fromQuest: true });
  });

  it('falls back to the season goal, never empty', () => {
    expect(buildObjectiveLine({ objectiveText: '', fallbackText: 'Spring: tend the bed' }).text).toBe('Spring: tend the bed');
    for (const phase of ['PLANNING', 'EARLY_SEASON', 'MID_SEASON', 'LATE_SEASON', 'HARVEST', 'TRANSITION', undefined]) {
      for (const season of ['spring', 'summer', 'fall', 'winter']) {
        expect(buildShortGoalText({ phase, season }).length).toBeGreaterThan(5);
      }
    }
    expect(buildShortGoalText({ phase: 'PLANNING', season: 'spring', planted: 3 })).toBe('Spring: plant 8 crops (3/8)');
  });

  it('names the destination for a gate on the way', () => {
    expect(formatObjectiveDistance({ distance: 40, viaZone: 'meadow', destination: 'riverside' }, 'Riverside')).toBe('40 m to Riverside');
    expect(formatObjectiveDistance(null)).toBe('');
  });

  it('renders one button: arrow, text, distance; tap walks only with a pointer', () => {
    let walks = 0;
    const chip = createWayfindingChip({ onActivate: () => { walks += 1; } });
    document.body.appendChild(chip.element);
    chip.update({ visible: true, objectiveText: '', fallbackText: 'Spring: tend the bed' });
    expect(chip.element.id).toBe('hud-objective');
    expect(chip.element.hidden).toBe(false);
    expect(chip.element.dataset.source).toBe('fallback');
    chip.element.click();
    expect(walks).toBe(0);
    chip.update({ visible: true, objectiveText: 'Talk to Maya', pointer: { x: 1, z: 2, distance: 5 }, destinationName: 'The Village' });
    expect(chip.element.querySelector('.hud-objective__text').textContent).toBe('Talk to Maya');
    expect(chip.element.querySelector('.hud-objective__distance').textContent).toBe('· 5 m');
    expect(chip.element.getAttribute('aria-label').startsWith('Talk to Maya · 5 m')).toBe(true);
    chip.element.click();
    expect(walks).toBe(1);
    chip.update({ visible: false, objectiveText: 'Talk to Maya' });
    expect(chip.element.hidden).toBe(true);
  });

  it('sits under the season calendar and hides the tracker Next line', () => {
    expect(css).toMatch(/#hud-objective\.wayfinding-chip \{\s*top: var\(--hud-objective-top/);
    expect(css).toMatch(/body:has\(#hud-objective:not\(\[hidden\]\)\) \.quest-tracker__next \{\s*display: none !important;/);
    expect(binder).toMatch(/setRootPx\('--hud-objective-top', calendarBottom\)/);
    expect(binder).toMatch(/objectiveText: cachedObjective\?\.text \?\? ''/);
    expect(main.indexOf("hud-declutter.css")).toBeGreaterThan(main.indexOf("phone-hud.css"));
  });
});

describe('one-time zone hints', () => {
  it('zone guides are dismissed once read; home step hints are not', () => {
    expect(binder).toMatch(/markObjectiveFresh\(helperText, \{ guide: Boolean\(helperZoneId\) && helperZoneId !== 'player_plot' \}\)/);
    expect(binder).toMatch(/if \(objectiveIsGuide\) phaseHelper\.classList\.add\('is-dismissed'\);/);
    expect(binder).toMatch(/const HINTS_SEEN_KEY = 'gos-hud-hints-seen';/);
    expect(css).toMatch(/#phase-helper\.is-dismissed \{\s*display: none !important;/);
  });

  it('first input puts a guide away, and the pause menu brings it back', () => {
    expect(binder).toMatch(/document\.addEventListener\('pointerdown', onObjectiveFirstInput/);
    expect(binder).toMatch(/getElementById\('pause-hint'\)\?\.addEventListener\('click'/);
    expect(indexHtml).toMatch(/id="pause-hint"/);
  });
});

describe('minimap default', () => {
  const store = (value) => ({ getItem: () => value });
  const media = (matches) => () => ({ matches });
  it('starts collapsed on phones, open elsewhere, and a saved choice wins', () => {
    expect(MINIMAP_PHONE_QUERY).toBe(PHONE_HUD_QUERY);
    expect(MINIMAP_COLLAPSED_KEY).toBe('gos-minimap-collapsed');
    expect(initialMinimapCollapsed({ storage: store(null), matchMedia: media(true) })).toBe(true);
    expect(initialMinimapCollapsed({ storage: store(null), matchMedia: media(false) })).toBe(false);
    expect(initialMinimapCollapsed({ storage: store('0'), matchMedia: media(true) })).toBe(false);
    expect(initialMinimapCollapsed({ storage: store('1'), matchMedia: media(false) })).toBe(true);
  });
});

describe('map credit', () => {
  it('is a short visible "© OpenStreetMap" link to the licence page', () => {
    expect(villageScene).toMatch(/link\.href = 'https:\/\/www\.openstreetmap\.org\/copyright';/);
    expect(villageScene).toMatch(/link\.textContent = '© OpenStreetMap';/);
    expect(css).toMatch(/\.village-credits \{[^}]*position: fixed;[^}]*pointer-events: auto;/);
    expect(css).not.toMatch(/\.village-credits[^{]*\{[^}]*display: none/);
  });
});

describe('name tags dodge the HUD', () => {
  it('measures a fixed-size sprite and fades only the tags under a HUD box', () => {
    const rect = spriteScreenRect({ x: 200, y: 100 }, { scaleX: 0.111, scaleY: 0.031, projY: 2.414, viewportHeight: 844 });
    expect(Math.round(rect.bottom)).toBe(100);
    expect(Math.round(rect.bottom - rect.top)).toBe(32);
    expect(Math.round(rect.right - rect.left)).toBe(113);
    const hud = [{ left: 250, top: 10, right: 380, bottom: 54 }];
    const plan = planTagDodges([
      { id: 'pat', rect: { left: 280, top: 30, right: 390, bottom: 60 } },
      { id: 'maya', rect: { left: 140, top: 140, right: 250, bottom: 170 } },
      { id: 'off', rect: null },
    ], hud);
    expect(plan.map((p) => p.dodged)).toEqual([true, false, false]);
    expect(rectsOverlap({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 10, top: 0, right: 20, bottom: 10 })).toBe(false);
  });
});

describe('HUD layout audit', () => {
  function place(id, rect, extra = '') {
    const el = document.createElement('div');
    el.id = id;
    el.setAttribute('style', `position:fixed;left:${rect[0]}px;top:${rect[1]}px;width:${rect[2]}px;height:${rect[3]}px;${extra}`);
    document.body.appendChild(el);
    // jsdom has no layout: stub the box.
    el.getBoundingClientRect = () => ({ left: rect[0], top: rect[1], right: rect[0] + rect[2], bottom: rect[1] + rect[3], width: rect[2], height: rect[3] });
    return el;
  }

  it('counts persistent items and flags overlapping boxes', () => {
    place('season-calendar', [10, 76, 150, 60]);
    place('hud-objective', [10, 142, 300, 44]);
    place('hud-pause', [10, 10, 44, 44]);
    place('village-back', [250, 88, 130, 44]);
    const clean = auditHudLayout();
    expect(clean.persistent).toEqual(['season', 'objective']);
    expect(clean.contextual).toEqual(['back']);
    expect(clean.excluded).toEqual(['menu']);
    expect(clean.overlaps).toEqual([]);
    place('phase-dots', [60, 70, 120, 12]);
    const dirty = auditHudLayout();
    expect(dirty.overlaps.map((o) => `${o.a}/${o.b}`)).toContain('season/phase-dots');
  });

  it('ignores hidden items and reports name tags left under the HUD', () => {
    place('hud-minimap', [260, 400, 120, 40], 'display:none');
    place('hud-status-chip', [290, 14, 90, 44]);
    const audit = auditHudLayout({ labels: [{ id: 'pat', rect: { left: 300, top: 20, right: 400, bottom: 50 }, dodged: false }] });
    expect(audit.persistent).toEqual(['status']);
    expect(audit.labelOverlaps).toEqual([{ label: 'pat', hud: 'status' }]);
    expect(overlapArea({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 5, top: 5, right: 20, bottom: 20 })).toBe(25);
  });

  it('keeps the phone limit at five and the menu, backpack and tool bar out of the count', () => {
    expect(PHONE_PERSISTENT_LIMIT).toBe(5);
    const excluded = HUD_ITEMS.filter(([, , kind]) => kind === 'excluded').map(([name]) => name);
    expect(excluded).toEqual(['menu', 'backpack', 'toolbar']);
  });

  it('runs in the self-hosted Village e2e step', () => {
    expect(e2eCi).toMatch(/node tests\/hud-layout-check\.mjs/);
  });
});


describe('desktop overlap fixes', () => {
  it('moves the bug button below the score only on desktop screens', () => {
    expect(css).toMatch(/@media \(min-width: 431px\) and \(min-height: 501px\) \{[\s\S]*#fab-bug \{\s*top: calc\(72px/);
    expect(css).toMatch(/@media \(min-width: 431px\) and \(min-height: 501px\) \{[\s\S]*\.bug-report-panel \{\s*top: calc\(128px/);
  });

  it('pins Back to village under the quest tracker on desktop via --hud-back-top', () => {
    const hooks = readFileSync(join(here, 'village-hooks.js'), 'utf8');
    expect(hooks).toMatch(/top:var\(--hud-back-top, calc\(88px \+ env\(safe-area-inset-top, 0px\)\)\)/);
    expect(binder).toMatch(/setRootPx\('--hud-back-top', backTop\)/);
    expect(binder).toMatch(/backTop = tr\.bottom \+ 8/);
    expect(binder).toMatch(/const desktop = \(window\.innerWidth \?\? 0\) >= 431 && \(window\.innerHeight \?\? 0\) >= 501/);
  });
});

describe('playtest follow-ups (toast, minimap title, yard return)', () => {
  it('flags a visible toast that covers a tappable control', () => {
    const place = (id, rect, style = '') => {
      const el = document.createElement(id === 'toast' ? 'div' : 'div');
      if (id === 'toast') {
        el.className = 'toast-notification is-visible';
        el.getBoundingClientRect = () => ({ left: rect[0], top: rect[1], right: rect[0] + rect[2], bottom: rect[1] + rect[3], width: rect[2], height: rect[3] });
        document.body.appendChild(el);
        return el;
      }
      el.id = id;
      el.setAttribute('style', style);
      el.getBoundingClientRect = () => ({ left: rect[0], top: rect[1], right: rect[0] + rect[2], bottom: rect[1] + rect[3], width: rect[2], height: rect[3] });
      document.body.appendChild(el);
      return el;
    };
    place('hud-minimap', [260, 520, 140, 40]);
    place('season-calendar', [10, 76, 150, 60]);
    const cleanToast = document.createElement('div');
    cleanToast.className = 'toast-notification is-visible';
    cleanToast.getBoundingClientRect = () => ({ left: 20, top: 300, right: 200, bottom: 360, width: 180, height: 60 });
    document.body.appendChild(cleanToast);
    const clean = auditHudLayout();
    expect(clean.toastOverlaps).toEqual([]);
    cleanToast.remove();
    const dirtyToast = document.createElement('div');
    dirtyToast.className = 'toast-notification is-visible';
    dirtyToast.getBoundingClientRect = () => ({ left: 240, top: 510, right: 380, bottom: 600, width: 140, height: 90 });
    document.body.appendChild(dirtyToast);
    const dirty = auditHudLayout();
    expect(dirty.toastOverlaps.map((o) => o.control)).toContain('minimap');
  });

  it('lifts phone-portrait toasts above the minimap and lets the collapsed title fit', () => {
    expect(css).toMatch(/\.hud-minimap\.is-collapsed \{[^}]*width: auto;/s);
    expect(css).toMatch(/\.hud-minimap\.is-collapsed \.hud-minimap__title \{[^}]*flex: 0 0 auto;/s);
    expect(css).toMatch(/#toast-container,[\s\S]*bottom: calc\(222px \+ 48px \+ 12px/);
  });

  it('recomputes Back to village from the zone just entered', () => {
    const session = readFileSync(join(here, 'village-session.js'), 'utf8');
    expect(session).toMatch(/if \(zone === GARDEN_ZONE_ID\) router\.enteredYard\(\)/);
    expect(session).toMatch(/else if \(!travelling && router\.isInsidePlot\(\)\) router\.leftPlot\(\)/);
    const check = readFileSync(join(here, '../../tests/hud-layout-check.mjs'), 'utf8');
    expect(check).toMatch(/yard-return/);
    expect(check).toMatch(/cottage_interior/);
    expect(check).toMatch(/toastOverlaps/);
  });
});
