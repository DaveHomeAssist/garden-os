/**
 * Village hooks — glue between the village trigger router and the existing
 * Free Play UI (shop panel, tool HUD, garden screen) plus the new compost
 * panel. Story and Free Play both wire it: the Village is the town.
 * ui-binder wires this through village-session.js, which binds the live
 * village zone (3D BOT's engine, #78) via createVillageEngineFacade().
 *
 * Keys: only E activates a village trigger, and only while one is active, so
 * Enter / Space keep reaching select_cell, cutscene_next and advance.
 */
import { createVillageTriggerAdapter } from '../game/village/village-trigger-adapter.js';
import { createVillageTriggerRouter } from '../game/village/village-trigger-router.js';
import { Actions } from '../game/store.js';
import { createCompostPanel } from './compost-panel.js';
import { createShopPanel } from './shop-panel.js';
import { showNeighbourPlotSheet } from './freeplay-goals-panel.js';
import { describeNeighbourPlot } from '../game/village/village-residents.js';

// Top-right under the HUD bar: clear of the pause button (top-left), the
// season card, the crop counter and the bottom tool / phase controls. z-index
// 40 sits above the HUD (≤35) and below the pause overlay (50) and sheets (200).
export function createBackToVillageButton(container, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'village-back-button';
  button.id = 'village-back';
  // "Back to " drops on the narrowest phones (village-overlays.css) so the
  // button clears the season calendar at 320px; the name stays the same.
  button.innerHTML = '<span aria-hidden="true">←</span> <span class="village-back-button__lead">Back to </span>village';
  button.setAttribute('aria-label', 'Back to village (Esc)');
  button.style.cssText = `
    position:fixed;top:var(--hud-back-top, calc(88px + env(safe-area-inset-top, 0px)));right:calc(12px + env(safe-area-inset-right, 0px));z-index:40;
    min-height:44px;border:1px solid rgba(247,242,234,0.12);border-radius:999px;padding:8px 14px;
    font-family:'DM Mono',monospace;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;
    background:#3a2516;color:#f7f2ea;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,0.4);
  `;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    onClick?.();
  });
  container.appendChild(button);
  return button;
}

function createVillagePrompt(container, onActivate) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'interaction-prompt village-prompt';
  button.id = 'village-prompt';
  button.hidden = true;
  // The shared .interaction-prompt style anchors at a projected world point
  // (left/top). The village prompt has no world anchor, so pin it bottom-centre
  // above the tool row and the touch stick (clears both on a 390x844 phone).
  button.style.cssText = `
    position:fixed;left:50%;top:auto;bottom:calc(27vh + 40px + env(safe-area-inset-bottom, 0px));
    transform:translateX(-50%);z-index:36;max-width:calc(100vw - 24px);
  `;
  const hint = document.createElement('span');
  hint.className = 'interaction-prompt__hint';
  hint.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'interaction-prompt__label';
  button.append(hint, label);
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onActivate();
  });
  container.appendChild(button);
  const detachPassThrough = passPromptTapsThroughHud(button, container);
  return {
    element: button,
    show(text) {
      const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
      hint.textContent = coarse ? 'Tap' : 'E';
      label.textContent = text;
      // The visible label is the name (the Tap / E chip is decorative), so
      // voice control users can say what they see (WCAG 2.5.3).
      button.removeAttribute('aria-label');
      button.hidden = false;
      button.classList.add('is-visible');
    },
    hide() {
      button.hidden = true;
      button.classList.remove('is-visible');
    },
    dispose() {
      detachPassThrough();
      button.remove();
    },
  };
}

/**
 * The village prompt card passes taps through (pointer-events: none), but the
 * pass-through lands on whatever HUD sits under the card. On a portrait phone
 * with the Move stick the card is shifted right (phone-controls.css) and its
 * right part lies over the minimap, so a tap on the card would hit the map
 * instead of the ground behind the card. While the card is visible, a pointer
 * gesture that starts on the card body but lands on another element is handed
 * to the scene canvas at the same point, as if the card were not there. Taps on the Tap / E chip
 * and taps that already reach the canvas are untouched.
 */
