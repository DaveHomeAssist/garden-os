function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TAB_ORDER = ['inventory', 'skills', 'crafting', 'keepsakes', 'pantry'];
// Side-panel tabs, RuneScape style: an icon row docked with the panel.
const TAB_LABELS = {
  inventory: { icon: '🎒', label: 'Backpack' },
  skills: { icon: '📈', label: 'Skills' },
  crafting: { icon: '🔨', label: 'Crafting' },
  keepsakes: { icon: '🏅', label: 'Keepsakes' },
  pantry: { icon: '🫙', label: 'Pantry' },
};
const CATEGORY_TINTS = {
  seeds: 'rgba(90,171,107,0.16)',
  tools: 'rgba(147,108,67,0.18)',
  materials: 'rgba(146,150,156,0.16)',
  quest_items: 'rgba(232,200,74,0.18)',
  decor: 'rgba(176,120,180,0.16)',
};

function renderTabButton(tabId, activeTab) {
  const active = tabId === activeTab;
  const { icon, label } = TAB_LABELS[tabId];
  return `
    <button
      type="button"
      role="tab"
      data-tab="${tabId}"
      aria-selected="${active}"
      class="backpack-tab${active ? ' is-active' : ''}"
    ><span class="backpack-tab__icon" aria-hidden="true">${icon}</span><span class="backpack-tab__label">${label}</span></button>
  `;
}

function renderSkills(data) {
  const skills = data.skillList ?? [];
  if (!skills.length) {
    return '<div class="backpack-skills__empty">No skills to show yet.</div>';
  }
  const totalLevel = skills.reduce((sum, skill) => sum + (skill.level ?? 1), 0);
  return `
    <div class="backpack-skills">
      <div class="backpack-skills__total">
        <span>Total level</span>
        <strong>${totalLevel}</strong>
      </div>
      <ul class="backpack-skills__list">
        ${skills.map((skill) => `
          <li class="backpack-skill" data-skill-id="${escapeHtml(skill.id)}">
            <div class="backpack-skill__top">
              <span class="backpack-skill__icon" aria-hidden="true">${escapeHtml(skill.icon)}</span>
              <span class="backpack-skill__name">${escapeHtml(skill.name)}</span>
              <span class="backpack-skill__level">Lv ${skill.level}</span>
            </div>
            <div class="backpack-skill__bar" role="progressbar" aria-label="${escapeHtml(skill.name)} progress to next level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${skill.percentage}">
              <span style="width:${skill.percentage}%"></span>
            </div>
            <div class="backpack-skill__meta">
              <span>${skill.maxed ? `${skill.currentXP} XP · max level` : `${skill.currentXP} / ${skill.nextLevelXP} XP`}</span>
              ${skill.nextUnlock ? `<span>Lv ${skill.nextUnlock.level}: ${escapeHtml(skill.nextUnlock.name)}</span>` : ''}
            </div>
            ${skill.unlocked?.length ? `<div class="backpack-skill__perks">Unlocked: ${skill.unlocked.map(escapeHtml).join(' · ')}</div>` : ''}
            ${skill.xpSources?.length ? `<div class="backpack-skill__sources">Earn XP: ${skill.xpSources.map(escapeHtml).join(' · ')}</div>` : ''}
          </li>
        `).join('')}
      </ul>
    </div>
  `;
}

