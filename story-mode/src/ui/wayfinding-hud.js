/**
 * The objective line: one short line, top-left under the season calendar.
 *
 * HUD declutter (Dec 2026): the quest tracker's "Next: …" line and the
 * wayfinding distance chip ("17 m · The Vill…") were two separate boxes; on
 * a 390x844 phone the Next line printed over the season header. They are one
 * line now: arrow + what to do + distance. The quest name always leads (Grow
 * Light, Dec 6: don't drop it when merging); the distance sits at the end and
 * never truncates; when there is no active quest the line falls back to the
 * season goal so it is never empty.
 *
 * Still a button with the same "walk toward it" tap as the old chip. The
 * element keeps the .wayfinding-chip class so existing hooks and styles carry.
 */
import { screenBearing } from './wayfinding.js';

/** "17 m" (or "17 m to Riverside" when the pointer is a gate on the way). */
export function formatObjectiveDistance(pointer, destinationName = '') {
  if (!pointer || !Number.isFinite(pointer.distance)) return '';
  const metres = `${Math.max(0, Math.round(pointer.distance))} m`;
  if (pointer.viaZone && pointer.viaZone !== pointer.destination && destinationName) return `${metres} to ${destinationName}`;
  return metres;
}

/**
 * What the line says. `objectiveText` is the quest "Next" text (quest name
 * included); `fallbackText` the season goal. With neither, a pointer alone
 * still names where it leads.
 */
export function buildObjectiveLine({ objectiveText = '', fallbackText = '', pointer = null, destinationName = '' } = {}) {
  const text = String(objectiveText || '').trim()
    || String(fallbackText || '').trim()
    || (pointer && destinationName ? `Head to ${destinationName}` : '');
  const distance = formatObjectiveDistance(pointer, destinationName);
  return { text, distance, fromQuest: Boolean(String(objectiveText || '').trim()) };
}

export function createWayfindingChip({ onActivate } = {}) {
  const root = document.createElement('button');
  root.type = 'button';
  root.id = 'hud-objective';
  root.className = 'wayfinding-chip hud-objective';
  root.hidden = true;
  root.innerHTML = `
    <span class="wayfinding-chip__arrow" aria-hidden="true"></span>
    <span class="wayfinding-chip__text hud-objective__text"></span>
    <span class="hud-objective__distance"></span>
  `;
  const arrow = root.querySelector('.wayfinding-chip__arrow');
  const text = root.querySelector('.hud-objective__text');
  const distanceEl = root.querySelector('.hud-objective__distance');
  let hasPointer = false;
  root.addEventListener('click', () => {
    if (!root.hidden && hasPointer) onActivate?.();
  });

  let lastKey = '';
  function update({
    pointer = null, destinationName = '', yaw = 0, dx = 0, dz = 0, visible = false,
    objectiveText = '', fallbackText = '',
  } = {}) {
    hasPointer = Boolean(pointer && Number.isFinite(pointer.x));
    const line = buildObjectiveLine({ objectiveText, fallbackText, pointer: hasPointer ? pointer : null, destinationName });
    const show = Boolean(visible && line.text);
    root.hidden = !show;
    if (!show) {
      root.removeAttribute('aria-label');
      lastKey = '';
      return;
    }
    root.classList.toggle('has-pointer', hasPointer);
    root.dataset.source = line.fromQuest ? 'quest' : 'fallback';
    if (hasPointer) arrow.style.transform = `rotate(${screenBearing(dx, dz, yaw)}rad)`;
    const key = `${line.text}|${line.distance}|${destinationName}`;
    if (key === lastKey) return;
    lastKey = key;
    text.textContent = line.text;
    distanceEl.textContent = line.distance ? `· ${line.distance}` : '';
    // Visible text first so the accessible name contains what is on screen (WCAG 2.5.3).
    const visibleText = line.distance ? `${line.text} · ${line.distance}` : line.text;
    const where = hasPointer && destinationName ? `. Tap to walk toward ${destinationName}` : '';
    root.setAttribute('aria-label', `${visibleText}${where}`);
    root.title = line.text;
  }

  return { element: root, update, dispose() { root.remove(); } };
}