export function passPromptTapsThroughHud(button, container, doc = globalThis.document) {
  if (!doc?.addEventListener || !button?.getBoundingClientRect) return () => {};
  const sceneCanvas = () => [...(container?.querySelectorAll?.('canvas') ?? [])]
    .find((c) => !c.closest?.('.hud-minimap, #hud-minimap') && !c.classList?.contains('hud-minimap__canvas')) ?? null;
  const overCardBody = (ev) => {
    if (button.hidden || !button.classList?.contains('is-visible')) return false;
    if (ev.target?.closest?.('#village-prompt .interaction-prompt__hint')) return false;
    const r = button.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
  };
  const forwarded = new Set();
  let active = null; // { id, canvas } while a forwarded gesture is down
  const hand = (type, ev, canvas) => {
    const Ctor = globalThis.PointerEvent ?? globalThis.MouseEvent;
    const copy = new Ctor(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: ev.clientX,
      clientY: ev.clientY,
      button: ev.button ?? 0,
      buttons: ev.buttons ?? (type === 'pointerup' ? 0 : 1),
      pointerId: ev.pointerId ?? 1,
      pointerType: ev.pointerType ?? 'mouse',
      isPrimary: ev.isPrimary ?? true,
    });
    forwarded.add(copy);
    try { canvas.dispatchEvent(copy); } finally { forwarded.delete(copy); }
  };
  const swallow = (ev) => {
    ev.preventDefault?.();
    ev.stopPropagation();
    ev.stopImmediatePropagation?.();
  };
  const onDown = (ev) => {
    if (forwarded.has(ev) || ev.button > 0) return;
    active = null;
    if (!overCardBody(ev)) return;
    const canvas = sceneCanvas();
    if (!canvas || ev.target === canvas || canvas.contains?.(ev.target)) return;
    swallow(ev);
    active = { id: ev.pointerId ?? 1, canvas };
    hand('pointerdown', ev, canvas);
  };
  const onMove = (ev) => {
    if (forwarded.has(ev) || !active || (ev.pointerId ?? 1) !== active.id) return;
    swallow(ev);
    hand('pointermove', ev, active.canvas);
  };
  const onUp = (ev) => {
    if (forwarded.has(ev) || !active || (ev.pointerId ?? 1) !== active.id) return;
    swallow(ev);
    const { canvas } = active;
    active = null;
    hand('pointerup', ev, canvas);
  };
  const onCancel = (ev) => {
    if (forwarded.has(ev) || !active || (ev.pointerId ?? 1) !== active.id) return;
    const { canvas } = active;
    active = null;
    hand('pointercancel', ev, canvas);
  };
  const onClick = (ev) => {
    if (forwarded.has(ev) || !overCardBody(ev)) return;
    const canvas = sceneCanvas();
    if (!canvas || ev.target === canvas || canvas.contains?.(ev.target)) return;
    // The click that follows a forwarded tap must not reach the HUD under the card.
    swallow(ev);
  };
  const opts = { capture: true };
  doc.addEventListener('pointerdown', onDown, opts);
  doc.addEventListener('pointermove', onMove, opts);
  doc.addEventListener('pointerup', onUp, opts);
  doc.addEventListener('pointercancel', onCancel, opts);
  doc.addEventListener('click', onClick, opts);
  return () => {
    doc.removeEventListener('pointerdown', onDown, opts);
    doc.removeEventListener('pointermove', onMove, opts);
    doc.removeEventListener('pointerup', onUp, opts);
    doc.removeEventListener('pointercancel', onCancel, opts);
    doc.removeEventListener('click', onClick, opts);
  };
}

/**
 * Build the router's ui ports from existing Free Play pieces.
 * deps: { container, store, inventory, craftingSystem, toolHUD?, shopPanel?,
 *         compostPanel?, setMovementEnabled, enterGardenScreen, exitGardenScreen,
 *         showToast?, activate }
 */
export function createVillageUiPorts(deps) {
  const {
    container, store, inventory, craftingSystem, toolHUD = null,
    setMovementEnabled = () => {}, enterGardenScreen = () => {}, exitGardenScreen = () => {},
    showToast = () => {}, activate = () => {},
  } = deps;
  const shopPanel = deps.shopPanel ?? createShopPanel(container);
  const compostPanel = deps.compostPanel ?? createCompostPanel(container);
  const prompt = createVillagePrompt(container, () => activate());
  let backButton = null;

  return {
    shopPanel,
    compostPanel,
    showPrompt: ({ label }) => prompt.show(label),
    hidePrompt: () => prompt.hide(),
    setMovementEnabled,
    openShop: ({ tab = 'seeds', seedsOnly = false, onClose }) => {
      shopPanel.open({
        name: seedsOnly ? 'Seed box' : 'Seed stand',
        tab,
        tabs: seedsOnly ? ['seeds'] : undefined,
        onClose,
      }, store);
    },
    openTools: ({ onClose }) => {
      toolHUD?.setVisible(true);
      shopPanel.open({
        name: 'Tool shed',
        tab: 'tools',
        tabs: ['tools'],
        onClose: () => {
          toolHUD?.setVisible(false);
          onClose?.();
        },
      }, store);
    },
    openCompost: ({ onClose }) => {
      compostPanel.open({
        craftingSystem,
        inventory,
        onClose,
        onDeposit: (result) => { if (result.made > 0) showToast(result.message, 1800, 'success'); },
      });
    },
    enterPlot: ({ onExit, restored = false }) => {
      enterGardenScreen({ restored });
      backButton?.remove();
      backButton = createBackToVillageButton(container, onExit);
    },
    exitPlot: ({ pose = null } = {}) => {
      backButton?.remove();
      backButton = null;
      exitGardenScreen({ pose });
    },
    leftPlot: () => {
      backButton?.remove();
      backButton = null;
    },
    ensureBackButton: ({ onExit } = {}) => {
      if (backButton?.isConnected) return;
      backButton?.remove();
      backButton = createBackToVillageButton(container, onExit);
    },
    toast: (message) => showToast(message),
    describeNeighbourPlot: (plotId) => {
      const campaign = store.getState()?.campaign ?? {};
      return describeNeighbourPlot(plotId, {
        season: campaign.currentSeason ?? 'spring',
        seasonIndex: campaign.freePlaySeasonIndex ?? 0,
        snapshots: campaign.freePlay?.plotSnapshots,
      });
    },
    inspectNeighbourPlot: ({ visit, onClose }) => {
      showNeighbourPlotSheet(container, visit, onClose);
    },
    dispose() {
      prompt.dispose();
      backButton?.remove();
      shopPanel.dispose?.();
      compostPanel.dispose?.();
    },
  };
}

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
}

