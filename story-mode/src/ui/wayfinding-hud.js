/**
 * On-screen direction for the current objective. A button, so a phone tap
 * can walk toward it. Sits clear of the chapter label and the Next button.
 */
import { formatPointerLabel, screenBearing } from './wayfinding.js';

export function createWayfindingChip({ onActivate } = {}) {
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'wayfinding-chip';
  root.hidden = true;
  root.innerHTML = `
    <span class="wayfinding-chip__arrow" aria-hidden="true"></span>
    <span class="wayfinding-chip__text"></span>
  `;
  const arrow = root.querySelector('.wayfinding-chip__arrow');
  const text = root.querySelector('.wayfinding-chip__text');
  root.addEventListener('click', () => {
    if (!root.hidden) onActivate?.();
  });

  function update({ pointer = null, destinationName = '', yaw = 0, dx = 0, dz = 0, visible = false } = {}) {
    const show = Boolean(visible && pointer && Number.isFinite(pointer.x));
    root.hidden = !show;
    if (!show) {
      root.removeAttribute('aria-label');
      return;
    }
    const label = formatPointerLabel({ ...pointer, distance: pointer.distance }, destinationName);
    text.textContent = label;
    const bearing = screenBearing(dx, dz, yaw);
    arrow.style.transform = `rotate(${bearing}rad)`;
    root.setAttribute('aria-label', `Walk toward ${destinationName}, ${label}`);
  }

  return { element: root, update, dispose() { root.remove(); } };
}
