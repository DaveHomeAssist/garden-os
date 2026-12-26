/**
 * Reusable live UI testing harness overlay for Story Mode.
 *
 * Any test suite can register via `harness.registerSuite(suite)` with:
 * - `id`, `title`, `description`
 * - `actions`: quick buttons (e.g. jump to zone, reset)
 * - `presets`: one-click preset pills
 * - `controls`: declarative live controls (`range`, `select`, `toggle`)
 * - `telemetry(ctx)`: live key/value readout polled while open
 * - `steps`: guided test checklist with Pass / Flag / Note per step
 *
 * Copies a clean Markdown report of current control values, telemetry,
 * checklist verdicts, and notes to the clipboard.
 */

const STYLE_ID = 'gos-test-harness-style';

function getDebugFlags(search = '') {
  const params = new URLSearchParams(search);
  const flags = new Set();
  for (const value of params.getAll('debug')) {
    for (const part of value.split(',')) {
      const normalized = part.trim().toLowerCase();
      if (normalized) flags.add(normalized);
    }
  }
  if (params.get('test') === '1' || params.get('harness') === '1') {
    flags.add('harness');
  }
  return flags;
}

export function isTestHarnessEnabled(
  search = typeof window !== 'undefined' ? window.location.search : '',
  isDev = Boolean(import.meta.env?.DEV),
) {
  const flags = getDebugFlags(search);
  if (flags.has('noharness') || flags.has('notest')) return false;
  return isDev || flags.has('harness') || flags.has('test');
}