function renderInventoryGrid(data, selectedSlotIndex) {
  const slots = data.inventory?.slots ?? [];
  return slots.map((slot, index) => {
    const selected = selectedSlotIndex === index;
    const tint = CATEGORY_TINTS[slot?.category] ?? 'rgba(var(--bp-tone-rgb),0.03)';
    const border = selected ? '#e8c84a' : (slot ? 'rgba(var(--bp-tone-rgb),0.12)' : 'rgba(var(--bp-tone-rgb),0.1)');
    const badge = slot && slot.count > 1
      ? `<span style="position:absolute;right:4px;bottom:4px;font-family:'DM Mono',monospace;font-size:10px;color:var(--bp-ink);">x${slot.count}</span>`
      : '';
    const durability = slot?.maxDurability
      ? `
        <span style="position:absolute;left:4px;right:4px;bottom:4px;height:3px;border-radius:999px;background:rgba(var(--bp-tone-rgb),0.12);overflow:hidden;">
          <span style="
            display:block;
            width:${Math.max(0, Math.min(100, Math.round(((slot.durability ?? 0) / slot.maxDurability) * 100)))}%;
            height:100%;
            background:${(slot.durability ?? 0) <= 0 ? '#9ca0a6' : (slot.durability / slot.maxDurability <= 0.25 ? '#d2654d' : (slot.durability / slot.maxDurability <= 0.5 ? '#d9b85a' : '#7fbf7f'))};
          "></span>
        </span>
      `
      : '';
    return `
      <button
        type="button"
        data-slot-index="${index}"
        class="backpack-slot"
        ${slot ? `data-item-id="${slot.itemId}"` : ''}
        style="
          position:relative;
          width:44px;
          height:44px;
          border-radius:8px;
          border:2px ${slot ? 'solid' : 'dashed'} ${border};
          background:${slot ? tint : 'rgba(var(--bp-tone-rgb),0.03)'};
          color:var(--bp-ink);
          cursor:pointer;
          display:flex;
          align-items:center;
          justify-content:center;
          font-size:20px;
          ${slot ? 'touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;' : ''}
        "
        draggable="false"
        aria-label="${slot ? escapeHtml(slot.itemDef?.name ?? slot.itemId) : `Empty slot ${index + 1}`}"
      >
        ${slot ? escapeHtml(slot.itemDef?.icon ?? '📦') : ''}
        ${badge}
        ${durability}
      </button>
    `;
  }).join('');
}

