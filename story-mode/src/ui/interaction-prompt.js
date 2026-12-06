function isCoarsePointer() {
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

const GAP = 10;
const EDGE = 6;

/**
 * Where the prompt box goes so it never sits on the character (backlog:
 * "Context prompts obscure character animations", tablet, Dec 2026).
 * The prompt is anchored above its target; standing on the target put it
 * right over the gardener. If the default box overlaps the character's
 * screen box, lift it above the head, or drop it below the feet when the
 * head is near the top of the screen. Pure: same inputs, same box.
 *
 * @param {{x:number,y:number}} anchor  projected target, prompt centred above it
 * @param {{width:number,height:number}} size  prompt box in px
 * @param {{x:number,top:number,bottom:number,halfWidth:number}|null} avoid  character box
 * @param {{width:number,height:number}} viewport
 * @param {number} [raise]  fraction of the height the default box sits above the anchor
 * @returns {{left:number,top:number,placement:'anchor'|'above'|'below'}} top-left of the box
 */
export function placePromptClear(anchor, size, avoid, viewport, raise = 1.15) {
  const w = Math.max(0, size?.width ?? 0);
  const h = Math.max(0, size?.height ?? 0);
  const clampX = (left) => Math.min(Math.max(EDGE, left), Math.max(EDGE, (viewport?.width ?? left + w) - w - EDGE));
  let left = clampX(anchor.x - w / 2);
  let top = anchor.y - h * raise;
  let placement = 'anchor';
  const valid = avoid && [avoid.x, avoid.top, avoid.bottom, avoid.halfWidth].every(Number.isFinite);
  if (valid) {
    const overlaps = (l, t) => l < avoid.x + avoid.halfWidth && l + w > avoid.x - avoid.halfWidth
      && t < avoid.bottom && t + h > avoid.top;
    if (overlaps(left, top)) {
      const above = avoid.top - GAP - h;
      if (above >= EDGE) {
        top = above;
        placement = 'above';
      } else {
        top = avoid.bottom + GAP;
        placement = 'below';
      }
      left = clampX(avoid.x - w / 2);
    }
  }
  const maxTop = (viewport?.height ?? top + h) - h - EDGE;
  top = Math.min(Math.max(EDGE, top), Math.max(EDGE, maxTop));
  return { left, top, placement };
}

function createInteractionPrompt({ container, onActivate }) {
  const button = document.createElement('button');
  const hint = document.createElement('span');
  const label = document.createElement('span');

  button.type = 'button';
  button.className = 'interaction-prompt';
  button.hidden = true;
  button.setAttribute('aria-hidden', 'true');

  hint.className = 'interaction-prompt__hint';
  hint.setAttribute('aria-hidden', 'true');
  label.className = 'interaction-prompt__label';
  button.append(hint, label);
  container.append(button);

  function hide() {
    button.hidden = true;
    button.classList.remove('is-visible');
    button.setAttribute('aria-hidden', 'true');
  }

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onActivate?.();
  });

  function update({ x, y, label: nextLabel, visible, avoid = null }) {
    if (!visible) {
      hide();
      return;
    }

    const coarse = isCoarsePointer();
    const actionLabel = nextLabel ?? 'Interact';
    hint.textContent = coarse ? 'Tap' : 'E';
    label.textContent = actionLabel;
    button.setAttribute('aria-label', `${coarse ? 'Tap' : 'Interact'}: ${actionLabel}`);
    button.hidden = false;
    button.setAttribute('aria-hidden', 'false');
    button.classList.toggle('is-coarse', coarse);
    button.classList.add('is-visible');
    // Explicit top-left placement (the CSS transform is switched off by
    // .is-placed), measured after the label is set so the width is real.
    const host = container?.getBoundingClientRect?.();
    const viewport = {
      width: host?.width || window.innerWidth || 0,
      height: host?.height || window.innerHeight || 0,
    };
    const size = { width: button.offsetWidth, height: button.offsetHeight };
    const raise = coarse ? 1.05 : 1.15;
    const box = placePromptClear({ x, y }, size, avoid, viewport, raise);
    button.classList.add('is-placed');
    button.dataset.placement = box.placement;
    button.style.left = `${Math.round(box.left)}px`;
    button.style.top = `${Math.round(box.top)}px`;
  }

  return {
    element: button,
    hide,
    update,
    dispose() {
      button.remove();
    },
  };
}

export { createInteractionPrompt };
