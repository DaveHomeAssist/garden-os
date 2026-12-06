// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import skillTree from 'specs/SKILL_TREE.json';
import { showBackpackPanel } from './backpack-panel.js';
import { buildSkillsSummary } from './ui-data-builders.js';
import { SkillSystem } from '../game/skills.js';
import { KEYBINDING_DEFS } from '../input/keybindings.js';

function fakeStore(skills = {}) {
  const state = { campaign: { skills } };
  return { getState: () => state, subscribe: () => () => {}, dispatch() {} };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('Skills side panel', () => {
  it('summarises every skill in SKILL_TREE.json with level, XP and next perk', () => {
    const system = new SkillSystem(fakeStore({ gardening: { xp: 260, level: 3 } }));
    const summary = buildSkillsSummary(system);
    expect(summary.map((s) => s.id)).toEqual(Object.keys(skillTree.skills));
    const gardening = summary.find((s) => s.id === 'gardening');
    expect(gardening.level).toBe(3);
    expect(gardening.unlocked).toContain('+10% Yield');
    expect(gardening.nextUnlock.level).toBeGreaterThan(3);
    expect(gardening.xpSources.length).toBeGreaterThan(0);
    const social = summary.find((s) => s.id === 'social');
    expect(social.level).toBe(1);
    expect(social.unlocked).toEqual([]);
  });

  it('opens straight to the Skills tab and lists each skill', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const system = new SkillSystem(fakeStore({ crafting: { xp: 120, level: 2 } }));
    const handle = showBackpackPanel(container, {
      inventory: { slots: [], capacity: 20 },
      skillList: buildSkillsSummary(system),
      initialTab: 'skills',
    });
    expect(handle.getActiveTab()).toBe('skills');
    const rows = container.querySelectorAll('.backpack-skill');
    expect(rows.length).toBe(Object.keys(skillTree.skills).length);
    expect(container.querySelector('[data-skill-id="crafting"] .backpack-skill__level').textContent).toBe('Lv 2');
    expect(container.querySelector('[role="tab"][aria-selected="true"]').dataset.tab).toBe('skills');
  });

  it('switches tabs through the returned handle (K on another tab)', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const handle = showBackpackPanel(container, { inventory: { slots: [], capacity: 20 }, skillList: [] });
    expect(handle.getActiveTab()).toBe('inventory');
    handle.setActiveTab('skills');
    expect(container.querySelector('#backpack-panel').dataset.activeTab).toBe('skills');
  });

  it('binds K to the Skills panel', () => {
    const def = KEYBINDING_DEFS.find((entry) => entry.id === 'toggle_skills');
    expect(def?.primary).toBe('k');
    const binder = readFileSync(resolve(__dirname, 'ui-binder.js'), 'utf8');
    expect(binder).toMatch(/inputManager\.on\('toggle_skills'/);
  });

  it('docks as the full-height right sidebar from 768px', () => {
    const css = readFileSync(resolve(__dirname, '../../assets/css/hud-controls.css'), 'utf8');
    expect(css).toMatch(/@media \(min-width: 768px\) \{\s*#backpack-panel \{[^}]*height: 100%;/);
  });
});