/**
 * Wire everything: engine -> adapter -> router -> existing UI. Returns
 * { router, ports, dispose }. Returns null without an engine.
 */
export function attachVillageHooks({
  engine, store, keyTarget = globalThis.document, placements = [], initialVillage, escapeExitsPlot = true, ...deps
}) {
  if (!engine) return null;
  const adapter = createVillageTriggerAdapter(engine);
  let router = null;
  const ports = createVillageUiPorts({ ...deps, store, activate: () => router?.activate() });
  router = createVillageTriggerRouter({
    adapter,
    ui: ports,
    initialVillage: initialVillage ?? store.getState().campaign.village,
    saveVillage: (village) => store.dispatch({ type: Actions.SET_VILLAGE_STATE, payload: village }),
  });
  router.registerFromPlacements(placements);

  const onKeyDown = (event) => {
    if (isTypingTarget(event.target)) return;
    if (event.key === 'Escape') {
      if (escapeExitsPlot && router.handleEscape()) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
      }
      return;
    }
    if (event.repeat) return;
    // E only (never Enter / Space, which belong to select_cell, cutscene_next
    // and advance), and only while a village trigger is active.
    if (event.key !== 'e' && event.key !== 'E') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (globalThis.document?.getElementById?.('dp-panel')?.classList?.contains?.('dp-panel--visible')) return;
    if (!router.getActiveTrigger() || router.isInsidePlot() || router.getOpenPanel()) return;
    if (router.activate()) {
      event.preventDefault();
      event.stopImmediatePropagation?.();
    }
  };
  keyTarget?.addEventListener?.('keydown', onKeyDown, true);

  return {
    router,
    ports,
    dispose() {
      keyTarget?.removeEventListener?.('keydown', onKeyDown, true);
      router.dispose();
      ports.dispose();
    },
  };
}

/**
 * Stable engine for the router while the live village zone comes and goes
 * (ZoneManager disposes the village when you travel into your plot and builds
 * a new one on the way back). bind(instance) forwards that instance's
 * triggers; unbind() sends a synthetic `leave` for every trigger the player
 * was inside, so the router never keeps a stale prompt across travel.
 */
export function createVillageEngineFacade() {
  const listeners = new Set();
  const inside = new Map();
  let instance = null;
  let off = null;
  let registered = [];

  function emit(phase, trigger) {
    listeners.forEach((fn) => {
      try { fn(phase, trigger); } catch (err) { console.error('[village] hook listener failed', err); }
    });
  }

  function forward(phase, trigger) {
    if (!trigger?.id) return;
    if (phase === 'enter') inside.set(trigger.id, trigger);
    else if (phase === 'leave') inside.delete(trigger.id);
    emit(phase, trigger);
  }

  // The scene re-seeds its triggers silently on a pose snap (spawn, restore),
  // so a player who is already standing in a station never produces an `enter`.
  // Compare what the router was told with where the scene says the player is.
  function syncInside() {
    if (typeof instance?.getInsideTriggers !== 'function') return;
    const now = new Map(instance.getInsideTriggers().map((trigger) => [trigger.id, trigger]));
    [...inside.values()].filter((trigger) => !now.has(trigger.id)).forEach((trigger) => forward('leave', trigger));
    now.forEach((trigger, id) => { if (!inside.has(id)) forward('enter', trigger); });
  }

  function bind(next = null) {
    if (next === instance) return;
    off?.();
    off = null;
    const stale = [...inside.values()];
    inside.clear();
    stale.forEach((trigger) => emit('leave', trigger));
    instance = next;
    if (instance?.onTrigger) {
      off = instance.onTrigger(forward);
      if (registered.length) instance.registerInteractables?.(registered);
      syncInside();
    }
  }

  return {
    onTrigger(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    registerInteractables(list) {
      registered = Array.isArray(list) ? list.map((entry) => ({ ...entry })) : [];
      instance?.registerInteractables?.(registered);
    },
    getPlayerPose() {
      return instance?.getPlayerPose?.() ?? null;
    },
    setPlayerPose(pose) {
      instance?.setPlayerPose?.(pose);
      syncInside();
    },
    setTapToMoveEnabled(on) {
      instance?.setTapToMoveEnabled?.(on);
    },
    bind,
    unbind: () => bind(null),
    getInstance: () => instance,
    isBound: () => Boolean(instance),
    listenerCount: () => listeners.size,
    dispose() {
      bind(null);
      listeners.clear();
    },
  };
}
