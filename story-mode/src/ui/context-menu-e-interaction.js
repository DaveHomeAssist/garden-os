/**
 * Right-click / long-press menu: include the E interaction (Dave, Dec 29 2026).
 *
 * The world menu is built inside ui-binder.js. This module watches that menu
 * from the outside and, whenever it opens while the E prompt is showing, adds
 * the prompt's action as the first row, with the prompt's own label. Choosing
 * it closes the menu and presses the interact key, so it runs exactly the
 * path a real E press runs. Every existing row stays.
 */

import { createKeymap } from '../input/keybindings.js';

export const E_ROW_ATTR = 'data-e-interaction';
const MENU_SELECTOR = '.world-context-menu';
const PROMPT_SELECTOR = '.interaction-prompt';

/** The E prompt's label while it is showing, otherwise null. */
export function readEPromptLabel(doc = document) {
  const prompt = doc.querySelector(PROMPT_SELECTOR);
  if (!prompt || prompt.hidden || !prompt.classList.contains('is-visible')) return null;
  if (prompt.getAttribute('aria-hidden') === 'true') return null;
  const label = prompt.querySelector('.interaction-prompt__label')?.textContent?.trim();
  return label || null;
}

/** The key currently bound to interact (default "e"), or null when unbound. */
export function currentInteractKey(keymap = createKeymap()) {
  const key = keymap.getKeys('interact')?.[0];
  return key ? String(key) : null;
}

function keyEventInit(binding) {
  const tokens = String(binding).split('+').map((t) => t.trim()).filter(Boolean);
  const init = { key: '', bubbles: true, cancelable: true, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
  tokens.forEach((token) => {
    const lower = token.toLowerCase();
    if (lower === 'alt') init.altKey = true;
    else if (lower === 'ctrl' || lower === 'control') init.ctrlKey = true;
    else if (lower === 'meta' || lower === 'cmd') init.metaKey = true;
    else if (lower === 'shift') init.shiftKey = true;
    else init.key = token.length === 1 ? token.toLowerCase() : token;
  });
  return init;
}

/**
 * Press and release the interact key on the document.body, so it bubbles to
 * document (where the input manager listens) exactly like a real key press.
 */
export function pressInteractKey(doc = document, binding = currentInteractKey()) {
  if (!binding) return false;
  const init = keyEventInit(binding);
  const target = doc.body ?? doc;
  target.dispatchEvent(new KeyboardEvent('keydown', init));
  target.dispatchEvent(new KeyboardEvent('keyup', init));
  return true;
}

function menuIsOpen(menu) {
  return Boolean(menu) && !menu.hidden && menu.querySelector('.world-context-menu__list');
}

function closeMenuLikeEscape(doc, menu) {
  if (!menuIsOpen(menu)) return;
  // The menu closes itself on Escape (capture listener on window).
  // Dispatched on body so it reaches the menu's window listener like a real key.
  (doc.body ?? doc).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

function buildRow(doc, label, hint) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'world-context-menu__option';
  button.setAttribute('role', 'menuitem');
  button.setAttribute('aria-disabled', 'false');
  button.setAttribute(E_ROW_ATTR, 'true');
  button.tabIndex = 0;

  const verb = doc.createElement('span');
  verb.className = 'world-context-menu__verb';
  verb.textContent = label;
  button.append(verb);

  if (hint) {
    const hintEl = doc.createElement('span');
    hintEl.className = 'world-context-menu__hint';
    hintEl.textContent = hint;
    button.append(hintEl);
  }
  return button;
}

/**
 * Add the E row to an open menu when the E prompt is showing.
 * Returns the added row, or null when nothing was added.
 */
export function addEInteractionRow(menu, { doc = document, win = window, keymap } = {}) {
  if (!menuIsOpen(menu)) return null;
  const list = menu.querySelector('.world-context-menu__list');
  if (list.querySelector(`[${E_ROW_ATTR}]`)) return null;
  const label = readEPromptLabel(doc);
  if (!label) return null;

  const key = currentInteractKey(keymap);
  const coarse = Boolean(win.matchMedia?.('(pointer: coarse)').matches);
  const row = buildRow(doc, label, coarse ? null : (key ? key.toUpperCase() : 'E'));

  row.addEventListener('click', () => {
    closeMenuLikeEscape(doc, menu);
    // Read the binding again at click time in case it was remapped.
    if (!pressInteractKey(doc, currentInteractKey(keymap))) {
      doc.querySelector(PROMPT_SELECTOR)?.click();
    }
  });

  const first = list.firstElementChild;
  const hadFocus = menu.contains(doc.activeElement);
  list.insertBefore(row, first);
  list.querySelectorAll('[role="menuitem"]').forEach((item, index) => {
    if (item !== row) item.tabIndex = -1;
    else item.tabIndex = 0;
    void index;
  });
  if (hadFocus || doc.activeElement === doc.body) row.focus({ preventScroll: true });
  return row;
}

/** Watch the world menu and add the E row each time it opens. */
export function installContextMenuEInteraction({ doc = document, win = window } = {}) {
  if (!doc?.body || typeof win.MutationObserver !== 'function') return () => {};
  const keymap = createKeymap();
  const watched = new WeakSet();

  const sync = (menu) => {
    if (menuIsOpen(menu)) addEInteractionRow(menu, { doc, win, keymap });
  };

  const watch = (menu) => {
    if (watched.has(menu)) return;
    watched.add(menu);
    new win.MutationObserver(() => sync(menu)).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
    sync(menu);
  };

  const scan = () => doc.querySelectorAll(MENU_SELECTOR).forEach(watch);
  const bodyObserver = new win.MutationObserver(scan);
  bodyObserver.observe(doc.body, { childList: true, subtree: true });
  scan();

  return () => bodyObserver.disconnect();
}
