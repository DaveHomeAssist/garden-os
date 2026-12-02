/**
 * Free Play goals sheet. Appends itself; it does not clear the host container
 * (showReadOnlySheet replaces container contents, which would wipe the HUD).
 */
import { escapeHtml } from './read-only-sheet.js';
import { summarizeFreePlayGoals } from '../game/freeplay-progress.js';
import { getCropById } from '../data/crops.js';

function cropLabel(cropId) {
  return getCropById(cropId)?.name ?? cropId;
}

export function renderFreePlayGoalsHtml(campaign) {
  const goals = summarizeFreePlayGoals(campaign);
  const found = goals.foundIds.map((id) => cropLabel(id));
  const bountyRows = goals.bounties.map((bounty) => {
    const current = Math.min(Math.round(bounty.progress), bounty.target);
    const state = bounty.claimed ? 'Paid' : `${current}/${bounty.target}`;
    return `
      <article class="read-only-sheet__card">
        <div class="read-only-sheet__card-title">${escapeHtml(bounty.title)}</div>
        <div class="read-only-sheet__card-meta">${escapeHtml(state)} · ${bounty.reward} coins</div>
      </article>`;
  }).join('');
  const scoreRows = goals.recent.length
    ? goals.recent.map((row) => `
        <article class="read-only-sheet__card">
          <div class="read-only-sheet__card-title">${escapeHtml(row.season)} · ${escapeHtml(row.grade ?? '—')}</div>
          <div class="read-only-sheet__card-meta">Score ${escapeHtml(row.score)}</div>
        </article>`).join('')
    : '<div class="read-only-sheet__empty">Finish a season to start the score history.</div>';
  const foundCopy = found.length
    ? escapeHtml(found.join(', '))
    : 'Harvest a crop to log it.';
  return `
    <section class="quest-log__section">
      <h3 class="quest-log__heading">Collection <span>${goals.found}/${goals.total}</span></h3>
      <p class="quest-log__desc">${foundCopy}</p>
    </section>
    <section class="quest-log__section">
      <h3 class="quest-log__heading">Bounties <span>${goals.bounties.filter((bounty) => bounty.claimed).length}/${goals.bounties.length}</span></h3>
      <div class="read-only-sheet__list">${bountyRows}</div>
    </section>
    <section class="quest-log__section">
      <h3 class="quest-log__heading">Best bed <span>${goals.bestScore == null ? '—' : escapeHtml(goals.bestScore)}</span></h3>
      <div class="read-only-sheet__list">${scoreRows}</div>
    </section>`;
}

export function showFreePlayGoals(container, campaign) {
  if (!container) return null;
  container.querySelector('#freeplay-goals-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.className = 'panel-sheet is-open read-only-sheet';
  sheet.id = 'freeplay-goals-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'Free Play goals');
  const goals = summarizeFreePlayGoals(campaign);
  sheet.innerHTML = `
    <div class="panel-handle"></div>
    <div class="palette-header read-only-sheet__header">
      <div>
        <div class="palette-title">Free Play goals</div>
        <div class="read-only-sheet__subtitle">${goals.found} of ${goals.total} crops · bounties refresh each season</div>
      </div>
      <button type="button" class="palette-dismiss read-only-sheet__close" data-close="true" aria-label="Close goals">&times;</button>
    </div>
    <div class="read-only-sheet__body">${renderFreePlayGoalsHtml(campaign)}</div>`;
  sheet.addEventListener('click', (event) => {
    if (!event.target.closest('[data-close="true"]')) return;
    sheet.remove();
  });
  container.appendChild(sheet);
  return sheet;
}

export function showNeighbourPlotSheet(container, visit, onClose) {
  if (!container || !visit) return null;
  container.querySelector('#neighbour-plot-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.className = 'panel-sheet is-open read-only-sheet';
  sheet.id = 'neighbour-plot-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', `${visit.displayName}'s garden`);
  const beds = (visit.beds ?? []).map((bed) => escapeHtml(bed.name ?? bed.cropId)).join(', ') || 'An open bed';
  const score = visit.score == null ? '—' : escapeHtml(visit.score);
  const who = visit.source === 'player' ? 'Visiting gardener' : 'Neighbour';
  sheet.innerHTML = `
    <div class="panel-handle"></div>
    <div class="palette-header read-only-sheet__header">
      <div>
        <div class="palette-title">${escapeHtml(visit.displayName)}'s garden</div>
        <div class="read-only-sheet__subtitle">${escapeHtml(who)} · score ${score}</div>
      </div>
      <button type="button" class="palette-dismiss read-only-sheet__close" data-close="true" aria-label="Close garden">&times;</button>
    </div>
    <div class="read-only-sheet__body">
      <p class="quest-log__desc">${escapeHtml(visit.note ?? '')}</p>
      <p class="quest-log__desc">Beds: ${beds}</p>
    </div>`;
  const close = () => {
    sheet.remove();
    onClose?.();
  };
  sheet.addEventListener('click', (event) => {
    if (event.target.closest('[data-close="true"]')) close();
  });
  container.appendChild(sheet);
  return sheet;
}
