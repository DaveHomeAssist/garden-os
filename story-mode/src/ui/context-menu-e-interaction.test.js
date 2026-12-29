// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createWorldContextMenu } from './context-menu.js';
import {
  addEInteractionRow,
  installContextMenuEInteraction,
  readEPromptLabel,
  E_ROW_ATTR,
} from './context-menu-e-interaction.js';
import { KEYBINDINGS_STORAGE_KEY } from '../input/keybindings.js';

function makePrompt({ label = 'Talk to Calvin', visible = true } = {}) {
  const prompt = document.createElement('button');
  prompt.className = 'interaction-prompt';
  const hint = document.createElement('span');
  hint.className = 'interaction-prompt__hint';
  const text = document.createElement('span');
  text.className = 'interaction-prompt__label';
  text.textContent = label;
  prompt.append(hint, text);
  prompt.hidden = !visible;
  prompt.classList.toggle('is-visible', visible);
  prompt.setAttribute('aria-hidden', visible ? 'false' : 'true');
  document.body.append(prompt);
  return prompt;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const rows = (menu) => [...menu.element.querySelectorAll('[role="menuitem"]')];
const rowText = (menu) => rows(menu).map((b) => b.querySelector('.world-context-menu__verb').textContent);

describe('right-click menu E interaction', () => {
  let menu = null;
  let uninstall = null;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    uninstall?.();
    uninstall = null;
    menu?.dispose();
    menu = null;
    document.body.replaceChildren();
  });

  it('reads the E prompt label only while the prompt is showing', () => {
    const prompt = makePrompt({ visible: false });
    expect(readEPromptLabel()).toBeNull();
    prompt.hidden = false;
    prompt.classList.add('is-visible');
    prompt.setAttribute('aria-hidden', 'false');
    expect(readEPromptLabel()).toBe('Talk to Calvin');
  });

  it('adds the E action first, with the prompt label, and keeps every existing row', async () => {
    uninstall = installContextMenuEInteraction();
    makePrompt({ label: 'Talk to Calvin' });
    menu = createWorldContextMenu();
    const walk = vi.fn();
    menu.open({
      x: 50,
      y: 50,
      options: [
        { verb: 'Talk to Calvin', onSelect: walk },
        { verb: 'Walk here', onSelect: vi.fn() },
        { verb: 'Cancel', onSelect: vi.fn() },
      ],
    });
    await tick();

    expect(rowText(menu)).toEqual(['Talk to Calvin', 'Talk to Calvin', 'Walk here', 'Cancel']);
    const eRow = rows(menu)[0];
    expect(eRow.hasAttribute(E_ROW_ATTR)).toBe(true);
    expect(eRow.querySelector('.world-context-menu__hint')?.textContent).toBe('E');
    expect(document.activeElement).toBe(eRow);
  });

  it('choosing the E row closes the menu and presses the interact key (same path as E)', async () => {
    uninstall = installContextMenuEInteraction();
    makePrompt({ label: 'Pick up Acorn' });
    menu = createWorldContextMenu();
    menu.open({ x: 50, y: 50, options: [{ verb: 'Walk here', onSelect: vi.fn() }, { verb: 'Cancel' }] });
    await tick();

    const keys = [];
    const listener = (event) => keys.push([event.type, event.key]);
    window.addEventListener('keydown', listener);
    window.addEventListener('keyup', listener);
    rows(menu)[0].click();
    window.removeEventListener('keydown', listener);
    window.removeEventListener('keyup', listener);

    expect(menu.isOpen()).toBe(false);
    expect(keys).toContainEqual(['keydown', 'e']);
    expect(keys).toContainEqual(['keyup', 'e']);
  });

  it('presses the remapped interact key', async () => {
    localStorage.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify({ interact: 'f' }));
    uninstall = installContextMenuEInteraction();
    makePrompt();
    menu = createWorldContextMenu();
    menu.open({ x: 50, y: 50, options: [{ verb: 'Cancel' }] });
    await tick();
    const down = [];
    const listener = (event) => down.push(event.key);
    window.addEventListener('keydown', listener);
    rows(menu)[0].click();
    window.removeEventListener('keydown', listener);
    expect(down).toContain('f');
    expect(down).not.toContain('e');
  });

  it('adds no row when nothing is interactable (no E prompt)', async () => {
    uninstall = installContextMenuEInteraction();
    makePrompt({ visible: false });
    menu = createWorldContextMenu();
    menu.open({ x: 50, y: 50, options: [{ verb: 'Walk here' }, { verb: 'Cancel' }] });
    await tick();
    expect(rowText(menu)).toEqual(['Walk here', 'Cancel']);
    expect(menu.element.querySelector(`[${E_ROW_ATTR}]`)).toBeNull();
  });

  it('does not add the row twice to the same open menu', async () => {
    menu = createWorldContextMenu();
    makePrompt();
    menu.open({ x: 50, y: 50, options: [{ verb: 'Cancel' }] });
    expect(addEInteractionRow(menu.element)).not.toBeNull();
    expect(addEInteractionRow(menu.element)).toBeNull();
    expect(menu.element.querySelectorAll(`[${E_ROW_ATTR}]`)).toHaveLength(1);
  });

  it('adds the row again each time the menu reopens', async () => {
    uninstall = installContextMenuEInteraction();
    makePrompt({ label: 'Open Chest' });
    menu = createWorldContextMenu();
    menu.open({ x: 50, y: 50, options: [{ verb: 'Cancel' }] });
    await tick();
    menu.close();
    await tick();
    menu.open({ x: 60, y: 60, options: [{ verb: 'Walk here' }, { verb: 'Cancel' }] });
    await tick();
    expect(rowText(menu)).toEqual(['Open Chest', 'Walk here', 'Cancel']);
  });
});
