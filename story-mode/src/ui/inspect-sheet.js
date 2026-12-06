/**
 * Compact field-kit Inspect Sheet for Calvin and yard objects.
 * Reuses the .panel-sheet + role="dialog" aria-modal="true" contract so
 * modal-focus.js, minimap auto-hide, and Esc layering work automatically.
 */

function el(tag, { className = '', text = null, attrs = {} } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  Object.entries(attrs).forEach(([key, value]) => {
    if (value != null) node.setAttribute(key, String(value));
  });
  children.forEach((child) => {
    if (child) node.appendChild(child);
  });
  return node;
}

export function createInspectSheet(payload, { onClose = () => {}, onPet = null } = {}) {
  const media = payload.portraitUrl
    ? el('div', { className: 'inspect-sheet__avatar inspect-sheet__avatar--portrait' }, [
        el('img', {
          className: 'inspect-sheet__portrait-img',
          attrs: { src: payload.portraitUrl, alt: payload.name },
        }),
      ])
    : el('div', {
        className: 'inspect-sheet__avatar',
        text: payload.icon ?? '🔍',
        attrs: { 'aria-hidden': 'true' },
      });

  const titleEl = el('h2', { className: 'inspect-sheet__title', text: payload.name });
  const categoryEl = el('div', { className: 'inspect-sheet__category', text: payload.category ?? 'Yard Object' });

  const closeTopBtn = el('button', {
    className: 'inspect-sheet__close',
    text: '×',
    attrs: { type: 'button', 'aria-label': `Close ${payload.name} inspection` },
  });

  const descEl = el('p', { className: 'inspect-sheet__desc', text: payload.description ?? '' });

  const quoteEl = el('blockquote', {
    className: 'inspect-sheet__quote',
    text: payload.quote ?? '',
  });
  if (!payload.quote) quoteEl.hidden = true;

  const factsEl = el('dl', { className: 'inspect-sheet__facts' });
  function renderFacts(facts = []) {
    factsEl.innerHTML = '';
    facts.forEach((fact) => {
      factsEl.appendChild(
        el('div', { className: 'inspect-sheet__fact' }, [
          el('dt', { className: 'inspect-sheet__fact-label', text: fact.label }),
          el('dd', { className: 'inspect-sheet__fact-value', text: fact.value }),
        ]),
      );
    });
    factsEl.hidden = facts.length === 0;
  }
  renderFacts(payload.facts);

  const actions = [];
  let petBtn = null;
  if (payload.canPet && typeof onPet === 'function') {
    petBtn = el('button', {
      className: 'inspect-sheet__btn inspect-sheet__btn--primary',
      text: payload.petLabel ?? `Pet ${payload.name ?? 'Calvin'}`,
      attrs: { type: 'button', 'data-inspect-action': 'pet' },
    });
    petBtn.addEventListener('click', () => {
      const updated = onPet();
      if (!updated) return;
      if (updated.description) descEl.textContent = updated.description;
      if (updated.quote) {
        quoteEl.textContent = updated.quote;
        quoteEl.hidden = false;
      }
      if (Array.isArray(updated.facts)) renderFacts(updated.facts);
    });
    actions.push(petBtn);
  }

  const closeBtn = el('button', {
    className: 'inspect-sheet__btn',
    text: 'Done',
    attrs: { type: 'button', 'data-inspect-action': 'close' },
  });
  actions.push(closeBtn);

  const panel = el('div', {
    className: 'panel-sheet inspect-sheet is-open',
    attrs: {
      id: 'inspect-sheet',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': `Inspect ${payload.name}`,
      'data-inspect-id': payload.id,
    },
  }, [
    el('div', { className: 'inspect-sheet__header' }, [
      media,
      el('div', { className: 'inspect-sheet__heading' }, [categoryEl, titleEl]),
      closeTopBtn,
    ]),
    descEl,
    quoteEl,
    factsEl,
    el('div', { className: 'inspect-sheet__actions' }, actions),
  ]);

  const handleClose = () => onClose();
  closeTopBtn.addEventListener('click', handleClose);
  closeBtn.addEventListener('click', handleClose);

  return panel;
}

export function showInspectSheet(container, payload, callbacks = {}) {
  if (!container || !payload) return null;
  container.querySelector('#inspect-sheet')?.remove();
  const sheet = createInspectSheet(payload, callbacks);
  container.appendChild(sheet);
  return sheet;
}