function renderKeepsakes(data) {
  const unlockedMap = new Map((data.unlockedKeepsakes ?? []).map((entry) => [entry.id, entry]));
  return `
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
      ${(data.keepsakeSlots ?? []).map((slot) => {
        const unlocked = unlockedMap.get(slot.id);
        return `
          <div style="padding:12px;border-radius:10px;background:${unlocked ? 'rgba(90,171,107,0.12)' : 'rgba(var(--bp-tone-rgb),0.03)'};border:1px solid ${unlocked ? 'rgba(90,171,107,0.24)' : 'rgba(var(--bp-tone-rgb),0.08)'};">
            <div style="font-family:'Fraunces',serif;font-size:15px;color:${unlocked ? 'var(--bp-ink)' : 'var(--bp-ink-muted)'};">${escapeHtml(slot.name)}</div>
            <div style="font-size:12px;color:var(--bp-ink-muted);margin-top:4px;">${unlocked ? (unlocked.chapter === 99 ? 'Earned in Free Play' : `Earned in Ch ${unlocked.chapter}`) : 'Locked keepsake slot'}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderPantry(data) {
  const pantryEntries = data.pantryEntries ?? [];
  const recipesCompleted = data.recipesCompleted ?? [];
  const seasonHistory = (data.seasonHistory ?? []).slice(-6).reverse();
  return `
    <section style="margin-bottom:14px;">
      <div style="font-family:'DM Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--bp-label);margin-bottom:8px;">Pantry</div>
      ${pantryEntries.length ? `
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
          ${pantryEntries.map((entry) => `
            <div style="display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border-radius:10px;background:rgba(var(--bp-tone-rgb),0.03);border:1px solid rgba(var(--bp-tone-rgb),0.08);">
              <span style="font-size:13px;color:var(--bp-ink);">${escapeHtml(entry.name)}</span>
              <span style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">x${entry.count}</span>
            </div>
          `).join('')}
        </div>
      ` : '<div style="font-size:13px;color:var(--bp-ink-muted);">Pantry is empty. Harvest crops to collect ingredients.</div>'}
    </section>
    <section style="margin-bottom:14px;">
      <div style="font-family:'DM Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--bp-label);margin-bottom:8px;">Recipes</div>
      ${recipesCompleted.length ? `
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${recipesCompleted.map((recipe) => `<span style="padding:7px 10px;border-radius:999px;background:rgba(232,200,74,0.14);color:var(--bp-chip-ink);font-size:12px;">${escapeHtml(recipe.name)}</span>`).join('')}
        </div>
      ` : '<div style="font-size:13px;color:var(--bp-ink-muted);">Plant the right crop combos to unlock recipes.</div>'}
    </section>
    <section>
      <div style="font-family:'DM Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--bp-label);margin-bottom:8px;">Season Log</div>
      ${seasonHistory.length ? `
        <div style="display:grid;gap:8px;">
          ${seasonHistory.map((entry) => `
            <div style="display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border-radius:10px;background:rgba(var(--bp-tone-rgb),0.03);border:1px solid rgba(var(--bp-tone-rgb),0.08);">
              <span style="font-size:13px;color:var(--bp-ink);">${entry.chapter === 99 ? 'Free Play' : `Ch ${entry.chapter}`} · ${escapeHtml(entry.season)}</span>
              <span style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">${entry.score} · ${escapeHtml(entry.grade)}</span>
            </div>
          `).join('')}
        </div>
      ` : '<div style="font-size:13px;color:var(--bp-ink-muted);">No completed chapters yet.</div>'}
    </section>
  `;
}

function renderCrafting(data) {
  const recipes = data.availableRecipes ?? [];
  const completed = new Set((data.recipesCompleted ?? []).map((recipe) => recipe.id));
  const unlockedCount = recipes.length;
  const totalRecipes = data.totalRecipes ?? unlockedCount;
  const craftingLevel = data.skills?.crafting?.level ?? 1;
  const craftingProgress = data.skills?.crafting?.percentage ?? 0;

  if (!recipes.length) {
    return `
      <section>
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-end;margin-bottom:10px;">
          <div>
            <div style="font-family:'DM Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--bp-label);margin-bottom:6px;">Crafting</div>
            <div style="font-family:'Fraunces',serif;font-size:17px;color:var(--bp-ink);">Workbench Offline</div>
          </div>
          <div style="text-align:right;">
            <div style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">Crafting Lv ${craftingLevel}</div>
            <div style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">${unlockedCount}/${totalRecipes} recipes unlocked</div>
          </div>
        </div>
        <div style="height:8px;border-radius:999px;background:rgba(var(--bp-tone-rgb),0.08);overflow:hidden;margin-bottom:12px;">
          <div style="height:100%;width:${craftingProgress}%;background:linear-gradient(90deg,#7fbf7f,#e8c84a);"></div>
        </div>
        <div style="padding:14px;border-radius:12px;background:rgba(var(--bp-tone-rgb),0.04);border:1px solid rgba(var(--bp-tone-rgb),0.08);font-size:13px;color:var(--bp-ink-muted);">
          No recipes are unlocked yet. Raise your crafting level or progress quests to open the workbench.
        </div>
      </section>
    `;
  }

  return `
    <section>
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-end;margin-bottom:10px;">
        <div>
          <div style="font-family:'DM Mono',monospace;font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:var(--bp-label);margin-bottom:6px;">Crafting</div>
          <div style="font-family:'Fraunces',serif;font-size:17px;color:var(--bp-ink);">Workbench</div>
        </div>
        <div style="text-align:right;">
          <div style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">Crafting Lv ${craftingLevel}</div>
          <div style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">${unlockedCount}/${totalRecipes} recipes unlocked</div>
        </div>
      </div>
      <div style="height:8px;border-radius:999px;background:rgba(var(--bp-tone-rgb),0.08);overflow:hidden;margin-bottom:14px;">
        <div style="height:100%;width:${craftingProgress}%;background:linear-gradient(90deg,#7fbf7f,#e8c84a);"></div>
      </div>
      <div style="display:grid;gap:10px;">
        ${recipes.map((recipe) => {
          const craftable = recipe.craftCheck?.craftable;
          const outputLabel = recipe.outputDef?.name ?? recipe.output?.itemId ?? 'Output';
          const outputIcon = recipe.outputDef?.icon ?? '🛠️';
          const materials = (recipe.materials ?? []).map((material) => {
            const missing = (recipe.craftCheck?.missing ?? []).find((entry) => entry.itemId === material.itemId);
            const have = missing ? missing.have : material.count;
            const need = missing ? missing.need : material.count;
            const ready = have >= need;
            return `
              <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:${ready ? 'var(--bp-ink-soft)' : 'var(--bp-warn)'};">
                <span>${escapeHtml(material.name ?? material.itemId)}</span>
                <span style="font-family:'DM Mono',monospace;">${have}/${need}</span>
              </div>
            `;
          }).join('');
          return `
            <article style="padding:12px;border-radius:12px;background:rgba(var(--bp-tone-rgb),0.04);border:1px solid ${craftable ? 'rgba(127,191,127,0.2)' : 'rgba(var(--bp-tone-rgb),0.08)'};">
              <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">
                <div>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <span style="font-size:20px;">${escapeHtml(outputIcon)}</span>
                    <div style="font-family:'Fraunces',serif;font-size:16px;color:var(--bp-ink);">${escapeHtml(recipe.name)}</div>
                    ${completed.has(recipe.id) ? '<span style="padding:3px 7px;border-radius:999px;background:rgba(127,191,127,0.18);color:var(--bp-ok);font-size:10px;font-family:\'DM Mono\',monospace;letter-spacing:0.08em;text-transform:uppercase;">made</span>' : ''}
                  </div>
                  <div style="font-size:12px;color:var(--bp-ink-muted);margin-top:4px;">${escapeHtml(recipe.description ?? outputLabel)}</div>
                </div>
                <div style="text-align:right;min-width:84px;">
                  <div style="font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);">Output</div>
                  <div style="font-size:13px;color:var(--bp-ink);">${escapeHtml(outputLabel)}${recipe.output?.count > 1 ? ` x${recipe.output.count}` : ''}</div>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 8px;">
                <span style="padding:5px 8px;border-radius:999px;background:rgba(232,200,74,0.14);color:var(--bp-chip-ink);font-size:11px;">${escapeHtml(recipe.category ?? 'recipe')}</span>
                <span style="padding:5px 8px;border-radius:999px;background:rgba(var(--bp-tone-rgb),0.06);color:var(--bp-ink-soft);font-size:11px;">Crafting ${recipe.skillRequirement?.crafting ?? 1}</span>
                <span style="padding:5px 8px;border-radius:999px;background:rgba(var(--bp-tone-rgb),0.06);color:var(--bp-ink-soft);font-size:11px;">+${recipe.craftingXP ?? 0} XP</span>
              </div>
              <div style="display:grid;gap:4px;margin-bottom:10px;">
                ${materials}
              </div>
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <div style="font-size:12px;color:${craftable ? 'var(--bp-ok)' : 'var(--bp-ink-muted)'};">
                  ${craftable ? 'Ready to craft now.' : 'Missing materials.'}
                </div>
                <button
                  type="button"
                  data-craft-recipe="${recipe.id}"
                  ${craftable ? '' : 'disabled'}
                  style="
                    border:none;
                    border-radius:999px;
                    padding:8px 12px;
                    background:${craftable ? '#e8c84a' : 'rgba(var(--bp-tone-rgb),0.08)'};
                    color:${craftable ? '#1a120c' : 'var(--bp-ink-muted)'};
                    font-weight:700;
                    cursor:${craftable ? 'pointer' : 'not-allowed'};
                  "
                >Craft</button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

export function showBackpackPanel(container, initialData, onClose) {
  let data = initialData;
  let activeTab = TAB_ORDER.includes(initialData?.initialTab) ? initialData.initialTab : 'inventory';
  let selectedSlotIndex = 0;
  // GD-103: one pointer-events drag path for mouse, touch and pen. The old
  // HTML5 dragstart/drop path never fires on phones, and its pointer fallback
  // lost the gesture to scrolling (no touch-action, no capture, no cancel).
  let drag = null;
  let ghost = null;
  let suppressClickUntil = 0;

  const sheet = document.createElement('div');
  sheet.className = 'panel-sheet is-open';
  sheet.id = 'backpack-panel';
  // Size lives in layout.css (#backpack-panel): a bottom sheet on phones, the
  // full-height right sidebar from 768px up, so it docks beside the game the
  // way an RPG side panel does and walking keeps working while it is open.
  sheet.tabIndex = 0;

  const close = () => {
    cleanupDrag();
    sheet.classList.remove('is-open');
    setTimeout(() => {
      sheet.remove();
      onClose?.();
    }, 260);
  };

  function cleanupDrag() {
    if (drag?.source?.hasPointerCapture?.(drag.pointerId)) {
      drag.source.releasePointerCapture(drag.pointerId);
    }
    setDropHighlight(null);
    if (ghost) ghost.remove();
    ghost = null;
    drag = null;
  }

  function getLatest() {
    return typeof data.getLatest === 'function' ? data.getLatest() : data;
  }

  function rerender() {
    data = getLatest();
    sheet.dataset.activeTab = activeTab;
    const selectedSlot = data.inventory?.slots?.[selectedSlotIndex] ?? null;
    const used = (data.inventory?.slots ?? []).filter(Boolean).length;
    const total = data.inventory?.capacity ?? 20;
    const capacityPercent = total ? Math.round((used / total) * 100) : 0;

    sheet.innerHTML = `
      <div class="panel-handle"></div>
      <div class="palette-header">
        <div>
          <div class="palette-title">${TAB_LABELS[activeTab].label}</div>
          <div style="font-family:'DM Mono',monospace;font-size:10px;letter-spacing:0.08em;color:var(--bp-ink-muted);margin-top:4px;">
            Backpack, skills, crafting, keepsakes, and pantry
          </div>
        </div>
        <button type="button" class="palette-dismiss" id="backpack-dismiss" aria-label="Close backpack">&times;</button>
      </div>

      <div class="backpack-tabs" role="tablist" aria-label="Side panel">
        ${TAB_ORDER.map((tabId) => renderTabButton(tabId, activeTab)).join('')}
      </div>

      <div id="backpack-tab-body">
        ${activeTab === 'inventory' ? `
          <div
            id="inventory-grid"
            style="display:grid;grid-template-columns:repeat(5,minmax(44px,1fr));gap:4px;justify-content:center;margin-bottom:12px;"
          >
            ${renderInventoryGrid(data, selectedSlotIndex)}
          </div>

          <div style="margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;gap:8px;font-family:'DM Mono',monospace;font-size:11px;color:var(--bp-ink-muted);margin-bottom:6px;">
              <span>Capacity</span>
              <span>${used}/${total}</span>
            </div>
            <div style="height:8px;border-radius:999px;background:rgba(var(--bp-tone-rgb),0.08);overflow:hidden;">
              <div style="height:100%;width:${capacityPercent}%;background:linear-gradient(90deg,#7fbf7f,#e8c84a);"></div>
            </div>
          </div>

          <div style="padding:12px;border-radius:12px;background:rgba(var(--bp-tone-rgb),0.04);border:1px solid rgba(var(--bp-tone-rgb),0.08);">
            <div style="font-family:'Fraunces',serif;font-size:16px;color:var(--bp-ink);">${selectedSlot ? escapeHtml(selectedSlot.itemDef?.name ?? selectedSlot.itemId) : 'Empty Slot'}</div>
            <div style="font-size:12px;color:var(--bp-ink-muted);margin-top:4px;">
              ${selectedSlot ? `${escapeHtml(selectedSlot.itemDef?.description ?? 'Stored item.')} ${selectedSlot.count > 1 ? `(x${selectedSlot.count})` : ''}` : 'Select a slot to inspect or move it.'}
            </div>
            <div style="display:flex;gap:8px;margin-top:10px;">
              <button type="button" id="backpack-use" ${selectedSlot ? '' : 'disabled'} style="border:none;border-radius:999px;padding:8px 12px;background:#e8c84a;color:#1a120c;font-weight:700;cursor:pointer;">Use</button>
              <button type="button" id="backpack-drop" ${selectedSlot ? '' : 'disabled'} style="border:1px solid rgba(var(--bp-tone-rgb),0.12);border-radius:999px;padding:8px 12px;background:rgba(var(--bp-tone-rgb),0.04);color:var(--bp-ink);cursor:pointer;">Drop</button>
            </div>
          </div>
        ` : ''}

        ${activeTab === 'skills' ? renderSkills(data) : ''}
        ${activeTab === 'crafting' ? renderCrafting(data) : ''}
        ${activeTab === 'keepsakes' ? renderKeepsakes(data) : ''}
        ${activeTab === 'pantry' ? renderPantry(data) : ''}
      </div>
    `;

    sheet.querySelectorAll('[data-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        activeTab = button.dataset.tab;
        rerender();
      });
    });

    sheet.querySelector('#backpack-dismiss')?.addEventListener('click', close);

    if (activeTab === 'crafting') {
      sheet.querySelectorAll('[data-craft-recipe]').forEach((button) => {
        button.addEventListener('click', () => {
          data.actions?.onCraftRecipe?.(button.dataset.craftRecipe);
          rerender();
        });
      });
      return;
    }

    if (activeTab !== 'inventory') return;

    const slots = sheet.querySelectorAll('.backpack-slot');
    slots.forEach((button) => {
      const slotIndex = Number(button.dataset.slotIndex);
      button.addEventListener('click', () => {
        // The click that trails a finished drag would re-select the origin slot.
        if (performance.now() < suppressClickUntil) return;
        selectedSlotIndex = slotIndex;
        rerender();
      });
      button.addEventListener('pointerdown', (event) => onSlotPointerDown(event, button, slotIndex));
      button.addEventListener('pointermove', onSlotPointerMove);
      button.addEventListener('pointerup', onSlotPointerUp);
      button.addEventListener('pointercancel', () => cleanupDrag());
      button.addEventListener('lostpointercapture', () => {
        if (drag && !drag.finishing) cleanupDrag();
      });
      // Long-press on a touch slot must not open the OS context menu.
      button.addEventListener('contextmenu', (event) => {
        if (data.inventory?.slots?.[slotIndex]) event.preventDefault();
      });
    });

    sheet.querySelector('#backpack-use')?.addEventListener('click', () => {
      const result = data.actions?.onUseItem?.(selectedSlotIndex);
      if (result?.success) {
        rerender();
      }
    });
    sheet.querySelector('#backpack-drop')?.addEventListener('click', () => {
      const slot = data.inventory?.slots?.[selectedSlotIndex];
      if (!slot) return;
      data.actions?.onDropItem?.(selectedSlotIndex, slot.count > 1 ? 1 : slot.count);
      rerender();
    });
  }

  const DRAG_THRESHOLD_PX = 6;

  function onSlotPointerDown(event, button, slotIndex) {
    if (!data.inventory?.slots?.[slotIndex]) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (drag) cleanupDrag();
    drag = {
      fromIndex: slotIndex,
      pointerId: event.pointerId,
      source: button,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      targetIndex: null,
      finishing: false,
    };
    // Capture keeps the gesture on this slot even when the finger leaves it,
    // so the browser can't hand it to scrolling mid-drag.
    try { button.setPointerCapture?.(event.pointerId); } catch { /* pointer already gone */ }
  }

  function onSlotPointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.active = true;
      startGhost(drag.fromIndex);
    }
    event.preventDefault();
    moveGhost(event.clientX, event.clientY);
    const target = slotAtPoint(event.clientX, event.clientY);
    drag.targetIndex = target ? Number(target.dataset.slotIndex) : null;
    setDropHighlight(target);
  }

  function onSlotPointerUp(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      // A tap: let the normal click select the slot.
      cleanupDrag();
      return;
    }
    drag.finishing = true;
    const fromIndex = drag.fromIndex;
    const target = slotAtPoint(event.clientX, event.clientY);
    const toIndex = target ? Number(target.dataset.slotIndex) : null;
    suppressClickUntil = performance.now() + 400;
    cleanupDrag();
    if (toIndex != null && Number.isInteger(toIndex)) {
      if (toIndex !== fromIndex) data.actions?.onMoveSlot?.(fromIndex, toIndex);
      selectedSlotIndex = toIndex;
    }
    rerender();
  }

  function slotAtPoint(x, y) {
    const hit = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null;
    const slot = hit?.closest?.('.backpack-slot');
    return slot && sheet.contains(slot) ? slot : null;
  }

  let highlighted = null;
  function setDropHighlight(slot) {
    if (highlighted === slot) return;
    if (highlighted) {
      highlighted.style.outline = '';
      highlighted.removeAttribute('data-drop-target');
    }
    highlighted = slot && slot !== drag?.source ? slot : null;
    if (highlighted) {
      highlighted.style.outline = '2px solid #e8c84a';
      highlighted.style.outlineOffset = '1px';
      highlighted.setAttribute('data-drop-target', 'true');
    }
  }

  function startGhost(slotIndex) {
    if (ghost || !data.inventory?.slots?.[slotIndex]) return;
    const slot = data.inventory.slots[slotIndex];
    ghost = document.createElement('div');
    ghost.className = 'backpack-drag-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.position = 'fixed';
    ghost.style.left = '0px';
    ghost.style.top = '0px';
    ghost.style.width = '40px';
    ghost.style.height = '40px';
    ghost.style.borderRadius = '10px';
    ghost.style.background = CATEGORY_TINTS[slot.category] ?? 'rgba(247,242,234,0.1)';
    ghost.style.border = '1px solid rgba(232,200,74,0.7)';
    ghost.style.display = 'flex';
    ghost.style.alignItems = 'center';
    ghost.style.justifyContent = 'center';
    ghost.style.zIndex = '1000';
    // The ghost sits under the finger; it must not be the hit-test target.
    ghost.style.pointerEvents = 'none';
    ghost.textContent = slot.itemDef?.icon ?? '📦';
    document.body.appendChild(ghost);
  }

  function moveGhost(x, y) {
    if (!ghost) return;
    ghost.style.left = `${x - 20}px`;
    ghost.style.top = `${y - 20}px`;
  }

  sheet.addEventListener('keydown', (event) => {
    if (drag && event.key === 'Escape') {
      cleanupDrag();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (activeTab !== 'inventory') return;
    const total = data.inventory?.slots?.length ?? 0;
    if (!total) return;
    const cols = 5;
    if (event.key === 'ArrowRight') {
      selectedSlotIndex = Math.min(total - 1, selectedSlotIndex + 1);
      event.preventDefault();
      rerender();
    } else if (event.key === 'ArrowLeft') {
      selectedSlotIndex = Math.max(0, selectedSlotIndex - 1);
      event.preventDefault();
      rerender();
    } else if (event.key === 'ArrowDown') {
      selectedSlotIndex = Math.min(total - 1, selectedSlotIndex + cols);
      event.preventDefault();
      rerender();
    } else if (event.key === 'ArrowUp') {
      selectedSlotIndex = Math.max(0, selectedSlotIndex - cols);
      event.preventDefault();
      rerender();
    } else if (event.key === 'Enter' && event.target === sheet) {
      // Focused buttons own Enter, including tabs, Close, Use, and Drop.
      data.actions?.onUseItem?.(selectedSlotIndex);
      event.preventDefault();
      rerender();
    }
  });

  container.innerHTML = '';
  container.appendChild(sheet);
  rerender();
  return {
    element: sheet,
    getActiveTab: () => activeTab,
    setActiveTab(tabId) {
      if (!TAB_ORDER.includes(tabId) || tabId === activeTab) return;
      activeTab = tabId;
      rerender();
    },
  };
}
