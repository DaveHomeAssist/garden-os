/**
 * Loading screen shown from the moment a game starts until the first frame
 * of the garden is on screen.
 *
 * The old indicator was 11px text inside the viewport, and it was removed the
 * moment the code chunk arrived, before the scene was built and its shaders
 * warmed up. That left a dimmed, blank screen for the slowest part of the
 * start (manual test, 2026-12-05). This screen lives on document.body, so it
 * survives the viewport being cleared, names each stage as it runs, and says
 * so plainly when a start is taking longer than expected.
 */
import '../../assets/css/loading-screen.css';
import logoMarkUrl from '../../assets/brand/garden-os-mark.svg?url';

export const LOADING_STAGES = Object.freeze([
  { id: 'code', label: 'Loading the game' },
  { id: 'scene', label: 'Building the yard' },
  { id: 'warmup', label: 'Warming up the scene' },
  { id: 'world', label: 'Opening the gate' },
]);

export const SLOW_LOAD_MS = 12000;

// One screen per start: the title's exit opens it (game-init.js) and the
// session start (main.js) picks the same one up and carries it to the end.
let activeScreen = null;

/** Progress (0-100) for a stage: each stage starts at its slice of the bar. */
export function stageProgress(stageId) {
  const index = LOADING_STAGES.findIndex((stage) => stage.id === stageId);
  if (index < 0) return 0;
  return Math.round(((index + 1) / (LOADING_STAGES.length + 1)) * 100);
}

export function showLoadingScreen({
  host = globalThis.document?.body,
  title = 'Garden OS',
  slowAfterMs = SLOW_LOAD_MS,
  setTimer = globalThis.setTimeout?.bind(globalThis),
  clearTimer = globalThis.clearTimeout?.bind(globalThis),
} = {}) {
  if (!host || typeof document === 'undefined') {
    return { setStage() {}, finish() {}, dismiss() {}, getStage: () => null, element: null };
  }
  if (activeScreen && !activeScreen.isDone() && activeScreen.element?.isConnected) return activeScreen;

  host.querySelector?.('#gos-loading')?.remove();

  const root = document.createElement('div');
  root.id = 'gos-loading';
  root.className = 'gos-loading';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('aria-busy', 'true');

  const card = document.createElement('div');
  card.className = 'gos-loading__card';

  const mark = document.createElement('img');
  mark.className = 'gos-loading__mark';
  mark.src = logoMarkUrl;
  mark.alt = '';
  mark.width = 168;
  mark.height = 142;
  mark.decoding = 'async';

  const heading = document.createElement('div');
  heading.className = 'gos-loading__title';
  heading.textContent = title;

  const label = document.createElement('div');
  label.className = 'gos-loading__label';

  const bar = document.createElement('div');
  bar.className = 'gos-loading__bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-label', 'Loading progress');
  const fill = document.createElement('div');
  fill.className = 'gos-loading__fill';
  bar.appendChild(fill);

  const slow = document.createElement('div');
  slow.className = 'gos-loading__slow';
  slow.hidden = true;
  const slowText = document.createElement('span');
  slowText.textContent = 'This is taking longer than usual. Older devices can need a minute for the first start.';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'gos-loading__reload';
  reload.textContent = 'Reload';
  reload.addEventListener('click', () => globalThis.location?.reload?.());
  slow.append(slowText, reload);

  card.append(mark, heading, label, bar, slow);
  root.appendChild(card);
  host.appendChild(root);

  let currentStage = null;
  let done = false;
  const slowTimer = typeof setTimer === 'function'
    ? setTimer(() => { if (!done) slow.hidden = false; }, slowAfterMs)
    : null;

  function setStage(stageId) {
    if (done) return;
    const stage = LOADING_STAGES.find((entry) => entry.id === stageId);
    if (!stage) return;
    currentStage = stage.id;
    label.textContent = `${stage.label}…`;
    const value = stageProgress(stage.id);
    fill.style.width = `${value}%`;
    bar.setAttribute('aria-valuenow', String(value));
    root.dataset.stage = stage.id;
  }

  function dismiss() {
    if (done) return;
    done = true;
    if (activeScreen === handle) activeScreen = null;
    if (slowTimer != null && typeof clearTimer === 'function') clearTimer(slowTimer);
    root.remove();
  }

  /** Fill the bar, then fade out once the first garden frame has painted. */
  function finish() {
    if (done) return;
    fill.style.width = '100%';
    bar.setAttribute('aria-valuenow', '100');
    root.setAttribute('aria-busy', 'false');
    label.textContent = 'Ready';
    const raf = globalThis.requestAnimationFrame;
    const fade = () => {
      if (done) return;
      root.classList.add('is-done');
      if (typeof setTimer === 'function') setTimer(dismiss, 320);
      else dismiss();
    };
    if (typeof raf === 'function') raf(() => raf(fade));
    else fade();
  }

  const handle = {
    element: root,
    setStage,
    finish,
    dismiss,
    getStage: () => currentStage,
    isDone: () => done,
  };
  activeScreen = handle;
  setStage('code');
  return handle;
}
