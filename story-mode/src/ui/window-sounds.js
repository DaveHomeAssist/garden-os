/**
 * Window sounds (issue 057): one soft tap when a Story Mode window opens and
 * one when it closes, however it was opened or closed (button, key, Escape,
 * backdrop). Watching the page keeps every window covered without a sound
 * call in each close path.
 *
 * playSfx goes through audioManager, so mute and volume apply as usual.
 */

// Windows are direct children of these hosts.
const HOSTS = ['#panel-container', '#app'];
// Windows that stay in the page and toggle `is-open`.
const FIXED = ['#pause-menu', '#bug-panel'];

function isOpenWindow(el) {
  if (el.id === 'keys-help') return true;
  return el.classList.contains('is-open')
    && (el.classList.contains('panel-sheet') || FIXED.includes(`#${el.id}`));
}

export function createWindowSounds({ playSfx, doc = globalThis.document } = {}) {
  if (!doc?.body || typeof MutationObserver === 'undefined') return { dispose() {} };

  const hosts = [doc.body, ...HOSTS.map((selector) => doc.querySelector(selector)).filter(Boolean)];
  const fixed = FIXED.map((selector) => doc.querySelector(selector)).filter(Boolean);
  const watched = new WeakSet();
  let open = new Set();

  const observer = new MutationObserver(() => {
    const before = open;
    open = findOpen();
    // One sound per change: a window replacing another is just an opening.
    if ([...open].some((el) => !before.has(el))) playSfx('window_open');
    else if ([...before].some((el) => !open.has(el))) playSfx('window_close');
  });

  function watchClass(el) {
    if (watched.has(el)) return;
    watched.add(el);
    observer.observe(el, { attributes: true, attributeFilter: ['class'] });
  }

  function findOpen() {
    const found = new Set([...fixed, ...hosts.flatMap((host) => [...host.children])].filter(isOpenWindow));
    // Sheets drop `is-open` first and leave the page after sliding out.
    found.forEach(watchClass);
    return found;
  }

  hosts.forEach((host) => observer.observe(host, { childList: true }));
  fixed.forEach(watchClass);
  open = findOpen();

  return { dispose: () => observer.disconnect() };
}