function injectStyles(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .gos-th-pill {
      position: fixed;
      left: 12px;
      bottom: 12px;
      z-index: 10000;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 999px;
      border: 1px solid rgba(232, 200, 74, 0.45);
      background: rgba(19, 13, 9, 0.92);
      color: #f7f2ea;
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 11px;
      letter-spacing: 0.04em;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
      backdrop-filter: blur(10px);
    }
    .gos-th-pill:hover {
      border-color: #e8c84a;
      color: #e8c84a;
    }
    .gos-th-panel {
      position: fixed;
      top: 12px;
      right: 12px;
      z-index: 10000;
      width: 344px;
      max-width: calc(100vw - 24px);
      max-height: calc(100vh - 24px);
      display: flex;
      flex-direction: column;
      border-radius: 12px;
      border: 1px solid rgba(232, 200, 74, 0.34);
      background: rgba(19, 13, 9, 0.94);
      color: rgba(247, 242, 234, 0.94);
      font-family: 'DM Sans', system-ui, sans-serif;
      font-size: 12px;
      line-height: 1.4;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.48);
      backdrop-filter: blur(12px);
      overflow: hidden;
    }
    .gos-th-panel[hidden], .gos-th-pill[hidden] {
      display: none !important;
    }
    .gos-th-header {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 9px 10px;
      border-bottom: 1px solid rgba(232, 200, 74, 0.2);
      background: rgba(92, 61, 30, 0.38);
    }
    .gos-th-badge {
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #e8c84a;
      white-space: nowrap;
    }
    .gos-th-select {
      flex: 1;
      min-width: 0;
      padding: 4px 6px;
      border-radius: 6px;
      border: 1px solid rgba(232, 200, 74, 0.28);
      background: rgba(12, 8, 5, 0.85);
      color: #f7f2ea;
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 11px;
    }
    .gos-th-icon-btn {
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid rgba(247, 242, 234, 0.2);
      background: rgba(247, 242, 234, 0.06);
      color: #f7f2ea;
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
    }
    .gos-th-icon-btn:hover {
      border-color: #e8c84a;
      color: #e8c84a;
    }
    .gos-th-body {
      overflow-y: auto;
      padding: 10px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .gos-th-desc {
      margin: 0;
      color: rgba(247, 242, 234, 0.72);
      font-size: 11.5px;
    }
    .gos-th-section-title {
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: rgba(232, 200, 74, 0.86);
      margin: 0 0 6px;
    }
    .gos-th-row {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .gos-th-btn {
      padding: 4px 9px;
      border-radius: 999px;
      border: 1px solid rgba(247, 242, 234, 0.22);
      background: rgba(247, 242, 234, 0.07);
      color: #f7f2ea;
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 11px;
      cursor: pointer;
    }
    .gos-th-btn:hover {
      border-color: rgba(232, 200, 74, 0.75);
    }
    .gos-th-btn[data-active="true"] {
      border-color: #e8c84a;
      background: rgba(232, 200, 74, 0.2);
      color: #e8c84a;
    }
    .gos-th-telemetry {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 8px;
      padding: 7px 9px;
      border-radius: 8px;
      border: 1px solid rgba(247, 242, 234, 0.12);
      background: rgba(0, 0, 0, 0.32);
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 10.5px;
    }
    .gos-th-tel-item {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      overflow: hidden;
    }
    .gos-th-tel-k {
      color: rgba(247, 242, 234, 0.56);
    }
    .gos-th-tel-v {
      color: #f7f2ea;
      text-overflow: ellipsis;
      overflow: hidden;
      white-space: nowrap;
    }
    .gos-th-controls {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .gos-th-control {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .gos-th-control-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 11.5px;
    }
    .gos-th-control-val {
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 11px;
      color: #e8c84a;
    }
    .gos-th-control input[type="range"] {
      width: 100%;
      accent-color: #e8c84a;
      cursor: pointer;
    }
    .gos-th-control-inline {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .gos-th-steps {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .gos-th-step {
      padding: 7px 8px;
      border-radius: 8px;
      border: 1px solid rgba(247, 242, 234, 0.12);
      background: rgba(255, 255, 255, 0.03);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .gos-th-step[data-status="pass"] {
      border-color: rgba(90, 171, 107, 0.55);
      background: rgba(61, 122, 79, 0.15);
    }
    .gos-th-step[data-status="flag"] {
      border-color: rgba(232, 130, 74, 0.65);
      background: rgba(180, 72, 36, 0.16);
    }
    .gos-th-step-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
    }
    .gos-th-step-label {
      font-weight: 500;
      font-size: 11.5px;
    }
    .gos-th-step-hint {
      font-size: 10.5px;
      color: rgba(247, 242, 234, 0.64);
    }
    .gos-th-step-actions {
      display: flex;
      gap: 4px;
      flex-shrink: 0;
    }
    .gos-th-mark {
      padding: 2px 7px;
      border-radius: 6px;
      border: 1px solid rgba(247, 242, 234, 0.2);
      background: transparent;
      color: rgba(247, 242, 234, 0.78);
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 10.5px;
      cursor: pointer;
    }
    .gos-th-mark[data-active="pass"] {
      border-color: #5aab6b;
      background: rgba(90, 171, 107, 0.25);
      color: #a9f0b7;
    }
    .gos-th-mark[data-active="flag"] {
      border-color: #e8824a;
      background: rgba(232, 130, 74, 0.25);
      color: #ffc29e;
    }
    .gos-th-note {
      width: 100%;
      box-sizing: border-box;
      padding: 4px 7px;
      border-radius: 6px;
      border: 1px solid rgba(247, 242, 234, 0.15);
      background: rgba(0, 0, 0, 0.35);
      color: #f7f2ea;
      font-family: inherit;
      font-size: 11px;
    }
    .gos-th-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-top: 1px solid rgba(232, 200, 74, 0.2);
      background: rgba(12, 8, 5, 0.7);
    }
    .gos-th-status {
      font-family: 'DM Mono', ui-monospace, monospace;
      font-size: 10.5px;
      color: rgba(247, 242, 234, 0.68);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `;
  doc.head.appendChild(style);
}

function stopGameInputLeak(el) {
  const stop = (e) => { e.stopPropagation(); };
  for (const evt of ['keydown', 'keyup', 'keypress', 'pointerdown', 'mousedown', 'wheel']) {
    el.addEventListener(evt, stop);
  }
}

export function createTestHarness({
  context = {},
  mount = typeof document !== 'undefined' ? document.body : null,
  initiallyOpen = false,
  suites = [],
} = {}) {
  const registry = new Map();
  const suiteState = new Map(); // suiteId -> { activePreset, verdicts: { [stepId]: 'pass'|'flag'|'' }, notes: { [stepId]: string }, summaryNote: string }
  let activeSuiteId = null;
  let isOpen = Boolean(initiallyOpen);
  let telemetryTimer = null;

  function ensureState(suiteId) {
    if (!suiteState.has(suiteId)) {
      suiteState.set(suiteId, {
        activePreset: null,
        verdicts: {},
        notes: {},
        summaryNote: '',
      });
    }
    return suiteState.get(suiteId);
  }

  if (!mount || typeof document === 'undefined') {
    const api = {
      registerSuite(suite) {
        if (!suite?.id) return api;
        registry.set(suite.id, suite);
        ensureState(suite.id);
        if (!activeSuiteId) activeSuiteId = suite.id;
        return api;
      },
      selectSuite(id) { if (registry.has(id)) activeSuiteId = id; },
      open() { isOpen = true; },
      close() { isOpen = false; },
      toggle() { isOpen = !isOpen; },
      isOpen: () => isOpen,
      getActiveSuite: () => registry.get(activeSuiteId) ?? null,
      getReport,
      formatMarkdownReport,
      dispose() {},
    };
    suites.forEach((s) => api.registerSuite(s));
    return api;
  }

  const doc = mount.ownerDocument ?? document;
  injectStyles(doc);

  const pill = doc.createElement('button');
  pill.type = 'button';
  pill.className = 'gos-th-pill';
  pill.setAttribute('data-test-harness-pill', 'true');
  pill.title = 'Open Test Lab overlay (Shift+Alt+T)';
  pill.textContent = 'Test Lab';
  stopGameInputLeak(pill);

  const panel = doc.createElement('aside');
  panel.className = 'gos-th-panel';
  panel.setAttribute('data-test-harness-panel', 'true');
  panel.setAttribute('aria-label', 'Garden OS Test Lab');
  stopGameInputLeak(panel);

  panel.innerHTML = `
    <div class="gos-th-header">
      <span class="gos-th-badge">Test Lab</span>
      <select class="gos-th-select" data-th-suite-select aria-label="Test suite"></select>
      <button type="button" class="gos-th-icon-btn" data-th-min title="Minimize (Shift+Alt+T)">—</button>
    </div>
    <div class="gos-th-body" data-th-body></div>
    <div class="gos-th-footer">
      <span class="gos-th-status" data-th-status>Shift+Alt+T to toggle</span>
      <button type="button" class="gos-th-icon-btn" data-th-copy>Copy Report</button>
    </div>
  `;

  mount.appendChild(pill);
  mount.appendChild(panel);

  const selectEl = panel.querySelector('[data-th-suite-select]');
  const bodyEl = panel.querySelector('[data-th-body]');
  const statusEl = panel.querySelector('[data-th-status]');
  const copyBtn = panel.querySelector('[data-th-copy]');
  const minBtn = panel.querySelector('[data-th-min]');

  let telemetryContainer = null;
  let controlUpdaters = [];

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  function syncVisibility() {
    panel.hidden = !isOpen;
    pill.hidden = isOpen;
    if (isOpen) {
      startTelemetry();
      refreshControls();
      renderTelemetry();
    } else {
      stopTelemetry();
    }
  }

  function renderTelemetry() {
    if (!telemetryContainer || !activeSuiteId) return;
    const suite = registry.get(activeSuiteId);
    if (!suite?.telemetry) return;
    let data = {};
    try {
      data = suite.telemetry(context) ?? {};
    } catch {
      data = {};
    }
    telemetryContainer.innerHTML = '';
    for (const [k, v] of Object.entries(data)) {
      const item = doc.createElement('div');
      item.className = 'gos-th-tel-item';
      const kEl = doc.createElement('span');
      kEl.className = 'gos-th-tel-k';
      kEl.textContent = k;
      const vEl = doc.createElement('span');
      vEl.className = 'gos-th-tel-v';
      vEl.textContent = String(v ?? '--');
      item.append(kEl, vEl);
      telemetryContainer.appendChild(item);
    }
  }

  function startTelemetry() {
    if (telemetryTimer) return;
    telemetryTimer = window.setInterval(renderTelemetry, 200);
  }

  function stopTelemetry() {
    if (!telemetryTimer) return;
    window.clearInterval(telemetryTimer);
    telemetryTimer = null;
  }

  function refreshControls() {
    controlUpdaters.forEach((fn) => fn());
  }

  function renderSuiteSelect() {
    selectEl.innerHTML = '';
    for (const suite of registry.values()) {
      const opt = doc.createElement('option');
      opt.value = suite.id;
      opt.textContent = suite.title;
      opt.selected = suite.id === activeSuiteId;
      selectEl.appendChild(opt);
    }
  }

  function renderActiveSuite() {
    bodyEl.innerHTML = '';
    telemetryContainer = null;
    controlUpdaters = [];
    const suite = registry.get(activeSuiteId);
    if (!suite) {
      const empty = doc.createElement('p');
      empty.className = 'gos-th-desc';
      empty.textContent = 'No test suites registered.';
      bodyEl.appendChild(empty);
      return;
    }
    const st = ensureState(suite.id);

    if (suite.description) {
      const p = doc.createElement('p');
      p.className = 'gos-th-desc';
      p.textContent = suite.description;
      bodyEl.appendChild(p);
    }

    // Quick actions
    if (suite.actions?.length) {
      const sec = doc.createElement('div');
      sec.innerHTML = '<div class="gos-th-section-title">Quick Actions</div>';
      const row = doc.createElement('div');
      row.className = 'gos-th-row';
      suite.actions.forEach((action) => {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'gos-th-btn';
        btn.textContent = action.label;
        btn.addEventListener('click', () => {
          Promise.resolve(action.run(context, harness)).then(() => {
            refreshControls();
            renderTelemetry();
            setStatus(`Ran: ${action.label}`);
          }).catch((err) => {
            setStatus(`Error: ${err?.message ?? err}`);
          });
        });
        row.appendChild(btn);
      });
      sec.appendChild(row);
      bodyEl.appendChild(sec);
    }

    // Presets
    if (suite.presets?.length) {
      const sec = doc.createElement('div');
      sec.innerHTML = '<div class="gos-th-section-title">Presets</div>';
      const row = doc.createElement('div');
      row.className = 'gos-th-row';
      const presetBtns = [];
      suite.presets.forEach((preset) => {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'gos-th-btn';
        btn.textContent = preset.label;
        if (preset.hint) btn.title = preset.hint;
        btn.dataset.active = String(st.activePreset === preset.id);
        btn.addEventListener('click', () => {
          st.activePreset = preset.id;
          preset.apply(context, harness);
          presetBtns.forEach((b) => { b.dataset.active = String(b === btn); });
          refreshControls();
          renderTelemetry();
          setStatus(`Preset: ${preset.label}`);
        });
        presetBtns.push(btn);
        row.appendChild(btn);
      });
      sec.appendChild(row);
      bodyEl.appendChild(sec);
    }

    // Telemetry
    if (suite.telemetry) {
      const sec = doc.createElement('div');
      sec.innerHTML = '<div class="gos-th-section-title">Live Telemetry</div>';
      telemetryContainer = doc.createElement('div');
      telemetryContainer.className = 'gos-th-telemetry';
      sec.appendChild(telemetryContainer);
      bodyEl.appendChild(sec);
      renderTelemetry();
    }

    // Live Controls
    if (suite.controls?.length) {
      const sec = doc.createElement('div');
      sec.innerHTML = '<div class="gos-th-section-title">Live Controls</div>';
      const list = doc.createElement('div');
      list.className = 'gos-th-controls';

      suite.controls.forEach((ctrl) => {
        const wrap = doc.createElement('div');
        wrap.className = 'gos-th-control';

        if (ctrl.type === 'range') {
          const top = doc.createElement('div');
          top.className = 'gos-th-control-top';
          const lbl = doc.createElement('span');
          lbl.textContent = ctrl.label;
          const valEl = doc.createElement('span');
          valEl.className = 'gos-th-control-val';
          top.append(lbl, valEl);

          const input = doc.createElement('input');
          input.type = 'range';
          input.min = String(ctrl.min ?? 0);
          input.max = String(ctrl.max ?? 100);
          input.step = String(ctrl.step ?? 1);

          const fmt = (v) => (ctrl.format ? ctrl.format(v) : `${v}${ctrl.unit ?? ''}`);
          const sync = () => {
            const v = ctrl.get(context);
            if (v !== undefined && v !== null) {
              input.value = String(v);
              valEl.textContent = fmt(v);
            } else {
              valEl.textContent = '--';
            }
          };
          input.addEventListener('input', () => {
            const num = Number(input.value);
            st.activePreset = null;
            ctrl.set(num, context);
            valEl.textContent = fmt(num);
            renderTelemetry();
          });
          controlUpdaters.push(sync);
          sync();
          wrap.append(top, input);
        } else if (ctrl.type === 'select') {
          const row = doc.createElement('div');
          row.className = 'gos-th-control-inline';
          const lbl = doc.createElement('span');
          lbl.textContent = ctrl.label;
          const sel = doc.createElement('select');
          sel.className = 'gos-th-select';
          sel.style.flex = '0 1 170px';
          (ctrl.options ?? []).forEach((o) => {
            const opt = doc.createElement('option');
            opt.value = typeof o === 'string' ? o : o.value;
            opt.textContent = typeof o === 'string' ? o : o.label;
            sel.appendChild(opt);
          });
          const sync = () => {
            const v = ctrl.get(context);
            if (v !== undefined && v !== null) sel.value = String(v);
          };
          sel.addEventListener('change', () => {
            st.activePreset = null;
            ctrl.set(sel.value, context);
            refreshControls();
            renderTelemetry();
            setStatus(`${ctrl.label}: ${sel.value}`);
          });
          controlUpdaters.push(sync);
          sync();
          row.append(lbl, sel);
          wrap.appendChild(row);
        } else if (ctrl.type === 'toggle') {
          const row = doc.createElement('label');
          row.className = 'gos-th-control-inline';
          row.style.cursor = 'pointer';
          const lbl = doc.createElement('span');
          lbl.textContent = ctrl.label;
          const cb = doc.createElement('input');
          cb.type = 'checkbox';
          cb.style.accentColor = '#e8c84a';
          const sync = () => {
            cb.checked = Boolean(ctrl.get(context));
          };
          cb.addEventListener('change', () => {
            st.activePreset = null;
            ctrl.set(cb.checked, context);
            renderTelemetry();
          });
          controlUpdaters.push(sync);
          sync();
          row.append(lbl, cb);
          wrap.appendChild(row);
        }
        list.appendChild(wrap);
      });

      sec.appendChild(list);
      bodyEl.appendChild(sec);
    }

    // Guided checklist
    if (suite.steps?.length) {
      const sec = doc.createElement('div');
      sec.innerHTML = '<div class="gos-th-section-title">Guided Checklist</div>';
      const list = doc.createElement('div');
      list.className = 'gos-th-steps';

      suite.steps.forEach((step, idx) => {
        const card = doc.createElement('div');
        card.className = 'gos-th-step';
        card.dataset.status = st.verdicts[step.id] ?? '';

        const head = doc.createElement('div');
        head.className = 'gos-th-step-head';
        const textWrap = doc.createElement('div');
        const lbl = doc.createElement('div');
        lbl.className = 'gos-th-step-label';
        lbl.textContent = `${idx + 1}. ${step.label}`;
        textWrap.appendChild(lbl);
        if (step.hint) {
          const hint = doc.createElement('div');
          hint.className = 'gos-th-step-hint';
          hint.textContent = step.hint;
          textWrap.appendChild(hint);
        }

        const actions = doc.createElement('div');
        actions.className = 'gos-th-step-actions';
        const passBtn = doc.createElement('button');
        passBtn.type = 'button';
        passBtn.className = 'gos-th-mark';
        passBtn.textContent = '✓';
        passBtn.title = 'Mark Good';
        const flagBtn = doc.createElement('button');
        flagBtn.type = 'button';
        flagBtn.className = 'gos-th-mark';
        flagBtn.textContent = '!';
        flagBtn.title = 'Flag Issue';

        const syncMarks = () => {
          const v = st.verdicts[step.id] ?? '';
          card.dataset.status = v;
          passBtn.dataset.active = v === 'pass' ? 'pass' : '';
          flagBtn.dataset.active = v === 'flag' ? 'flag' : '';
        };
        passBtn.addEventListener('click', () => {
          st.verdicts[step.id] = st.verdicts[step.id] === 'pass' ? '' : 'pass';
          syncMarks();
        });
        flagBtn.addEventListener('click', () => {
          st.verdicts[step.id] = st.verdicts[step.id] === 'flag' ? '' : 'flag';
          syncMarks();
        });
        syncMarks();
        actions.append(passBtn, flagBtn);
        head.append(textWrap, actions);

        const note = doc.createElement('input');
        note.type = 'text';
        note.className = 'gos-th-note';
        note.placeholder = 'Quick note (optional)...';
        note.value = st.notes[step.id] ?? '';
        note.addEventListener('input', () => { st.notes[step.id] = note.value; });

        card.append(head, note);
        list.appendChild(card);
      });

      const overall = doc.createElement('input');
      overall.type = 'text';
      overall.className = 'gos-th-note';
      overall.placeholder = 'Overall verdict / next tweak...';
      overall.value = st.summaryNote ?? '';
      overall.addEventListener('input', () => { st.summaryNote = overall.value; });
      list.appendChild(overall);

      sec.appendChild(list);
      bodyEl.appendChild(sec);
    }
  }

  function getReport(suiteId = activeSuiteId) {
    const suite = registry.get(suiteId);
    if (!suite) return null;
    const st = ensureState(suite.id);
    const controls = {};
    (suite.controls ?? []).forEach((c) => {
      controls[c.id] = c.get(context);
    });
    const telemetry = suite.telemetry ? (suite.telemetry(context) ?? {}) : {};
    const steps = (suite.steps ?? []).map((step) => ({
      id: step.id,
      label: step.label,
      verdict: st.verdicts[step.id] || 'untested',
      note: st.notes[step.id] || '',
    }));
    return {
      suiteId: suite.id,
      title: suite.title,
      preset: st.activePreset,
      controls,
      telemetry,
      steps,
      summaryNote: st.summaryNote || '',
    };
  }

  function formatMarkdownReport(suiteId = activeSuiteId) {
    const rep = getReport(suiteId);
    if (!rep) return '';
    const lines = [
      `## Test Lab Report — ${rep.title}`,
      rep.preset ? `- **Preset**: \`${rep.preset}\`` : '- **Preset**: custom',
      `- **Controls**: ${Object.entries(rep.controls).map(([k, v]) => `\`${k}=${v}\``).join(', ') || 'none'}`,
      `- **Telemetry**: ${Object.entries(rep.telemetry).map(([k, v]) => `\`${k}=${v}\``).join(', ') || 'none'}`,
      '',
      '### Checklist',
      ...rep.steps.map((s) => {
        const icon = s.verdict === 'pass' ? '[x]' : s.verdict === 'flag' ? '[!]' : '[ ]';
        const note = s.note ? ` — ${s.note}` : '';
        return `- ${icon} ${s.label}${note}`;
      }),
    ];
    if (rep.summaryNote) {
      lines.push('', `**Notes**: ${rep.summaryNote}`);
    }
    return lines.join('\n');
  }

  selectEl.addEventListener('change', () => {
    harness.selectSuite(selectEl.value);
  });
  pill.addEventListener('click', () => harness.open());
  minBtn.addEventListener('click', () => harness.close());
  copyBtn.addEventListener('click', async () => {
    const md = formatMarkdownReport();
    try {
      await navigator.clipboard?.writeText?.(md);
      setStatus('Copied report to clipboard!');
    } catch {
      setStatus('Report logged to console');
      console.log(md);
    }
  });

  const onKeyDown = (e) => {
    if (e.shiftKey && e.altKey && e.code === 'KeyT') {
      e.preventDefault();
      harness.toggle();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const harness = {
    registerSuite(suite) {
      if (!suite?.id) return harness;
      registry.set(suite.id, suite);
      ensureState(suite.id);
      if (!activeSuiteId) activeSuiteId = suite.id;
      renderSuiteSelect();
      if (activeSuiteId === suite.id) renderActiveSuite();
      return harness;
    },
    selectSuite(id) {
      if (!registry.has(id)) return;
      const prev = registry.get(activeSuiteId);
      prev?.teardown?.(context, harness);
      activeSuiteId = id;
      const next = registry.get(activeSuiteId);
      next?.setup?.(context, harness);
      renderSuiteSelect();
      renderActiveSuite();
    },
    open() { isOpen = true; syncVisibility(); },
    close() { isOpen = false; syncVisibility(); },
    toggle() { isOpen = !isOpen; syncVisibility(); },
    isOpen: () => isOpen,
    getActiveSuite: () => registry.get(activeSuiteId) ?? null,
    getReport,
    formatMarkdownReport,
    refresh() { refreshControls(); renderTelemetry(); },
    dispose() {
      stopTelemetry();
      window.removeEventListener('keydown', onKeyDown);
      pill.remove();
      panel.remove();
    },
  };

  suites.forEach((s) => harness.registerSuite(s));
  syncVisibility();
  return harness;
}
