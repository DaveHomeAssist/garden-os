import { createLoop } from '../game/loop.js';
import { topEscapeLayer } from './escape-layers.js';
import { Actions, cloneGameState } from '../game/store.js';
import { advance, canAdvance, enterPostCampaignFreePlay, getPhaseLabel } from '../game/phase-machine.js';
import { createPhaseRouter } from '../game/phase-router.js';
import { createSeasonState, PHASES, PHASE_ORDER } from '../game/state.js';
import { scoreBed } from '../scoring/bed-score.js';
import { addHarvestToPantry } from '../data/crops.js';
import { saveCampaign, saveSeasonState } from '../game/save.js';
import { showEventCard } from './event-card.js';
import { showHarvestReveal } from './harvest-reveal.js';
import { showBackpackPanel } from './backpack-panel.js';
import { createDialoguePanel } from './dialogue-panel.js';
import { showWinterReview } from './winter-review.js';
import { createCutsceneMachine } from '../game/cutscene-machine.js';
import { createSeasonCalendar, updateSeasonCalendar } from './season-calendar.js';
import { mountPhoneStatusChip } from './phone-hud.js';
import {
  canUseTool,
  executeToolAction,
} from '../game/intervention.js';
import { createPlayerController } from '../game/player-controller.js';
import { InteractionSystem } from '../game/interaction.js';
import { createInteractionPrompt } from './interaction-prompt.js';
import { bedCellPromptsEnabled, proximityInteractionsEnabled, shouldShowProximityPrompt } from './proximity-prompt-gate.js';
import { createWorldContextMenu } from './context-menu.js';
import { createWalkAutopilot, nearestPointOutsideBlockers, standBesideBlocker } from '../game/walk-autopilot.js';
import { createWorldGuides, raycastGroundPlane } from '../scene/world-guides.js';
import { cameraRelativeInput } from '../scene/village/follow-camera.js';
import { bindFollowOrbit } from '../scene/camera-feel.js';
import { createWayfindingChip } from './wayfinding-hud.js';
import { pointerPoint, siteForRequirement, zoneDisplayName } from './wayfinding.js';
import { interactableArriveRadius, planWalkRoute } from '../game/walk-route.js';
import { ToolHUD } from './tool-hud.js';
import { createTouchStick } from './touch-stick.js';
import { createTouchControls } from '../input/touch-controls.js';
import { Inventory, getItemDef, addItemToInventoryState } from '../game/inventory.js';
import { getCurrencyBalance, getHarvestCompostScraps } from '../game/village/village-economy.js';
import { SkillSystem } from '../game/skills.js';
import { CraftingSystem } from '../game/crafting.js';
import { ForagingSystem } from '../game/foraging.js';
import { ReputationSystem } from '../game/reputation.js';
import { QuestEngine } from '../game/quest-engine.js';
import { FestivalEngine } from '../game/festivals.js';
import { createQuestController } from './quest-controller.js';
import { evaluateZoneAccess } from '../scene/zone-manager.js';
import { DayNightController } from '../game/day-night-controller.js';
import { AudioManager } from '../audio/audio-manager.js';
import { registerProceduralSFX } from '../audio/audio-assets.js';
import {
  MUSIC_TRACKS,
  createMusicPlayer,
  getMusicTrackMeta,
  resolveContextTrack,
} from '../audio/music-engine.js';
import {
  WORLD_ZONE_INTERACTABLES,
  ZONE_NAMES,
  applyZoneTravelState,
  isSeamlessCrossing,
  getZoneMovementBounds,
  getZoneMovementBlockers,
  resolveSavedSpawnPoint,
  resolveZoneSpawnPoint,
} from './zone-travel.js';
import { buildWorldMapModel, describeZoneArrival, HUB_NOTES, showWorldMapPanel } from './world-map.js';
import { createWorldMapGraph } from './world-map-graph.js';
import { createMinimap } from './minimap.js';
import { auditHudLayout, hudAvoidRects } from './hud-layout-audit.js';
import { planTagDodges, spriteScreenRect } from './hud-label-dodge.js';
import { buildShortGoalText } from './plain-text.js';
import { showInspectSheet } from './inspect-sheet.js';
import { YARD_INSPECTABLES, buildInspectPayload } from '../data/yard-inspectables.js';
import { buildSceneryPayload, findSceneryNear, getSceneryForZone } from '../data/scenery-inspectables.js';
import { buildBedCellPayload } from '../data/bed-cell-inspect.js';
import {
  COTTAGE_OUTSIDE_DOOR,
  COTTAGE_SPAWN,
  COTTAGE_STATIONS,
  COTTAGE_ZONE_ID,
} from '../scene/zones/cottage-interior.js';
import { isOneWorldEnabled } from '../game/one-world.js';
import { isSandboxRules, isStoryActive } from '../game/play-rules.js';
import { createVillageSession, isGardenInputBlocked } from './village-session.js';
import { VILLAGE_ZONE_ID } from '../scene/village/village-layout.js';
import { toChunkLocal, toChunkWorld } from '../scene/world/world-streamer.js';
import {
  FACTION_BADGE_COLORS,
  FACTION_NAMES,
  SEASON_ICONS,
  SEASON_LABELS,
  DEFAULT_TOOLS,
  hasKeepsake,
  getRowAverages,
  getYearForChapter,
  isLetItGrowInteractionMode,
  PHONE_OBJECTIVE_QUERY,
} from './ui-constants.js';
import { createPauseController } from './pause-controller.js';
import { createWindowSounds } from './window-sounds.js';
import { createKeysHelp } from './keys-help.js';
import { createKeymap, formatKey } from '../input/keybindings.js';
import { getRotatedSeasonLabel, buildBackpackData as buildBackpackData_imported, buildWinterReviewData as buildWinterReviewData_imported } from './ui-data-builders.js';
import { createInterventionTargeting } from './intervention-targeting.js';
import { createOverlayScreens } from './overlay-screens.js';
import { buildCampaignRecap, renderCampaignRecapHTML } from './campaign-recap.js';
import { buildObjectiveText, formatHudScore } from './plain-text.js';
import { createPerfHud, isPerfDebugEnabled } from '../debug/perf-hud.js';
import { installArtReviewHook } from '../debug/art-review-hook.js';
import {
  createQualityGovernor,
  isQualityGovernorEnabled,
} from '../scene/yard-art/art-quality-governor.js';
import { getArtQualityPreset, resolveArtQuality } from '../scene/yard-art/art-quality.js';
import { createSimulationWorkerClient } from '../engine/simulation-worker-client.js';
import { setButtonInteractive, setElementInteractive } from './focus-state.js';
import { scoreCell } from '../scoring/cell-score.js';
import { getProfileRecipeName } from '../data/player-profile.js';
import { getSheetInsets } from '../scene/bed-focus.js';
import { PARENT_MUTE_EVENT, effectiveMuted } from '../audio/parent-mute.js';

/** H4: save-derived lists can be any JSON type; treat non-arrays as empty. */
const asArray = (value) => (Array.isArray(value) ? value : []);

function escapePaletteText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function bindUI({
  store,
  data,
  scene,
  inputManager,
  viewport,
  slot,
  destroyInit,
  persistGameState,
  remount,
  zoneManager,
}) {
  // One AbortController per game session. Every listener this session adds to
  // DOM that outlives it (static index.html buttons, document) takes this
  // signal, so cleanupGame() can drop them all at once. Without it, each
  // Main Menu -> Continue kept the old session (and its WebGL context) alive
  // through these closures, and stale handlers fired again on every click.
  const sessionListeners = new AbortController();
  const sessionSignal = { signal: sessionListeners.signal };

  const {
    getCropById,
    getCropsForChapter,
    getRecipeById,
    getRecipes,
    getKeepsakeById,
    getKeepsakeSlots,
  } = data;

  inputManager.registerAction('cancel', { keys: ['Escape'] });
  inputManager.registerAction('pause', { keys: ['Escape'] });
  inputManager.registerAction('cutscene_next', { keys: ['Enter', 'Space'] });
  inputManager.registerAction('advance', { keys: ['Enter'] });
  inputManager.registerAction('select_cell', { keys: ['Enter', 'Space'], pointer: true, touch: true });
  inputManager.registerAction('next_tool', { keys: ['Tab', ']'] });
  inputManager.registerAction('prev_tool', { keys: ['Shift+Tab', '['] });
  inputManager.registerAction('toggle_help', { keys: ['?', 'Shift+?', 'F1'] });
  // Remappable keys come from the keymap (defaults W/A/S/D, E, P, B, M, Q;
  // the player can change them in Controls and they persist in localStorage).
  const keymap = createKeymap();
  const REMAPPABLE_ACTIONS = [
    'toggle_palette',
    'toggle_backpack',
    'toggle_skills',
    'toggle_world_map',
    'interact',
    'emote_wave',
    'emote_cheer',
    'move_up',
    'move_down',
    'move_left',
    'move_right',
  ];
  REMAPPABLE_ACTIONS.forEach((id) => inputManager.registerAction(id, { keys: keymap.getKeys(id) }));
  const keymapUnsub = keymap.onChange((id, keys) => {
    if (REMAPPABLE_ACTIONS.includes(id)) inputManager.registerAction(id, { keys });
    if (id === 'toggle_world_map') updatePauseMapHint();
  });
  function updatePauseMapHint() {
    const copy = document.querySelector('#pause-map .pause-action__copy');
    if (copy) copy.textContent = `See every zone and travel. Keyboard: ${formatKey(keymap.getPrimary('toggle_world_map'))}.`;
  }
  sessionListeners.signal.addEventListener('abort', () => keymapUnsub(), { once: true });

  inputManager.onPointerMove(({ position }) => {
    if (isProximityInteractionEnabled()) {
      scene.clearPointerHover();
      return;
    }
    scene.updatePointer(position);
  });
  inputManager.onPointerLeave(() => {
    scene.clearPointerHover();
  });

  const calendarEl = createSeasonCalendar();
  document.getElementById('app')?.appendChild(calendarEl);
  // Phones: crop counter + quest tracker + bug button fold into one chip.
  mountPhoneStatusChip({ doc: document, signal: sessionListeners.signal });

  const hudChapter = document.getElementById('hud-chapter');
  const hudPhase = document.getElementById('hud-phase');
  const hudAction = document.getElementById('hud-action');
  const hudCrops = document.getElementById('hud-crops');
  const hudScore = document.getElementById('hud-score');
  const phaseHelper = document.getElementById('phase-helper');
  // Phones (portrait, and landscape on short screens) clamp the objective card
  // to two lines (hud-controls.css); a tap expands it. data-truncated drives
  // the "tap for more" hint.
  const objectiveNarrow = typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_OBJECTIVE_QUERY) : null;
  let objectiveClampFrame = 0;
  // Phones show a new objective in full once, then settle it to one line
  // (phone-hud.css); a tap still expands it. Objectives seen before in this
  // session come back already settled.
  //
  // HUD declutter (Dec 2026): zone guides ("Village: walk to the seed stand
  // ... press E", "You're in the Meadow ...") are instructions, not a task, so
  // they are a one-time hint per zone: shown in full, then gone after
  // OBJECTIVE_FRESH_MS or the first input, remembered across sessions, and
  // re-openable from the pause menu ("Show hint"). Step hints at home (plant,
  // Start Season, Next, Continue) are the current task: they never go away
  // while their step is open (Grow Light, Dec 6: keep tutorial steps up until
  // each one is done); they only settle to one line on phones as before.
  const OBJECTIVE_FRESH_MS = 7000;
  const HINT_MIN_SHOW_MS = 1200;
  const HINTS_SEEN_KEY = 'gos-hud-hints-seen';
  const seenObjectives = new Set();
  const seenGuideHints = new Set((() => {
    try {
      const raw = JSON.parse(globalThis.localStorage?.getItem(HINTS_SEEN_KEY) ?? '[]');
      return Array.isArray(raw) ? raw.filter((entry) => typeof entry === 'string') : [];
    } catch { return []; }
  })());
  function rememberGuideHint(text) {
    seenGuideHints.add(text);
    try { globalThis.localStorage?.setItem(HINTS_SEEN_KEY, JSON.stringify([...seenGuideHints].slice(-40))); } catch { /* private mode */ }
  }
  let objectiveFreshTimer = 0;
  let objectiveFreshSince = 0;
  let objectiveIsGuide = false;
  let objectiveFallbackText = '';
  function settleObjective() {
    if (!phaseHelper) return;
    clearTimeout(objectiveFreshTimer);
    phaseHelper.classList.remove('is-fresh');
    if (objectiveIsGuide) phaseHelper.classList.add('is-dismissed');
    scheduleObjectiveClampCheck();
  }
  function startObjectiveFresh() {
    phaseHelper.classList.remove('is-dismissed');
    phaseHelper.classList.add('is-fresh');
    objectiveFreshSince = globalThis.performance?.now?.() ?? Date.now();
    objectiveFreshTimer = setTimeout(settleObjective, OBJECTIVE_FRESH_MS);
  }
  function markObjectiveFresh(text, { guide = false } = {}) {
    if (!phaseHelper) return;
    clearTimeout(objectiveFreshTimer);
    objectiveIsGuide = Boolean(guide && text);
    phaseHelper.classList.remove('is-dismissed');
    const seen = objectiveIsGuide ? seenGuideHints.has(text) : seenObjectives.has(text);
    if (!text || seen) {
      phaseHelper.classList.remove('is-fresh');
      if (objectiveIsGuide) phaseHelper.classList.add('is-dismissed');
      return;
    }
    if (objectiveIsGuide) rememberGuideHint(text);
    else seenObjectives.add(text);
    startObjectiveFresh();
  }
  /** Pause menu "Show hint": bring the current hint back for one more read. */
  function showObjectiveHintAgain() {
    if (!phaseHelper?.textContent) return;
    clearTimeout(objectiveFreshTimer);
    startObjectiveFresh();
  }
  // The first key or tap after a guide has been up a moment puts it away.
  const onObjectiveFirstInput = (event) => {
    if (!objectiveIsGuide || !phaseHelper?.classList.contains('is-fresh')) return;
    if (event.target?.closest?.('#phase-helper, #pause-menu')) return;
    const now = globalThis.performance?.now?.() ?? Date.now();
    if (now - objectiveFreshSince < HINT_MIN_SHOW_MS) return;
    settleObjective();
  };
  document.addEventListener('keydown', onObjectiveFirstInput, { signal: sessionListeners.signal, capture: true });
  document.addEventListener('pointerdown', onObjectiveFirstInput, { signal: sessionListeners.signal, capture: true });
  sessionListeners.signal.addEventListener('abort', () => clearTimeout(objectiveFreshTimer));
  function setObjectiveExpanded(expanded) {
    if (!phaseHelper) return;
    phaseHelper.classList.toggle('is-expanded', Boolean(expanded));
  }
  function scheduleObjectiveClampCheck() {
    if (!phaseHelper || objectiveClampFrame || typeof requestAnimationFrame !== 'function') return;
    objectiveClampFrame = requestAnimationFrame(() => {
      objectiveClampFrame = 0;
      const clamped = Boolean(objectiveNarrow?.matches) && !phaseHelper.classList.contains('is-expanded')
        && !phaseHelper.classList.contains('is-fresh')
        && phaseHelper.scrollHeight > phaseHelper.clientHeight + 1;
      if (clamped) phaseHelper.dataset.truncated = 'true';
      else if (!phaseHelper.classList.contains('is-expanded')) delete phaseHelper.dataset.truncated;
    });
  }
  phaseHelper?.addEventListener('click', () => {
    if (!objectiveNarrow?.matches) return;
    if (!phaseHelper.classList.contains('is-expanded') && phaseHelper.dataset.truncated !== 'true') return;
    setObjectiveExpanded(!phaseHelper.classList.contains('is-expanded'));
    scheduleObjectiveClampCheck();
  }, sessionSignal);
  objectiveNarrow?.addEventListener?.('change', () => { setObjectiveExpanded(false); scheduleObjectiveClampCheck(); }, sessionSignal);
  const panelContainer = document.getElementById('panel-container');
  const phaseDots = document.getElementById('phase-dots');
  const toastContainer = document.getElementById('toast-container');
  const fab = document.getElementById('fab-advance');
  const fabPlant = document.getElementById('fab-plant');
  const fabBackpack = document.getElementById('fab-backpack');
  const dialogueRoot = document.getElementById('dialogue-root');
  const cutsceneLayer = document.getElementById('cutscene-layer');

  let backpackOpen = false;
  let backpackPanel = null;
  let cropPaletteOpen = false;
  let worldMapOpen = false;
  let inspectOpen = false;
  let calvinPetCount = 0;
  let calvinRegisteredKey = null;
  let ariaPetCount = 0;
  let ariaRegisteredKey = null;
  let gameInputEnabled = true;
  let holdTimer = null;
  const interventionCtx = {};
  const interventionTargeting = createInterventionTargeting(interventionCtx);
  
  let fabWasVisible = false;
  let fabPlantWasVisible = false;

  let state = store.getState();
  scene.setPlayerProfile?.(state.campaign.playerProfile);
  let interactionSystem = null;
  // Village wiring (village-session.js). Story and Free Play both get a session.
  let villageSession = null;
  const playerController = createPlayerController();
  const simulationWorker = createSimulationWorkerClient({
    initialState: playerController.getState(),
  });

  // ── Seamless walking (?seamless=1): the Village instance hosts streamed
  // chunks (scene/world/world-streamer.js). While it does, the walk sim uses
  // the world's bounds and blockers, and a zone drawn inside a chunk keeps its
  // zone-local data (exits, forage, quest sites, minimap) moved by the chunk offset.
  function seamlessWorld() {
    const instance = zoneManager?.getActiveZoneInstance?.();
    return instance?.id === VILLAGE_ZONE_ID ? (instance.world ?? null) : null;
  }
  /** The streamed chunk the zone is drawn in right now, or null (fade-travel zones, the Village itself). */
  function hostedZone(zoneId = state.campaign.worldState?.currentZone ?? 'player_plot') {
    if (zoneId === VILLAGE_ZONE_ID) return null;
    return seamlessWorld()?.getHostedZone?.(zoneId) ?? null;
  }
  function worldMovementFor(zoneId) {
    const world = seamlessWorld();
    if (!world) return null;
    if (zoneId !== VILLAGE_ZONE_ID && !world.getHostedZone(zoneId)) return null;
    return world.getMovement();
  }
  function movementBoundsFor(zoneId) {
    return worldMovementFor(zoneId)?.bounds ?? getZoneMovementBounds(zoneId);
  }
  function movementBlockersFor(zoneId) {
    return worldMovementFor(zoneId)?.blockers ?? getZoneMovementBlockers(zoneId);
  }
  /** The walk sim point the seam crosses at, on its line (objective pointer). */
  function seamPoint(seam) {
    return seam.axis === 'x' ? { x: seam.at, z: seam.center } : { x: seam.center, z: seam.at };
  }
  let boundWorld = null;
  let unbindWorld = null;
  function bindSeamlessWorld() {
    const world = seamlessWorld();
    if (world === boundWorld) return;
    unbindWorld?.();
    unbindWorld = null;
    boundWorld = world;
    if (!world) return;
    unbindWorld = world.on((event) => {
      if (event.type === 'loaded' || event.type === 'unloaded') {
        // Reconfigured on a frame boundary (inside the zone update), only when the loaded set changes.
        syncPlayerMovementForZone(state.campaign.worldState?.currentZone ?? VILLAGE_ZONE_ID);
      }
      if (event.type === 'crossing' && !event.initial) {
        showToast(ZONE_NAMES[event.to] ?? event.to, 1600, 'success');
      }
      if (interactionSystem && event.type !== 'crossing') syncWorldInteractables();
    });
  }

  function syncPlayerMovementForZone(zoneId = state.campaign.worldState?.currentZone ?? 'player_plot') {
    const bounds = movementBoundsFor(zoneId);
    const blockers = movementBlockersFor(zoneId);
    playerController.setBounds(bounds);
    playerController.setBlockers(blockers);
    simulationWorker.configure({ bounds, blockers });
  }

  syncPlayerMovementForZone();

  function saveGameSnapshot(nextState = state) {
    if (typeof persistGameState === 'function') {
      void persistGameState(nextState);
      return;
    }
    saveCampaign(nextState.campaign, slot);
    saveSeasonState(nextState.season, slot);
  }

  const savedSpawn = resolveSavedSpawnPoint(
    state.campaign.worldState?.currentZone ?? 'player_plot',
    state.campaign.worldState?.lastSpawnPoint,
  );
  if (savedSpawn) {
    const resetState = playerController.reset(savedSpawn);
    simulationWorker.reset(resetState);
    syncPlayerMovementForZone();
  }
  const unsubscribeState = store.subscribe((nextState, action) => {
    state = nextState;
    if (action?.type === Actions.UPDATE_PLAYER_PROFILE) {
      scene.setPlayerProfile?.(nextState.campaign.playerProfile);
      zoneManager?.getActiveZoneInstance?.()?.setPlayerProfile?.(nextState.campaign.playerProfile);
    }
    if (action?.type === Actions.ZONE_CHANGED) {
      // A seamless crossing keeps the world's walk bounds (the streamer owns them).
      if (!isSeamlessCrossing(action)) {
        bindSeamlessWorld();
        syncPlayerMovementForZone(nextState.campaign.worldState?.currentZone);
      }
      // Village engine setPlayerPose() (game layer restore / back to village) moves the walk sim.
      zoneManager?.getActiveZoneInstance?.()?.setPoseHandler?.((pose) => {
        const reset = playerController.reset({ x: pose.x, z: pose.z });
        const next = { ...reset, facing: pose.facingY ?? reset.facing };
        playerController.setState(next);
        simulationWorker.reset(next);
      });
    }
    if (
      action?.type === Actions.ZONE_CHANGED
      || action?.type === Actions.ADVANCE_PHASE
      || action?.type === Actions.FESTIVAL_START
      || action?.type === Actions.FESTIVAL_END
    ) {
      syncSeasonalAudio();
    }
    const zoneTravelPlayerState = applyZoneTravelState(action, nextState, { playerController, scene, interactionSystem });
    if (zoneTravelPlayerState || isSeamlessCrossing(action)) {
      if (zoneTravelPlayerState) simulationWorker.reset(zoneTravelPlayerState);
      if (interactionSystem) syncWorldInteractables();
      updateHUD();
      interactionSystem?.update?.(0);
      syncInteractionPresentation();
      saveGameSnapshot(nextState);
    }
  });
  const touchStick = createTouchStick();
  touchStick.mount(document.getElementById('app'));
  const touchControls = createTouchControls(document.getElementById('app'), {
    onOrbitDelta(dTheta, dPhi) {
      const activeZone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
      if (shouldRenderActiveZone()) {
        if (!activeZone?.orbitCamera) return;
        // Touch overlay reports pixel deltas scaled by 0.005. Follow cameras
        // use the Village mapping: a full-width drag is half a turn.
        const width = zoneManager?.renderer?.domElement?.clientWidth || window.innerWidth || 1;
        activeZone.orbitCamera(-((dTheta / 0.005) / width) * Math.PI);
        return;
      }
      scene.applyCameraOrbitDelta?.(dTheta, dPhi);
    },
  });
  scene.setCameraInputGate?.(() => !shouldRenderActiveZone());
  const unbindZoneOrbit = bindFollowOrbit(zoneManager?.renderer?.domElement, {
    isEnabled: () => {
      if (!canMovePlayer() || !shouldRenderActiveZone()) return false;
      const zoneId = zoneManager?.getActiveZone?.();
      if (!zoneId || zoneId === VILLAGE_ZONE_ID) return false;
      return Boolean(zoneManager?.getActiveZoneInstance?.()?.orbitCamera);
    },
    orbit: (delta) => {
      zoneManager?.getActiveZoneInstance?.()?.orbitCamera?.(delta);
    },
  });
  const letItGrowInteractionMode = isLetItGrowInteractionMode(state);
  const toolHUD = letItGrowInteractionMode
    ? new ToolHUD(document.getElementById('app'), inputManager, store, {
      onSelect: (tool) => {
        playSfx('tool_switch');
        dispatch({
          type: Actions.SET_ACTIVE_TOOL,
          payload: { toolId: tool.id },
        });
      },
    })
    : null;
  if (toolHUD) {
    toolHUD.setTools(DEFAULT_TOOLS);
    toolHUD.selectTool(state.season.activeTool ?? 'hand', { silent: true });
    toolHUD.setVisible(false);
  }

  const interactionPrompt = createInteractionPrompt({
    container: viewport,
    onActivate: () => {
      activateHighlightedInteraction('prompt');
    },
    claimClick: plantThroughPrompt,
  });

  const dialoguePanel = createDialoguePanel(dialogueRoot);
  let phaseRouter = null;

  const ACTION_SFX = {
    PLANT_CROP: 'plant',
    WATER_CELL: 'water',
    HARVEST_CELL: 'harvest',
    ACCEPT_QUEST: 'quest_accept',
    COMPLETE_QUEST: 'quest_complete',
    REMOVE_CROP: 'remove_crop',
  };

  // Tool HUD actions dispatch straight on the store (not through dispatch()
  // above), so they play their sounds here (12-04 list #10).
  const TOOL_SFX = {
    plant: 'plant',
    water: 'water',
    harvest: 'harvest',
    protect: 'rustle',
    mulch: 'rustle',
  };
  function playSfx(id) {
    if (id && audioInitialized) audioManager.playSFX(id);
  }

  function dispatch(action) {
    const result = store.dispatch(action);
    const sfxId = ACTION_SFX[action.type];
    if (sfxId && audioInitialized) audioManager.playSFX(sfxId);
    if (
      action.type === Actions.ADVANCE_PHASE
      || action.type === Actions.ZONE_CHANGED
      || action.type === Actions.FESTIVAL_START
      || action.type === Actions.FESTIVAL_END
    ) {
      syncSeasonalAudio();
    }
    return result;
  }

  function produceState(type, producer, extraPayload = {}, meta = {}) {
    const draft = cloneGameState(state);
    const result = producer(draft);
    dispatch({
      type,
      payload: {
        ...extraPayload,
        state: draft,
      },
      meta,
    });
    return result;
  }

  const cutsceneMachine = createCutsceneMachine({
    onStateChange: (uiState) => {
      dialoguePanel.render(uiState);
      setElementInteractive(cutsceneLayer, uiState.visible);
      phaseDots?.classList.toggle('is-cutscene', uiState.visible);
      scene.setScenePhase?.(uiState.visible ? 'CUTSCENE' : state.season.phase);
      scene.setCutsceneActive?.(uiState.visible);
    },
    onFinish: () => {
      dialoguePanel.hide();
      setElementInteractive(cutsceneLayer, false);
      phaseDots?.classList.remove('is-cutscene');
      scene.setScenePhase?.(state.season.phase, { force: true });
      scene.setCutsceneActive?.(false);
      phaseRouter?.onCutsceneFinish();
    },
    onEffect: (effect) => {
      // Quest talk scenes attach callbacks (accept, turn in, deliver) to choices.
      if (typeof effect?.run === 'function') {
        effect.run();
        return;
      }
      if (!effect?.action) return;
      dispatch({
        type: effect.action,
        payload: effect.payload ?? {},
      });
    },
    onSceneSeen: ({ sceneId }) => {
      dispatch({
        type: Actions.MARK_CUTSCENE_SEEN,
        payload: { sceneId },
      });
    },
    gardenScene: scene,
  });
  dialoguePanel.setChoiceHandler((index) => cutsceneMachine.selectChoice(index));
  const inventory = new Inventory(store);
  const skillSystem = new SkillSystem(store);
  const reputationSystem = new ReputationSystem(store);
  const questEngine = new QuestEngine(store);
  const festivalEngine = new FestivalEngine(store);
  const craftingSystem = new CraftingSystem(store, inventory, skillSystem);
  const foragingSystem = new ForagingSystem(store, inventory, skillSystem);
  const questController = createQuestController({
    store,
    questEngine,
    festivalEngine,
    cutsceneMachine,
    getZoneId: () => getCurrentZoneId(),
    showToast: (message, durationMs, variant) => showToast(message, durationMs, variant),
    persist: () => persistState(),
    playSfx: (sfxId) => {
      if (audioInitialized) audioManager.playSFX(sfxId);
    },
    isInputBlocked: () => pauseController.isOpen() || cutsceneMachine.isActive(),
    isQuestLogKey: (event) => keymap.matches('toggle_quest_log', event),
    signal: sessionListeners.signal,
  });
  const dayNightController = new DayNightController(scene, store);

  const audioManager = new AudioManager();
  // Player mute setting combined with the mixmash.games wrapper's Mute All.
  const applyAudioMute = () => audioManager.setMuted(effectiveMuted(state.settings?.audio?.muted));
  applyAudioMute();
  window.addEventListener(PARENT_MUTE_EVENT, applyAudioMute, { signal: sessionListeners.signal });
  const MUSIC_MODE_KEY = 'gos-music-mode';
  const MUSIC_MODES = ['auto', ...MUSIC_TRACKS.map((track) => track.id), 'off'];
  let musicMode = (() => {
    try {
      const saved = globalThis.localStorage?.getItem(MUSIC_MODE_KEY);
      return MUSIC_MODES.includes(saved) ? saved : 'auto';
    } catch {
      return 'auto';
    }
  })();

  let audioInitialized = false;
  let lastAudioTrack = null;
  let musicPlayer = null;

  function resolveDesiredTrackId() {
    if (musicMode === 'off') return null;
    if (musicMode !== 'auto') return musicMode;
    return resolveContextTrack({
      season: state.season?.season ?? 'spring',
      zoneId: getCurrentZoneId(),
      phase: state.season?.phase ?? PHASES.PLANNING,
      festivalActive: Boolean(state.campaign?.activeFestival),
    });
  }

  function getMusicStatus() {
    const trackId = resolveDesiredTrackId();
    const meta = trackId ? getMusicTrackMeta(trackId) : null;
    return {
      mode: musicMode,
      trackId,
      trackTitle: meta?.title ?? null,
      trackSubtitle: meta?.subtitle ?? null,
      tracks: MUSIC_TRACKS,
    };
  }

  function setMusicMode(nextMode) {
    if (!MUSIC_MODES.includes(nextMode)) return getMusicStatus();
    musicMode = nextMode;
    try { globalThis.localStorage?.setItem(MUSIC_MODE_KEY, musicMode); } catch { /* private mode */ }
    if (!audioInitialized) {
      void ensureAudioInit().then(() => syncSeasonalAudio({ force: true }));
    } else {
      syncSeasonalAudio({ force: true });
    }
    return getMusicStatus();
  }

  function cycleMusicMode() {
    const next = MUSIC_MODES[(MUSIC_MODES.indexOf(musicMode) + 1) % MUSIC_MODES.length];
    return setMusicMode(next);
  }

  async function ensureAudioInit() {
    if (audioInitialized) return;
    audioInitialized = true;
    await audioManager.init();
    registerProceduralSFX(audioManager);
    const settings = state.settings?.audio ?? {};
    applyAudioMute();
    if (settings.masterVolume != null) audioManager.setMasterVolume(settings.masterVolume);
    if (settings.sfxVolume != null) audioManager.setSFXVolume(settings.sfxVolume);
    if (settings.ambientVolume != null) audioManager.setAmbientVolume(settings.ambientVolume);
    if (settings.musicVolume != null) audioManager.setMusicVolume(settings.musicVolume);
    if (audioManager.audioContext && !musicPlayer) {
      musicPlayer = createMusicPlayer(audioManager.audioContext);
      audioManager.setMusicNode(musicPlayer.node);
    }
  }

  function syncSeasonalAudio({ force = false } = {}) {
    if (!musicPlayer || !audioManager.audioContext) return;
    const trackId = resolveDesiredTrackId();
    if (!trackId) {
      lastAudioTrack = null;
      musicPlayer.stop();
      return;
    }
    if (!force && trackId === lastAudioTrack) return;
    lastAudioTrack = trackId;
    musicPlayer.playTrack(trackId);
  }

  // Init audio on first user interaction (Web Audio policy)
  function onFirstInteraction() {
    ensureAudioInit().then(() => syncSeasonalAudio());
    document.removeEventListener('pointerdown', onFirstInteraction);
    document.removeEventListener('keydown', onFirstInteraction);
  }
  document.addEventListener('pointerdown', onFirstInteraction, { once: true, ...sessionSignal });
  globalThis.addEventListener?.('garden-os:village-walk-tap', () => {
    clearWalkTarget(); // the new tap replaces any queued walk-then-act
    playSfx('ui_click');
  }, sessionSignal);
  document.addEventListener('keydown', onFirstInteraction, { once: true, ...sessionSignal });

  let registeredWorldInteractableIds = [];

  function getCurrentZoneId() {
    return state.campaign.worldState?.currentZone ?? 'player_plot';
  }

  // The village has no bed: the garden HUD (Plant, Start Season, the crop
  // counter) hides and phase-advance input is ignored there.
  function isInVillage() {
    return isGardenInputBlocked(getCurrentZoneId());
  }

  function getCurrentZoneName() {
    return ZONE_NAMES[getCurrentZoneId()] ?? 'Unknown Zone';
  }

  function shouldRenderActiveZone() {
    return Boolean(
      zoneManager?.isRenderableActiveZone?.()
      && zoneManager.getActiveZone?.()
      && zoneManager.getActiveZone() !== 'player_plot'
    );
  }

  function getWorldSystems() {
    return { reputationSystem, skillSystem, questEngine, festivalEngine };
  }

  function getZoneTravelSummary(currentState = state) {
    const systems = getWorldSystems();
    const exits = WORLD_ZONE_INTERACTABLES[getCurrentZoneId()] ?? [];
    const available = exits.filter((entry) => (
      evaluateZoneAccess(entry.zoneId, currentState, systems).allowed
    )).length;
    return {
      total: exits.length,
      available,
    };
  }

  function getForagingSummary(currentState = state) {
    const spots = foragingSystem.getForagingSpots(currentState.campaign.worldState?.currentZone ?? 'player_plot');
    return {
      total: spots.length,
      available: spots.filter((spot) => spot.available).length,
    };
  }

  function getZoneBlockerText(blocker) {
    if (!blocker) return 'Locked';
    if (blocker.type === 'skill') {
      return `Need ${blocker.requirement.replace(' level', '')} ${blocker.needed}`;
    }
    if (blocker.type === 'reputation') {
      return `Need ${blocker.needed}+ rep`;
    }
    if (blocker.type === 'quest') {
      return 'Quest locked';
    }
    if (blocker.type === 'festival') {
      return 'Festival only';
    }
    return blocker.message ?? 'Locked';
  }

  async function travelToZone(zoneId, { spawnPoint: spawnOverride = null, redirect = true } = {}) {
    clearWalkTarget();
    const currentZone = getCurrentZoneId();
    const check = evaluateZoneAccess(zoneId, state, getWorldSystems());
    if (!check.allowed) {
      showToast(check.blockers[0]?.message ?? 'That area is still locked.', 2200, 'info');
      return false;
    }
    const spawnPoint = spawnOverride ?? resolveZoneSpawnPoint(currentZone, zoneId);
    if (zoneManager?.transitionTo) {
      const result = await zoneManager.transitionTo(zoneId, spawnPoint, { redirect });
      if (result?.blocked) {
        showToast(result.blockers?.[0]?.message ?? 'That area is still locked.', 2200, 'info');
        return false;
      }
      if (result === false) {
        showToast('Travel is still settling. Try again.', 1600, 'info');
        return false;
      }
    } else {
      dispatch({
        type: Actions.ZONE_CHANGED,
        payload: { fromZone: currentZone, toZone: zoneId, spawnPoint },
      });
    }
    // Hubs say what is there on arrival; a longer toast gives time to read it.
    showToast(describeZoneArrival(zoneId, ZONE_NAMES[zoneId]), HUB_NOTES[zoneId] ? 3600 : 1800, 'success');
    syncWorldInteractables();
    updateHUD();
    // Travel alone (e.g. the first walk into the village) earns no keepsake.
    persistState({ awardFirstSave: false });
    return true;
  }

  function syncWorldInteractables() {
    registeredWorldInteractableIds.forEach((id) => interactionSystem.unregisterInteractable(id));
    registeredWorldInteractableIds = [];

    const currentZone = getCurrentZoneId();
    const systems = getWorldSystems();
    const world = seamlessWorld();
    const hosted = hostedZone(currentZone);
    const place = (point) => (hosted ? toChunkWorld(point, hosted.offset) : point);
    // Seamless: a zone across a seam is walked to, so its fade exit is not offered.
    const acrossSeam = (zoneId) => Boolean(world) && (
      (currentZone === VILLAGE_ZONE_ID && world.getChunks().some((c) => c.zoneId === zoneId))
      || (hosted?.seam?.from === zoneId)
    );
    const exits = (WORLD_ZONE_INTERACTABLES[currentZone] ?? []).filter((entry) => !acrossSeam(entry.zoneId));
    exits.forEach((entry) => {
      const interactableId = `zone:${entry.id}`;
      interactionSystem.registerInteractable(interactableId, {
        position: place(entry.position),
        radius: entry.radius ?? 1,
        label: (currentState) => {
          const check = evaluateZoneAccess(entry.zoneId, currentState, systems);
          return check.allowed
            ? `Travel: ${ZONE_NAMES[entry.zoneId] ?? entry.zoneId}`
            : getZoneBlockerText(check.blockers[0]);
        },
        onInteract: () => {
          void travelToZone(entry.zoneId);
        },
      });
      registeredWorldInteractableIds.push(interactableId);
    });

    foragingSystem.getForagingSpots(currentZone).forEach((spot) => {
      const interactableId = `forage:${spot.id}`;
      interactionSystem.registerInteractable(interactableId, {
        position: place({ ...spot.position, y: 0 }),
        radius: 1,
        label: () => (
          spot.available
            ? `Forage ${spot.type.replace(/_/g, ' ')}`
            : `Recovering ${Math.ceil(spot.cooldownRemaining / 1000)}s`
        ),
        onInteract: () => forageSpot(spot),
      });
      registeredWorldInteractableIds.push(interactableId);
    });

    questController.getSiteInteractables(currentZone).forEach((definition) => {
      interactionSystem.registerInteractable(definition.id, hosted ? { ...definition, position: place(definition.position) } : definition);
      registeredWorldInteractableIds.push(definition.id);
    });

    // The chunk's own figures (NPCs scheduled there), already in world space.
    // The ZoneManager registers these only for the active zone instance, which
    // stays the Village while a chunk is walked into.
    (hosted?.interactables ?? []).forEach((definition) => {
      if (!definition?.position || definition.type === 'exit' || definition.type === 'forage' || definition.kind) return;
      const interactableId = `active-zone:${currentZone}:${definition.id}`;
      interactionSystem.registerInteractable(interactableId, questController.decorateNpcInteractable(definition));
      registeredWorldInteractableIds.push(interactableId);
    });

    // A closed seam: the rail gate across the trail says why, and a chunk that
    // failed to stream falls back to fade travel from the same spot.
    if (world && currentZone === VILLAGE_ZONE_ID) {
      const stats = world.getStats().chunks;
      world.getChunks().forEach((chunk) => {
        const failed = stats.find((entry) => entry.zoneId === chunk.zoneId)?.state === 'failed';
        if (world.isOpen(chunk.zoneId) && !failed) return;
        const { seam } = chunk;
        const interactableId = `seam:${seam.id}`;
        interactionSystem.registerInteractable(interactableId, {
          position: seam.axis === 'x' ? { x: seam.at - 1.1, y: 0, z: seam.center } : { x: seam.center, y: 0, z: seam.at - 1.1 },
          radius: 2.2,
          label: (currentState) => {
            const check = evaluateZoneAccess(chunk.zoneId, currentState, systems);
            return check.allowed
              ? `Travel: ${ZONE_NAMES[chunk.zoneId] ?? chunk.zoneId}`
              : getZoneBlockerText(check.blockers[0]);
          },
          onInteract: () => {
            const check = evaluateZoneAccess(chunk.zoneId, state, systems);
            if (!check.allowed) {
              showToast(check.blockers[0]?.message ?? 'That area is still locked.', 2200, 'info');
              return;
            }
            void travelToZone(chunk.zoneId, { redirect: false });
          },
        });
        registeredWorldInteractableIds.push(interactableId);
      });
    }

    if (currentZone === 'player_plot') {
      const cottageEnterId = 'cottage:enter';
      interactionSystem.registerInteractable(cottageEnterId, {
        position: COTTAGE_OUTSIDE_DOOR,
        radius: 1.35,
        label: () => 'Enter Cottage',
        onInteract: () => {
          void travelToZone(COTTAGE_ZONE_ID, { spawnPoint: COTTAGE_SPAWN });
        },
      });
      registeredWorldInteractableIds.push(cottageEnterId);

      YARD_INSPECTABLES.forEach((item) => {
        const interactableId = `inspect:${item.id}`;
        interactionSystem.registerInteractable(interactableId, {
          position: item.position,
          radius: item.radius ?? 1.2,
          passive: item.passive,
          label: () => `Inspect ${item.name}`,
          onInteract: () => openInspectObject(item.id),
        });
        registeredWorldInteractableIds.push(interactableId);
      });
    } else if (currentZone === COTTAGE_ZONE_ID) {
      if (calvinRegisteredKey) {
        interactionSystem.unregisterInteractable('inspect:calvin');
        calvinRegisteredKey = null;
      }
      COTTAGE_STATIONS.forEach((station) => {
        const interactableId = `cottage:${station.id}`;
        interactionSystem.registerInteractable(interactableId, {
          position: station.position,
          radius: station.radius ?? 1.3,
          label: () => station.label,
          onInteract: () => {
            if (station.kind === 'crafting') {
              showBackpack({ initialTab: 'crafting' });
            } else if (station.kind === 'keepsakes') {
              showBackpack({ initialTab: 'keepsakes' });
            } else if (station.kind === 'calvin') {
              openInspectObject('calvin');
            } else if (station.kind === 'journal') {
              pauseController.openJournalSheet?.();
            } else if (station.kind === 'profile') {
              pauseController.openProfileSheet?.();
            } else if (station.kind === 'exit') {
              void travelToZone('player_plot', { spawnPoint: COTTAGE_OUTSIDE_DOOR });
            }
          },
        });
        registeredWorldInteractableIds.push(interactableId);
      });
    } else if (calvinRegisteredKey) {
      interactionSystem.unregisterInteractable('inspect:calvin');
      calvinRegisteredKey = null;
    }
  }

  function syncCalvinInteractable(currentZone) {
    if (currentZone !== 'player_plot' || cutsceneMachine.isActive()) {
      if (calvinRegisteredKey) {
        interactionSystem.unregisterInteractable('inspect:calvin');
        calvinRegisteredKey = null;
      }
      return;
    }
    const calvin = scene.getCalvinState?.();
    if (!calvin?.visible || !calvin.position) {
      if (calvinRegisteredKey) {
        interactionSystem.unregisterInteractable('inspect:calvin');
        calvinRegisteredKey = null;
      }
      return;
    }
    const nextKey = `${Math.round(calvin.position.x * 20)}:${Math.round(calvin.position.z * 20)}`;
    if (nextKey === calvinRegisteredKey) return;
    calvinRegisteredKey = nextKey;
    interactionSystem.registerInteractable('inspect:calvin', {
      position: { x: calvin.position.x, y: 0, z: calvin.position.z },
      radius: 1.35,
      label: () => 'Inspect Calvin',
      onInteract: () => openInspectObject('calvin'),
    });
  }

  // ARIA the calico walks a loop around the yard, so her walk-up prompt
  // follows her the same way Calvin's does.
  function clearAriaInteractable() {
    if (!ariaRegisteredKey) return;
    interactionSystem.unregisterInteractable('inspect:aria');
    ariaRegisteredKey = null;
  }

  function syncAriaInteractable(currentZone) {
    if (currentZone !== 'player_plot' || cutsceneMachine.isActive()) {
      clearAriaInteractable();
      return;
    }
    const aria = scene.getAriaState?.();
    if (!aria?.visible || !aria.position) {
      clearAriaInteractable();
      return;
    }
    const nextKey = `${Math.round(aria.position.x * 20)}:${Math.round(aria.position.z * 20)}`;
    if (nextKey === ariaRegisteredKey) return;
    ariaRegisteredKey = nextKey;
    interactionSystem.registerInteractable('inspect:aria', {
      position: { x: aria.position.x, y: 0, z: aria.position.z },
      radius: 1.1,
      label: () => 'Pet ARIA',
      onInteract: () => openInspectObject('aria'),
      // She is about 0.35 m tall, so hit-test low; and a tap on her wins over
      // the bed cell drawn behind her (she naps just behind the bed).
      tap: { heights: [0.1, 0.25, 0.45], priority: true },
    });
  }

  function setGameInputEnabled(enabled) {
    gameInputEnabled = enabled;
    if (fab) {
      fab.classList.toggle('is-disabled', !enabled);
      setButtonInteractive(fab, enabled && fab.classList.contains('is-visible'));
    }
    setButtonInteractive(fabPlant, enabled && fabPlant?.classList.contains('is-visible'));
    setButtonInteractive(fabBackpack, enabled && !fabBackpack?.classList.contains('is-hidden'));
    syncToolHUDVisibility();
  }

  function canMovePlayer() {
    return gameInputEnabled
      && !pauseController.isOpen()
      && !cutsceneMachine.isActive()
      && !interventionTargeting.isActive()
      && !villageSession?.isMovementLocked?.();
  }

  // 12-04 list #3: walk-up prompts (ARIA, Calvin, neighbours, forage, exits,
  // yard objects, cottage stations) work in every phase while the player can
  // move, so they are no longer limited to PLANNING (or the cottage). Bed
  // cells stay PLANNING-only (setGridCellsEnabled below).
  function isProximityInteractionEnabled() {
    return proximityInteractionsEnabled({
      interactionMode: letItGrowInteractionMode,
      canMove: canMovePlayer(),
    });
  }

  function shouldShowToolHUD() {
    return Boolean(
      toolHUD
      && letItGrowInteractionMode
      && gameInputEnabled
      && !pauseController.isOpen()
      && !cutsceneMachine.isActive()
      && !interventionTargeting.isActive()
      && !backpackOpen
      && !cropPaletteOpen
      && !worldMapOpen
      && !inspectOpen
      && state.season.phase === PHASES.PLANNING
    );
  }

  function getSelectedTool() {
    return toolHUD?.getSelectedTool() ?? null;
  }

  function getSelectedToolId() {
    return getSelectedTool()?.id ?? null;
  }

  function syncPlayerTool() {
    scene.setPlayerTool?.(getSelectedToolId() ?? 'hand');
  }

  function syncToolHUDVisibility() {
    toolHUD?.setVisible(shouldShowToolHUD());
  }

  // RuneScape-style walk-then-act: a queued destination the player auto-walks
  // to, with an optional action fired on arrival. Manual input always wins;
  // arrivals re-validate zone and a caller-supplied predicate before acting.
  const walkAutopilot = createWalkAutopilot({
    getPosition: () => playerController.getState()?.position,
    getZoneId: () => getCurrentZoneId(),
    onUnreachable: ({ groundWalk }) => showToast(groundWalk ? 'Path blocked' : "You can't reach that.", 1500, 'info'),
  });

  // Town update (Nov 30): the ground ring under a click / tap walk target and
  // the "next thing to do" pointer, drawn into whichever scene is on screen.
  const worldGuides = createWorldGuides();
  let wayfindingDestination = null;
  let wayfindingPoint = null;
  const wayfindingChip = createWayfindingChip({
    onActivate: () => {
      if (!wayfindingPoint) return;
      queueRoutedWalk({ x: wayfindingPoint.x, z: wayfindingPoint.z, radius: 0.8, reachDistance: 1.2 });
    },
  });
  document.body.appendChild(wayfindingChip.element);
  sessionListeners.signal.addEventListener('abort', () => wayfindingChip.dispose(), { once: true });
  const minimap = createMinimap({
    container: document.getElementById('app') ?? document.body,
    onOpenWorldMap: () => toggleWorldMap(),
    onNavigate: (point) => walkToMinimapPoint(point),
    getForageSpots: (zoneId) => foragingSystem.getForagingSpots(zoneId),
  });

  function clearWalkTarget() {
    walkAutopilot.clear();
    worldGuides.setWalkTarget(null);
  }

  function getMovementVector(dt = 1 / 60) {
    let x = 0;
    let z = 0;
    const held = (id) => keymap.getKeys(id).some((key) => inputManager.isKeyHeld(key));
    if (held('move_left')) x -= 1;
    if (held('move_right')) x += 1;
    if (held('move_up')) z -= 1;
    if (held('move_down')) z += 1;

    const stick = touchStick.getVector();
    if (stick.active) {
      const stickMagnitude = Math.hypot(stick.x, stick.y);
      const keyMagnitude = Math.hypot(x, z);
      if (stickMagnitude >= keyMagnitude) {
        x = stick.x;
        z = stick.y;
      }
    }

    const activeZone = shouldRenderActiveZone() ? zoneManager.getActiveZoneInstance?.() : null;
    if (x === 0 && z === 0) {
      // Release the held-move yaw latch (village heading follow).
      activeZone?.getCameraInputAzimuth?.(false);
      // Zones with their own pathing (village tap-to-move) steer first.
      if (activeZone?.hasWalkTarget?.()) return activeZone.getMovementVector(dt);
      return walkAutopilot.getVector(dt);
    }
    clearWalkTarget();
    activeZone?.clearWalk?.();

    // Make movement camera-relative: rotate the raw input by the camera's
    // orbit angle so "up" always walks the way the camera faces, not fixed
    // world-north. At the default view (azimuth 0) this is the identity, so
    // the standard camera is unchanged. The village camera turns to follow
    // the gardener, so it hands back the yaw from when this move started
    // (held keys walk a straight line while the view swings round).
    const azimuth = activeZone?.getCameraInputAzimuth
      ? activeZone.getCameraInputAzimuth(true, { x, z })
      : activeZone?.getCameraAzimuth
        ? activeZone.getCameraAzimuth()
        : (scene.getCameraAzimuth?.() ?? 0);
    return cameraRelativeInput(x, z, azimuth);
  }

  // Camera orbit keys (Z / X by default) in the garden, Village and outer zones.
  // Half a turn every two seconds.
  const CAMERA_ORBIT_KEY_RATE = Math.PI / 2;
  function updateCameraOrbitKeys(dt, enabled) {
    const activeZone = shouldRenderActiveZone() ? zoneManager.getActiveZoneInstance?.() : null;
    activeZone?.setCameraOrbitEnabled?.(enabled);
    if (!enabled) return;
    const held = (id) => keymap.getKeys(id).some((key) => inputManager.isKeyHeld(key));
    const dir = (held('camera_left') ? 1 : 0) - (held('camera_right') ? 1 : 0);
    if (!dir) return;
    const delta = dir * CAMERA_ORBIT_KEY_RATE * Math.min(0.1, Math.max(0, dt));
    if (shouldRenderActiveZone()) activeZone?.orbitCamera?.(delta);
    else scene.orbitCamera?.(delta);
  }

  function getCellInteractionLabel(cellIndex) {
    const cell = state.season.grid[cellIndex];
    if (!cell || state.season.phase !== PHASES.PLANNING) {
      return 'Interact';
    }

    const activeTool = getSelectedTool();
    if (activeTool) {
      const availability = canUseTool(state, activeTool.id, cellIndex);
      if (!availability.valid) {
        return availability.reason || `Can't use ${activeTool.label} here`;
      }
      if (activeTool.id === 'plant' && state.selectedCropId) {
        const selectedCrop = getCropById(state.selectedCropId);
        return `Plant ${selectedCrop?.name ?? 'crop'}`;
      }
      return activeTool.label;
    }

    if (cell.cropId && !state.selectedCropId) {
      return 'Remove crop';
    }
    if (state.selectedCropId) {
      const crop = getCropById(state.selectedCropId);
      return crop ? `Plant ${crop.name}` : 'Plant crop';
    }
    return cropPaletteOpen ? 'Choose crop' : 'Open seed kit';
  }

  interactionSystem = new InteractionSystem(
    store,
    inputManager,
    playerController,
    scene.getGridLayout?.() ?? [],
    {
      getCellLabel: (cellIndex) => getCellInteractionLabel(cellIndex),
      onInteractCell: ({ cellIndex, source }) => handleCellInteraction(cellIndex, source),
    },
  );
  // The bed is rebuilt when the season's grid size changes (8x4 -> 8x6 -> 8x8
  // in Story); keep proximity interaction on the new cells.
  const unsubscribeBedResize = scene.onBedResize?.(() => {
    interactionSystem?.setGridLayout?.(scene.getGridLayout?.() ?? []);
  });
  if (unsubscribeBedResize) {
    sessionListeners.signal.addEventListener('abort', unsubscribeBedResize, { once: true });
  }
  zoneManager?.setSystems?.(getWorldSystems());
  zoneManager?.setInteractableRegistry?.({
    register(id, definition) {
      if (!definition?.position || definition.type === 'exit' || definition.type === 'forage' || definition.kind) {
        return null;
      }
      interactionSystem.registerInteractable(id, questController.decorateNpcInteractable(definition));
      return id;
    },
    unregister(id) {
      interactionSystem.unregisterInteractable(id);
    },
  });
  syncWorldInteractables();

  function syncInteractionPresentation() {
    const highlighted = interactionSystem.getHighlighted();
    const highlightedCellIndex = highlighted?.type === 'cell' ? highlighted.index : null;

    // Tick cooldown overlays every frame — runs even when no cell is highlighted
    toolHUD?.syncCooldowns(state.season?.toolCooldowns ?? {}, highlightedCellIndex);

    if (!shouldShowProximityPrompt({
      highlighted,
      interactionMode: letItGrowInteractionMode,
      canMove: canMovePlayer(),
      phase: state.season.phase,
    })) {
      scene.clearInteractionHighlight?.();
      interactionPrompt.hide();
      return;
    }

    if (highlighted.type === 'cell') {
      scene.setInteractionHighlight?.(highlighted.index, highlighted.pulse ?? 0.3);
    } else {
      scene.clearInteractionHighlight?.();
    }

    const inZone = shouldRenderActiveZone();
    const project = (point) => (inZone
      ? zoneManager.projectWorldPosition?.(point)
      : scene.projectWorldPosition?.(point));
    const projected = project(highlighted.anchor ?? highlighted.position);
    if (!projected?.visible) {
      interactionPrompt.hide();
      return;
    }

    interactionPrompt.update({
      x: projected.x,
      y: projected.y,
      label: highlighted.label,
      visible: true,
      avoid: playerScreenBox(project, inZone),
    });
  }

  // The gardener's on-screen box (feet to hat), so the prompt can step
  // around it instead of covering the animation. Zone rigs are drawn at
  // 1.35x the yard rig (head at 0.66 m in the yard, plus the hat).
  function playerScreenBox(project, inZone) {
    const position = playerController.getState?.()?.position;
    if (!position) return null;
    const headHeight = inZone ? 1.25 : 0.95;
    const feet = project({ x: position.x, y: 0, z: position.z });
    const head = project({ x: position.x, y: headHeight, z: position.z });
    if (!feet?.visible || !head) return null;
    const tall = Math.max(24, feet.y - head.y);
    return { x: feet.x, top: head.y, bottom: feet.y + 6, halfWidth: Math.max(20, tall * 0.38) };
  }

  // Calvin and ARIA wander past the bed and their prompt floats over its squares.
  // With a crop in hand, a click there plants the square behind the prompt
  // (E still works the prompt, and so does a click anywhere off the bed).
  function plantThroughPrompt(clientX, clientY) {
    if (state.season.phase !== PHASES.PLANNING || !state.selectedCropId || shouldRenderActiveZone()) return false;
    if (toolHUD && getSelectedToolId() !== 'plant') return false;
    if (interactionSystem.getHighlighted()?.type === 'cell') return false;
    const cellIndex = scene.raycastCell?.(clientX, clientY) ?? -1;
    return cellIndex >= 0 && handleCellInteraction(cellIndex, 'pointer');
  }

  function activateHighlightedInteraction(source) {
    if (!interactionSystem.interactHighlighted({ source })) {
      return false;
    }
    syncInteractionPresentation();
    return true;
  }

  function forageSpot(spot) {
    const result = foragingSystem.forage(spot.id);
    const payload = {
      ...result,
      spotId: spot.id,
      zoneId: getCurrentZoneId(),
    };
    if (!result.success) {
      showToast(result.message, 1800, 'info');
      return payload;
    }
    playSfx('forage');
    const summary = result.items.map((entry) => `${entry.count}x ${getItemDef(entry.itemId).name}`).join(', ');
    showToast(summary ? `Foraged ${summary}` : result.message, 2200, 'success');
    updateHUD();
    persistState();
    return payload;
  }

  function activateForageForSmoke(spotId = null) {
    const currentZone = getCurrentZoneId();
    const spots = foragingSystem.getForagingSpots(currentZone);
    const spot = spots.find((entry) => entry.id === spotId)
      ?? spots.find((entry) => entry.available)
      ?? spots[0];
    if (!spot) {
      return {
        success: false,
        items: [],
        xpGained: 0,
        message: `No foraging spots in ${currentZone}.`,
        zoneId: currentZone,
      };
    }
    return forageSpot(spot);
  }

  function showToast(message, durationMs = 2200, variant = 'info') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast-notification toast--${variant}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    setTimeout(() => {
      toast.classList.remove('is-visible');
      setTimeout(() => toast.remove(), 300);
    }, durationMs);
  }

  // Planting a row used to stack one toast per cell (28 a season in Free
  // Play). Plantings close together now share one toast that keeps a tally.
  let plantedToast = null;
  function showPlantedToast(cropInfo) {
    if (!toastContainer || !cropInfo) return;
    const HOLD_MS = 1600;
    if (!plantedToast || !plantedToast.el.isConnected) {
      const el = document.createElement('div');
      el.className = 'toast-notification toast--success toast--planted';
      toastContainer.appendChild(el);
      requestAnimationFrame(() => el.classList.add('is-visible'));
      plantedToast = { el, counts: new Map(), timer: null };
    }
    const entry = plantedToast.counts.get(cropInfo.id) ?? { crop: cropInfo, count: 0 };
    entry.count += 1;
    plantedToast.counts.set(cropInfo.id, entry);
    plantedToast.el.textContent = formatPlantedTally([...plantedToast.counts.values()]);
    clearTimeout(plantedToast.timer);
    const current = plantedToast;
    current.timer = setTimeout(() => {
      current.el.classList.remove('is-visible');
      setTimeout(() => current.el.remove(), 300);
      if (plantedToast === current) plantedToast = null;
    }, HOLD_MS);
  }

  function formatPlantedTally(entries) {
    if (entries.length === 1) {
      const [{ crop, count }] = entries;
      return `${crop.emoji} ${crop.name}${count > 1 ? ` ×${count}` : ''} planted`;
    }
    const total = entries.reduce((sum, entry) => sum + entry.count, 0);
    const icons = entries.slice(0, 4).map((entry) => `${entry.crop.emoji}×${entry.count}`).join(' ');
    return `${total} crops planted · ${icons}${entries.length > 4 ? ' …' : ''}`;
  }

  function spawnFloatingScore(cellIndex, total) {
    const layout = scene.getGridLayout?.();
    const cell = layout?.[cellIndex];
    if (!cell) return;
    const projected = scene.projectWorldPosition?.({ x: cell.x, y: cell.y + 0.25, z: cell.z });
    if (!projected?.visible) return;
    const host = viewport ?? document.getElementById('viewport');
    if (!host) return;
    const el = document.createElement('div');
    const rounded = Math.round(total * 10) / 10;
    el.textContent = `+${rounded}`;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = [
      'position:absolute', `left:${projected.x}px`, `top:${projected.y}px`,
      'transform:translate(-50%,-50%)', 'pointer-events:none', 'z-index:60',
      "font-family:'DM Mono',monospace", 'font-weight:600', 'font-size:20px',
      `color:${total >= 7 ? '#78b25b' : total >= 4 ? '#e8c84a' : '#d08a5a'}`,
      'text-shadow:0 1px 3px rgba(20,14,8,0.55)',
      'transition:transform 0.9s ease-out, opacity 0.9s ease-out', 'opacity:1',
    ].join(';');
    host.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = 'translate(-50%,-140%)';
      el.style.opacity = '0';
    });
    setTimeout(() => el.remove(), 950);
  }

  function triggerScreenShake() {
    const app = document.getElementById('app');
    if (!app) return;
    app.classList.remove('is-shaking');
    void app.offsetWidth;
    app.classList.add('is-shaking');
    setTimeout(() => app.classList.remove('is-shaking'), 250);
  }

  function playGardenerAction(kind, opts = {}) {
    const activeZone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
    if (activeZone?.playPlayerAction) {
      return activeZone.playPlayerAction(kind, opts);
    }
    return scene.playPlayerAction?.(kind, opts) ?? null;
  }

  function awardCampaignKeepsake(keepsakeId, meta = {}) {
    if (hasKeepsake(state.campaign, keepsakeId)) return null;
    const awarded = {
      id: keepsakeId,
      earnedAt: new Date().toISOString(),
      chapter: state.campaign.currentChapter,
      season: state.season.season,
      ...meta,
    };
    dispatch({
      type: Actions.AWARD_KEEPSAKE,
      payload: { awarded },
    });
    const keepsake = getKeepsakeById(keepsakeId);
    if (keepsake) {
      showToast(`Keepsake earned: ${keepsake.name}`, 2600);
    }
    playGardenerAction('celebrate');
    return awarded;
  }

  function persistState({ awardFirstSave = true } = {}) {
    // First Seed Packet is the garden's first save. Village travel and the
    // village autosave save too, but walking into the village earns nothing.
    if (awardFirstSave && !isInVillage() && !hasKeepsake(state.campaign, 'first_seed_packet')) {
      awardCampaignKeepsake('first_seed_packet');
    }
    saveGameSnapshot(state);
  }

  function finalizeHarvestProgression() {
    const awardedKeepsakes = produceState(Actions.REPLACE_STATE, (draft) => {
      const result = draft.season.harvestResult;
      if (!result) return [];

      const awarded = [];
      draft.season.newlyEarnedKeepsakes = [];
      // H4: older or hand-edited saves can carry non-array lists here.
      if (!Array.isArray(draft.campaign.keepsakes)) draft.campaign.keepsakes = [];
      if (!Array.isArray(draft.campaign.recipesCompleted)) draft.campaign.recipesCompleted = [];

      // One pantry unit per harvested cell (3 basil cells -> basil +3).
      // yieldList stays de-duplicated for recipes and the summary text.
      draft.campaign.pantry = addHarvestToPantry(draft.campaign.pantry, result);

      // Free Play: the harvest leaves compost scraps for the village bin (plant
      // matter per harvested or failed cell, dried leaves at season end). The
      // flag on the result stops a re-opened reveal from paying out twice.
      if (isSandboxRules(draft.campaign) && !result.compostScrapsAwarded) {
        const scraps = getHarvestCompostScraps(result);
        let inventoryState = draft.campaign.inventory;
        for (const [itemId, count] of Object.entries(scraps)) {
          if (count <= 0) continue;
          const added = addItemToInventoryState(inventoryState, itemId, count);
          if (added.success) inventoryState = added.inventory;
        }
        draft.campaign.inventory = inventoryState;
        result.compostScrapsAwarded = true;
        result.compostScraps = scraps;
      }

      for (const recipeId of result.recipeMatches ?? []) {
        if (!draft.campaign.recipesCompleted.includes(recipeId)) {
          draft.campaign.recipesCompleted.push(recipeId);
        }
      }

      const queueKeepsake = (keepsakeId, meta = {}) => {
        if (hasKeepsake(draft.campaign, keepsakeId)) return;
        const nextAwarded = {
          id: keepsakeId,
          earnedAt: new Date().toISOString(),
          chapter: draft.campaign.currentChapter,
          season: draft.season.season,
          ...meta,
        };
        draft.campaign.keepsakes.push(nextAwarded);
        draft.season.newlyEarnedKeepsakes.push(nextAwarded);
        awarded.push(nextAwarded);
      };

      if (draft.campaign.currentChapter === 8) {
        queueKeepsake('the_photo');
      }

      if (
        (result.recipeMatches ?? []).includes('moms_sauce')
        && draft.campaign.currentChapter >= 11
      ) {
        queueKeepsake('handwritten_sauce_card', { recipeId: 'moms_sauce' });
      }

      const lastEvent = draft.season.lastResolvedEvent;
      const eventSummary = draft.season.lastEventEffectSummary;

      if (
        lastEvent
        && /block party/i.test(`${lastEvent.title} ${lastEvent.description}`)
        && (result.recipeMatches?.length ?? 0) > 0
      ) {
        queueKeepsake('block_party_plate', { recipeId: result.recipeMatches[0] });
      }

      if (
        lastEvent
        && /frost/i.test(`${lastEvent.title} ${lastEvent.description}`)
        && (eventSummary?.negativeAffectedCount ?? 0) > 0
      ) {
        queueKeepsake('first_frost_marker', { eventId: lastEvent.id, eventTitle: lastEvent.title });
      }

      const rowAverages = getRowAverages(result.cellScores);
      const hadGardenFailure = rowAverages.some((avg) => avg > 0 && avg < 3);
      if (
        lastEvent
        && /phillies/i.test(`${lastEvent.title} ${lastEvent.description}`)
        && lastEvent.valence !== 'positive'
        && hadGardenFailure
      ) {
        queueKeepsake('onion_mans_scorecard', { eventId: lastEvent.id, eventTitle: lastEvent.title });
      }

      return awarded;
    });

    for (const awarded of awardedKeepsakes ?? []) {
      const keepsake = getKeepsakeById(awarded.id);
      if (keepsake) {
        showToast(`Keepsake earned: ${keepsake.name}`, 2600);
      }
    }
  }

  function updatePhaseDots() {
    if (!phaseDots) return;
    const currentIndex = PHASE_ORDER.indexOf(state.season.phase);
    phaseDots.innerHTML = PHASE_ORDER.map((phase, index) => {
      let cls = 'phase-dot';
      if (index < currentIndex) cls += ' phase-dot--done';
      else if (index === currentIndex) cls += ' phase-dot--active';
      return `<span class="${cls}" title="${getPhaseLabel(phase)}"></span>`;
    }).join('');
  }

  function getAdvanceLabel() {
    if (state.season.season === 'winter') return 'Continue';
    switch (state.season.phase) {
      case PHASES.PLANNING:
        return 'Start Season';
      case PHASES.TRANSITION:
        return 'Continue';
      case PHASES.LATE_SEASON:
        return canAdvance(state.season) ? 'Harvest' : 'Next';
      default:
        return 'Next';
    }
  }

  function pulseOnEnter(element, wasVisible) {
    if (!element || wasVisible) return;
    element.classList.remove('is-entering');
    void element.offsetWidth;
    element.classList.add('is-entering');
    setTimeout(() => element.classList.remove('is-entering'), 700);
  }

  // While the crop sheet is open, tell the scene which edge it covers so the
  // camera view slides the whole bed into the uncovered area (and back when
  // it closes). Measured every frame: the sheet animates and the window can
  // resize while it is open.
  let lastBedFocusKey = '';
  function syncBedFocusForSheets() {
    let insets = null;
    const sheet = cropPaletteOpen ? panelContainer?.querySelector('#crop-palette-panel') : null;
    const canvas = scene.canvas;
    if (sheet && canvas) {
      const canvasRect = canvas.getBoundingClientRect();
      insets = getSheetInsets(sheet.getBoundingClientRect(), canvasRect);
      if (insets) {
        // Keep the bed below whatever top HUD is still showing.
        let hudBottom = 0;
        for (const el of document.querySelectorAll('#hud .hud-left, #season-calendar, #phase-helper')) {
          if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
          const rect = el.getBoundingClientRect();
          // Only HUD that spans the free area's width blocks it; side cards don't.
          if (rect.width < canvasRect.width * 0.5 && insets.right) continue;
          hudBottom = Math.max(hudBottom, rect.bottom - canvasRect.top);
        }
        insets.top = Math.max(0, Math.round(hudBottom));
      }
    }
    const key = insets ? `${insets.top ?? 0}:${insets.right ?? 0}:${insets.bottom ?? 0}` : '';
    if (key === lastBedFocusKey) return;
    lastBedFocusKey = key;
    scene.setBedFocusInsets?.(insets);
    sessionLoop?.requestRender?.();
  }

  function closePalette() {
    const sheet = panelContainer?.querySelector('#crop-palette-panel');
    if (sheet) {
      sheet.classList.remove('is-open');
      setTimeout(() => sheet.remove(), 260);
    }
    cropPaletteOpen = false;
    syncToolHUDVisibility();
  }

  function closeBackpackPanel() {
    const sheet = panelContainer?.querySelector('#backpack-panel');
    if (sheet) {
      sheet.classList.remove('is-open');
      setTimeout(() => sheet.remove(), 260);
    }
    backpackOpen = false;
    backpackPanel = null;
    fabBackpack?.classList.remove('is-open');
    syncToolHUDVisibility();
  }

  function closeWorldMap() {
    const sheet = panelContainer?.querySelector('#world-map-panel');
    if (sheet) {
      sheet.classList.remove('is-open');
      setTimeout(() => sheet.remove(), 260);
    }
    worldMapOpen = false;
    syncToolHUDVisibility();
  }

  function closeInspectSheet() {
    const sheet = panelContainer?.querySelector('#inspect-sheet');
    if (sheet) {
      sheet.classList.remove('is-open');
      setTimeout(() => sheet.remove(), 220);
    }
    inspectOpen = false;
    syncToolHUDVisibility();
  }

  function ariaContext() {
    return { petCount: ariaPetCount, activity: scene.getAriaState?.()?.activity ?? null };
  }

  function petAriaNow() {
    const playerPos = playerController.getState()?.position ?? null;
    scene.petAria?.(playerPos);
    playGardenerAction('pet', { target: scene.getAriaState?.()?.position ?? null });
  }

  function openAriaSheet() {
    const payload = buildInspectPayload('aria', state, ariaContext());
    if (!payload) return false;
    closePanelSheets();
    petAriaNow();
    showInspectSheet(panelContainer, payload, {
      onClose: () => closeInspectSheet(),
      onPet: () => {
        ariaPetCount += 1;
        petAriaNow();
        if (audioInitialized) audioManager.playSFX('harvest_chime');
        return buildInspectPayload('aria', state, ariaContext());
      },
    });
    inspectOpen = true;
    syncToolHUDVisibility();
    return true;
  }

  function openInspectObject(itemId) {
    if (!panelContainer) return false;
    if (itemId === 'aria') return openAriaSheet();
    const payload = buildInspectPayload(itemId, state, { petCount: calvinPetCount });
    if (!payload) return false;
    closePanelSheets();
    if (itemId === 'calvin') {
      const playerPos = playerController.getState()?.position ?? null;
      scene.petCalvin?.(playerPos);
      zoneManager?.getActiveZoneInstance?.()?.petCalvin?.(playerPos);
      const calvinPos = zoneManager?.getActiveZoneInstance?.()?.getCalvinState?.()?.position
        ?? scene.getCalvinState?.()?.position
        ?? null;
      playGardenerAction('pet', { target: calvinPos });
    }
    showInspectSheet(panelContainer, payload, {
      onClose: () => closeInspectSheet(),
      onPet: itemId === 'calvin'
        ? () => {
            calvinPetCount += 1;
            const playerPos = playerController.getState()?.position ?? null;
            scene.petCalvin?.(playerPos);
            zoneManager?.getActiveZoneInstance?.()?.petCalvin?.(playerPos);
            const calvinPos = zoneManager?.getActiveZoneInstance?.()?.getCalvinState?.()?.position
              ?? scene.getCalvinState?.()?.position
              ?? null;
            playGardenerAction('pet', { target: calvinPos });
            if (audioInitialized) audioManager.playSFX('harvest_chime');
            return buildInspectPayload('calvin', state, { petCount: calvinPetCount });
          }
        : null,
    });
    inspectOpen = true;
    syncToolHUDVisibility();
    return true;
  }

  /** A sheet with nothing to pet: bed cells and scenery. */
  function openReadOnlySheet(payload) {
    if (!panelContainer || !payload) return false;
    closePanelSheets();
    showInspectSheet(panelContainer, payload, { onClose: () => closeInspectSheet() });
    inspectOpen = true;
    syncToolHUDVisibility();
    return true;
  }

  function closePanelSheets() {
    if (panelContainer) {
      panelContainer.innerHTML = '';
    }
    cropPaletteOpen = false;
    backpackOpen = false;
    worldMapOpen = false;
    inspectOpen = false;
    fabBackpack?.classList.remove('is-open');
    if (!interventionTargeting.isActive()) {
      scene.clearTargeting?.();
    }
    syncToolHUDVisibility();
  }

  function clearInterventionTargeting() {
    interventionTargeting.clear();
    panelContainer?.querySelector('#intervention-target-panel')?.remove();
  }

  function updateFAB() {
    if (!fab) return;
    if (isInVillage()) {
      fab.classList.remove('is-visible');
      setButtonInteractive(fab, false);
      fabWasVisible = false;
      if (fabPlant) {
        fabPlant.classList.remove('is-visible');
        setButtonInteractive(fabPlant, false);
        fabPlantWasVisible = false;
      }
      if (cropPaletteOpen) closePalette();
      fabBackpack?.classList.remove('is-hidden');
      setButtonInteractive(fabBackpack, gameInputEnabled && !cutsceneMachine.isActive());
      return;
    }
    if (!gameInputEnabled || cutsceneMachine.isActive() || interventionTargeting.isActive()) {
      fab.classList.remove('is-visible');
      setButtonInteractive(fab, false);
      fabWasVisible = false;
      if (fabPlant) {
        fabPlant.classList.remove('is-visible');
        setButtonInteractive(fabPlant, false);
        fabPlantWasVisible = false;
      }
      fabBackpack?.classList.add('is-hidden');
      setButtonInteractive(fabBackpack, false);
      return;
    }

    if (canAdvance(state.season)) {
      const wasVisible = fabWasVisible;
      const actionLabel = getAdvanceLabel();
      fab.classList.add('is-visible');
      fab.textContent = actionLabel;
      fab.dataset.uiRole = 'primary-action';
      fab.setAttribute('aria-describedby', 'phase-helper');
      fab.setAttribute('aria-label', phaseHelper?.textContent
        ? `${actionLabel}. ${phaseHelper.textContent}`
        : actionLabel);
      setButtonInteractive(fab, true);
      pulseOnEnter(fab, wasVisible);
      fabWasVisible = true;
    } else {
      fab.classList.remove('is-visible');
      // Keep the faded label current: after a Free Play rollover it still read
      // "Harvest" while the empty bed was waiting for its first crop.
      fab.textContent = getAdvanceLabel();
      setButtonInteractive(fab, false);
      fabWasVisible = false;
    }

    if (fabPlant) {
      if (state.season.phase === PHASES.PLANNING) {
        const wasVisible = fabPlantWasVisible;
        fabPlant.classList.add('is-visible');
        setButtonInteractive(fabPlant, true);
        pulseOnEnter(fabPlant, wasVisible);
        fabPlantWasVisible = true;
      } else {
        fabPlant.classList.remove('is-visible');
        setButtonInteractive(fabPlant, false);
        fabPlantWasVisible = false;
        if (cropPaletteOpen) closePalette();
      }
    }

    fabBackpack?.classList.remove('is-hidden');
    setButtonInteractive(fabBackpack, true);
  }

  function buildBackpackData() {
    return buildBackpackData_imported({
      state, inventory, craftingSystem, skillSystem, toolHUD,
      getItemDef, getCropById, getRecipeById, getRecipes,
      getKeepsakeById, getKeepsakeSlots, persistState,
      syncPlayerTool, showToast, updateHUD, store, Actions,
    });
  }


  function buildWinterReviewData() {
    return buildWinterReviewData_imported({ state, getCropById, getRecipes, getKeepsakeSlots });
  }

  function buildHarvestRecipeRewards(currentState = state) {
    return (currentState.season.harvestResult?.recipeMatches ?? []).map((recipeId) => {
      const recipe = getRecipeById(recipeId);
      return {
        id: recipeId,
        name: getProfileRecipeName(recipeId, recipe?.name, currentState.campaign),
        crops: (recipe?.crops ?? []).map((cropId) => {
          const crop = getCropById(cropId);
          return {
            id: cropId,
            name: crop?.name ?? cropId,
            short: crop?.short ?? cropId.slice(0, 4).toUpperCase(),
          };
        }),
      };
    });
  }


  function showBackpack(options = {}) {
    scene.clearTargeting?.();
    closePalette();
    closeWorldMap();
    closeInspectSheet();
    backpackPanel = showBackpackPanel(panelContainer, { ...buildBackpackData(), initialTab: options.initialTab }, () => {
      backpackPanel = null;
      backpackOpen = false;
      fabBackpack?.classList.remove('is-open');
      syncToolHUDVisibility();
    });
    backpackOpen = true;
    fabBackpack?.classList.add('is-open');
    syncToolHUDVisibility();
  }

  function showWorldMap() {
    scene.clearTargeting?.();
    closePalette();
    closeBackpackPanel();
    const model = buildWorldMapModel(state, getWorldSystems(), undefined, { includeVillage: Boolean(villageSession) });
    if (wayfindingDestination) model.objectiveZoneId = wayfindingDestination;
    showWorldMapPanel(panelContainer, model, (zoneId) => {
      closeWorldMap();
      // From the yard, the Village lands you on your plot's sidewalk exit,
      // the same as the "Back to village" button.
      if (zoneId === VILLAGE_ZONE_ID && villageSession && getCurrentZoneId() === 'player_plot') {
        void villageSession.enterVillage();
        return;
      }
      void travelToZone(zoneId);
    });
    worldMapOpen = true;
    syncToolHUDVisibility();
  }

  function toggleWorldMap() {
    if (interventionTargeting.isActive()) return;
    if (worldMapOpen) {
      closeWorldMap();
    } else {
      showWorldMap();
    }
  }

  function openWinterReviewOverlay() {
    setGameInputEnabled(false);
    scene.clearTargeting?.();
    closePanelSheets();
    const overlayContainer = document.getElementById('overlay-container');
    overlayContainer?.querySelector('#winter-review-overlay')?.remove();

    const mount = document.createElement('div');
    mount.id = 'winter-review-overlay';
    overlayContainer?.appendChild(mount);

    showWinterReview(mount, buildWinterReviewData(), {
      onViewBackpack: () => {
        showBackpack();
      },
      onContinue: () => {
        mount.remove();
        produceState(Actions.ADVANCE_PHASE, (draft) => {
          draft.season.winterReviewSeen = true;
          draft.season.phase = PHASES.TRANSITION;
        });
        updateHUD();
        persistState();
        setGameInputEnabled(true);
        openSeasonTransitionOverlay();
      },
    });
  }

  function getCellLabel(cellIndex) {
    const cols = state.season.gridCols ?? state.season.grid?.cols ?? 8;
    const row = Math.floor(cellIndex / cols) + 1;
    const col = (cellIndex % cols) + 1;
    return `R${row} · C${col}`;
  }

  // Intervention targeting delegated to intervention-targeting.js
  function finalizeInterventionChoice(interventionId, targetA, targetB) {
    interventionTargeting.finalize(interventionId, targetA, targetB);
  }
  function beginInterventionTargeting(interventionId) {
    interventionTargeting.begin(interventionId);
  }
  function handleInterventionTargetClick(cellIndex) {
    interventionTargeting.handleTargetClick(cellIndex);
  }

  function toggleBackpack() {
    if (interventionTargeting.isActive()) return;
    if (backpackOpen) {
      closeBackpackPanel();
    } else {
      showBackpack();
      fabBackpack?.classList.add('is-open');
    }
  }

  // K: the same side panel, on its Skills tab. Pressing K on the Skills tab
  // closes it; on any other tab it switches to Skills.
  function toggleSkills() {
    if (interventionTargeting.isActive()) return;
    if (backpackOpen && backpackPanel) {
      if (backpackPanel.getActiveTab() === 'skills') closeBackpackPanel();
      else backpackPanel.setActiveTab('skills');
      return;
    }
    showBackpack({ initialTab: 'skills' });
  }

  function openEventCard() {
    if (!interventionTargeting.isActive()) {
      scene.clearTargeting?.();
    }
    closePanelSheets();
    const event = state.season.eventActive;
    if (!event) {
      setGameInputEnabled(true);
      updateHUD();
      return;
    }

    if (event.valence === 'negative') {
      triggerScreenShake();
    }

    showEventCard(panelContainer, event, state.season.interventionTokens, (interventionId) => {
      if (interventionId === 'accept_loss') {
        finalizeInterventionChoice(interventionId);
        return;
      }
      beginInterventionTargeting(interventionId);
    });
  }

  function openHarvestReveal() {
    scene.clearTargeting?.();
    closePanelSheets();
    if (!state.season.harvestResult) {
      setGameInputEnabled(true);
      updateHUD();
      return;
    }

    hudScore?.classList.add('is-harvest-glow');

    // H4: a malformed save (non-array keepsakes, null newlyEarnedKeepsakes)
    // must never abort harvest with input still locked. Any throw while
    // building or showing the reveal restores input and the HUD.
    try {
      finalizeHarvestProgression();
      if (isSandboxRules(state.campaign)) {
        const result = state.season.harvestResult;
        const units = Object.values(result?.yieldCounts ?? {}).reduce((sum, n) => sum + n, 0)
          || (result?.yieldList?.length ?? 0);
        if (units > 0) {
          showToast('Crops are in the pantry. Sell them at the seed stand for coins.', 2800);
        }
      }
      showHarvestReveal(
        document.getElementById('overlay-container'),
        state.season.harvestResult,
        {
          keepsakes: asArray(state.season.newlyEarnedKeepsakes)
            .map((entry) => getKeepsakeById(entry?.id)).filter(Boolean),
          unlockedCount: asArray(state.campaign.keepsakes).length,
          totalKeepsakes: getKeepsakeSlots().length,
          recipeNames: (state.season.harvestResult.recipeMatches ?? [])
            .map((recipeId) => getProfileRecipeName(recipeId, getRecipeById(recipeId)?.name, state.campaign)),
          recipeRewards: buildHarvestRecipeRewards(state),
          onViewBackpack: () => {
            showBackpack();
            fabBackpack?.classList.add('is-open');
          },
        },
        () => {
          // The narrative trigger owns input once it has taken over; every other
          // path (including a throw anywhere in here) re-enables it.
          let handedOff = false;
          try {
            hudScore?.classList.remove('is-harvest-glow');

            persistState();

            if (state.season.phase === PHASES.HARVEST && canAdvance(state.season)) {
              const transitionResult = produceState(Actions.ADVANCE_PHASE, (draft) => advance(draft));
              updateHUD();
              persistState();

              if (transitionResult.advanced && transitionResult.trigger) {
                phaseRouter.handleNarrativeTrigger(transitionResult.trigger);
                handedOff = true;
              }
            }
          } catch (error) {
            console.error('[GOS] Harvest continue failed:', error);
          } finally {
            if (!handedOff) {
              setGameInputEnabled(true);
              updateHUD();
            }
          }
        },
      );
    } catch (error) {
      console.error('[GOS] Harvest reveal failed:', error);
      hudScore?.classList.remove('is-harvest-glow');
      setGameInputEnabled(true);
      updateHUD();
    }
  }

  function openSeasonTransitionOverlay() {
    scene.clearTargeting?.();
    const overlayContainer = document.getElementById('overlay-container');
    overlayContainer?.querySelector('#season-transition-overlay')?.remove();

    const isSandbox = isSandboxRules(state.campaign);
    // H3: chapter and season come from the save; keep them in range and
    // escape them before they reach innerHTML.
    const parsedChapter = Number.parseInt(state.campaign?.currentChapter, 10);
    const currentChapter = Number.isFinite(parsedChapter) && parsedChapter >= 1 ? parsedChapter : 1;
    const nextChapter = currentChapter + 1;
    const seasonId = state.season?.season;
    const seasonLabel = Object.prototype.hasOwnProperty.call(SEASON_LABELS, seasonId) ? SEASON_LABELS[seasonId] : 'The season';
    const campaignComplete = !isSandbox && nextChapter > 12;
    const nextSeasonLabel = getRotatedSeasonLabel(seasonId);

    const overlay = document.createElement('div');
    overlay.className = 'chapter-intro';
    overlay.id = 'season-transition-overlay';
    overlay.innerHTML = `
      <div class="chapter-num">Season Complete</div>
      <h2>${campaignComplete ? 'The Garden Stays' : isSandbox ? 'Season Complete' : `Chapter ${escapePaletteText(currentChapter)} Complete`}</h2>
      <p>
        ${campaignComplete
          ? 'All twelve chapters are done. Continue for the ending.'
          : isSandbox
            ? `${escapePaletteText(seasonLabel)} is finished. Continue into ${escapePaletteText(nextSeasonLabel)}.`
            : seasonId === 'winter'
              ? `Winter review is complete. Continue into Chapter ${escapePaletteText(nextChapter)} and ${escapePaletteText(nextSeasonLabel)}.`
              : `Late ${escapePaletteText(seasonLabel)} is finished. Continue into Chapter ${escapePaletteText(nextChapter)} and ${escapePaletteText(nextSeasonLabel)}.`}
      </p>
      <div class="tap-hint" style="margin-top:20px;margin-bottom:10px;">
        ${campaignComplete ? 'Tap continue for the ending' : 'Tap continue to roll into the next season'}
      </div>
      <div class="start-choice-actions">
        <button type="button" class="start-choice-btn start-choice-btn--primary" id="season-transition-continue">
          ${campaignComplete ? 'Continue' : isSandbox ? `Continue to ${escapePaletteText(nextSeasonLabel)}` : `Continue to Chapter ${escapePaletteText(nextChapter)}`}
        </button>
      </div>
    `;

    overlay.querySelector('#season-transition-continue')?.addEventListener('click', () => {
      overlay.style.animation = 'fadeOutIntro 0.25s ease-in both';
      setTimeout(() => {
        overlay.remove();
        setGameInputEnabled(true);
        phaseRouter.doAdvance();
      }, 220);
    });

    overlayContainer?.appendChild(overlay);
  }

  function showEndGameOverlay() {
    const overlayContainer = document.getElementById('overlay-container');
    overlayContainer?.querySelector('#campaign-recap-overlay')?.remove();
    const overlay = document.createElement('div');
    overlay.className = 'chapter-intro campaign-recap';
    overlay.id = 'campaign-recap-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Campaign complete');
    overlay.innerHTML = renderCampaignRecapHTML(buildCampaignRecap(state.campaign));
    overlay.querySelector('#btn-endgame-keep')?.addEventListener('click', () => {
      overlay.remove();
      produceState(Actions.REPLACE_STATE, (draft) => enterPostCampaignFreePlay(draft));
      persistState();
      setGameInputEnabled(true);
      updateHUD();
      showToast('Free Play: every crop is unlocked. Plant whatever you like.', 3200, 'success');
    });
    overlay.querySelector('#btn-endgame-menu')?.addEventListener('click', () => {
      persistState();
      overlay.remove();
      loop.stop();
      cleanupGame();
      remount();
    });
    overlayContainer?.appendChild(overlay);
    overlay.querySelector('#btn-endgame-keep')?.focus();
  }

  function updateHUD() {
    document.body.dataset.storyScreen = 'play';
    document.body.dataset.season = state.season.season ?? 'spring';
    document.body.dataset.phase = state.season.phase ?? '';
    document.body.dataset.zone = getCurrentZoneId();
    scene.setScenePhase?.(cutsceneMachine.isActive() ? 'CUTSCENE' : state.season.phase);
    syncWorldInteractables();

    syncToolHUDVisibility();

    if (hudChapter) hudChapter.textContent = isStoryActive(state.campaign) ? `Ch ${Math.min(state.campaign.currentChapter, 12)}` : 'Free Play';
    if (hudPhase) hudPhase.textContent = getPhaseLabel(state.season.phase);
    const planted = state.season.grid.filter((cell) => cell.cropId !== null).length;
    const inVillage = isInVillage();
    if (hudCrops) {
      hudCrops.textContent = `${planted} / ${state.season.grid.length}`;
      hudCrops.hidden = inVillage;
    }

    const scoreResult = state.season.harvestResult
      ?? scoreBed(state.season.grid, state.season.siteConfig, state.season.season, state.campaign.pantry);
    if (hudScore) {
      const scoreDisplay = formatHudScore(scoreResult.score);
      hudScore.textContent = scoreDisplay.text;
      const scoreWrap = hudScore.closest('.hud-score-wrap');
      if (scoreWrap) {
        // Phones hide the "Score" label, so an unscored bed showed a bare "--".
        // CSS hides the empty score there and shows the crop counter instead.
        scoreWrap.dataset.empty = String(scoreDisplay.empty);
        scoreWrap.hidden = inVillage;
      }
    }

    if (hudAction) {
      const advanceReady = gameInputEnabled
        && !cutsceneMachine.isActive()
        && !interventionTargeting.isActive()
        && canAdvance(state.season)
        && !inVillage;
      const visible = advanceReady && !fab;
      const actionLabel = getAdvanceLabel();
      hudAction.textContent = actionLabel;
      hudAction.setAttribute('aria-describedby', 'phase-helper');
      hudAction.setAttribute('aria-label', actionLabel);
      hudAction.classList.toggle('is-visible', visible);
      setButtonInteractive(hudAction, visible);
    }

    const seasonIcon = document.getElementById('hud-season-icon');
    if (seasonIcon) seasonIcon.textContent = SEASON_ICONS[state.season.season] || '🌱';

    const inBeatPhase = [PHASES.EARLY_SEASON, PHASES.MID_SEASON, PHASES.LATE_SEASON].includes(state.season.phase);
    if (inBeatPhase && state.season.eventActive && state.season.interventionChosen === null && gameInputEnabled && !cutsceneMachine.isActive()) {
      const existingCard = panelContainer?.querySelector('.event-card-sheet');
      if (!existingCard) {
        openEventCard();
      }
    }

    const tokensEl = document.getElementById('hud-tokens');
    if (tokensEl) {
      const inBeat = [PHASES.EARLY_SEASON, PHASES.MID_SEASON, PHASES.LATE_SEASON].includes(state.season.phase);
      tokensEl.style.display = inBeat ? '' : 'none';
      if (inBeat) {
        const remaining = state.season.interventionTokens ?? 0;
        tokensEl.innerHTML = Array.from({ length: 3 }, (_, index) =>
          `<span class="token-dot${index >= remaining ? ' spent' : ''}"></span>`
        ).join('');
      }
    }

    if (phaseHelper) {
      let helperText = '';
      phaseHelper.dataset.zone = getCurrentZoneId();
      phaseHelper.dataset.zoneLabel = getCurrentZoneName();

      const foraging = letItGrowInteractionMode ? getForagingSummary() : { available: 0 };
      const nextPhase = { EARLY_SEASON: PHASES.MID_SEASON, MID_SEASON: PHASES.LATE_SEASON, LATE_SEASON: PHASES.HARVEST }[state.season.phase];
      const helperZoneId = (inVillage || letItGrowInteractionMode) ? getCurrentZoneId() : 'player_plot';
      objectiveFallbackText = buildShortGoalText({
        phase: state.season.phase,
        season: state.season.season,
        sandbox: isSandboxRules(state.campaign),
        planted,
        bedSize: state.season.grid.length,
        nextPhaseLabel: nextPhase ? getPhaseLabel(nextPhase) : null,
      });
      helperText = buildObjectiveText({
        phase: state.season.phase,
        season: state.season.season,
        sandbox: isSandboxRules(state.campaign),
        planted,
        bedSize: state.season.grid.length,
        winterReviewSeen: Boolean(state.season.winterReviewSeen),
        zoneId: helperZoneId,
        zoneName: getCurrentZoneName(),
        forageAvailable: foraging.available ?? 0,
        nextPhaseLabel: nextPhase ? getPhaseLabel(nextPhase) : null,
        touch: globalThis.matchMedia?.('(pointer: coarse)').matches ?? false,
      });
      if (phaseHelper.textContent !== helperText) {
        phaseHelper.textContent = helperText;
        setObjectiveExpanded(false);
        markObjectiveFresh(helperText, { guide: Boolean(helperZoneId) && helperZoneId !== 'player_plot' });
      }
      phaseHelper.classList.toggle('is-visible', Boolean(helperText) && gameInputEnabled && !cutsceneMachine.isActive());
      scheduleObjectiveClampCheck();
    }

    if (hudAction?.classList.contains('is-visible')) {
      const actionLabel = getAdvanceLabel();
      hudAction.setAttribute('aria-label', phaseHelper?.textContent
        ? `${actionLabel}. ${phaseHelper.textContent}`
        : actionLabel);
    }

    updatePhaseDots();
    updateFAB();
    updateSeasonCalendar(state);
  }

  function showCropPalette() {
    scene.clearTargeting?.();
    closeBackpackPanel();
    closeWorldMap();
    if (toolHUD && letItGrowInteractionMode) {
      toolHUD.selectTool('plant');
      syncPlayerTool();
    }
    const crops = getCropsForChapter(state.campaign.currentChapter);
    const sheet = document.createElement('div');
    sheet.className = 'panel-sheet is-open';
    sheet.id = 'crop-palette-panel';
    sheet.innerHTML = `
      <div class="panel-handle"></div>
      <div class="palette-header">
        <div class="palette-title">Select Crop</div>
        <button type="button" class="palette-dismiss" id="palette-dismiss" aria-label="Dismiss crop palette">&times;</button>
      </div>
      <div class="palette-grid">
        ${crops.map((crop) => {
          const badgeColor = FACTION_BADGE_COLORS[crop.faction] || '#888';
          const badgeName = FACTION_NAMES[crop.faction] || crop.faction;
          const selected = state.selectedCropId === crop.id;
          const fit = crop.seasonalMultipliers?.[state.season.season] ?? 0;
          const fitLabel = fit >= 0.8 ? 'Great fit' : fit >= 0.5 ? 'OK fit' : 'Poor fit';
          const fitClass = fit >= 0.8 ? 'palette-fit--great' : fit >= 0.5 ? 'palette-fit--ok' : 'palette-fit--poor';
          // Pack crops carry author-written names, so every crop field is escaped.
          const name = escapePaletteText(crop.name);
          const moddedTag = crop.modded ? '<span class="palette-modded">Modded</span>' : '';
          return `
            <button type="button" class="palette-item ${selected ? 'is-selected' : ''}" data-crop="${escapePaletteText(crop.id)}" aria-label="${name}, ${escapePaletteText(badgeName)}, ${fitLabel}${crop.modded ? ', modded' : ''}">
              <div class="palette-emoji">${escapePaletteText(crop.emoji ?? '🌱')}</div>
              <div class="palette-name">${name}</div>
              <span class="palette-badge" style="--badge-color:${badgeColor};">${escapePaletteText(badgeName)}</span>
              <span class="palette-fit ${fitClass}">${fitLabel}</span>
              ${moddedTag}
            </button>
          `;
        }).join('')}
      </div>
    `;

    sheet.addEventListener('click', (event) => {
      if (event.target.closest('#palette-dismiss')) {
        closePalette();
        return;
      }

      const cropButton = event.target.closest('[data-crop]');
      if (!cropButton) return;
      dispatch({
        type: Actions.SET_SELECTED_CROP,
        payload: { cropId: cropButton.dataset.crop },
      });
      closePalette();
    });

    if (panelContainer) {
      panelContainer.innerHTML = '';
      panelContainer.appendChild(sheet);
    }
    cropPaletteOpen = true;
    syncToolHUDVisibility();
  }

  phaseRouter = createPhaseRouter({
    getState: () => state,
    isGameInputEnabled: () => gameInputEnabled,
    produceState,
    cutsceneMachine,
    clearSceneTargeting: () => {
      if (!interventionTargeting.isActive()) {
        scene.clearTargeting?.();
      }
    },
    setGameInputEnabled,
    showToast,
    updateHUD,
    persistState,
    openEventCard,
    openHarvestReveal,
    openSeasonTransitionOverlay,
    openWinterReviewOverlay,
    showEndGameOverlay,
  });

  function handleEquippedToolInteraction(cellIndex) {
    return applyToolToCell(getSelectedToolId(), cellIndex);
  }

  function applyToolToCell(activeToolId, cellIndex) {
    if (!activeToolId || cellIndex < 0) {
      return false;
    }

    const beforeState = store.getState();
    const beforeCell = beforeState.season.grid[cellIndex];
    const beforeCropId = beforeCell?.cropId ?? null;
    const result = executeToolAction(store, activeToolId, cellIndex);

    if (result.action === 'open_crop_picker') {
      showCropPalette();
      return true;
    }

    if (!result.success) {
      if (result.message) {
        showToast(result.message, 1500);
      }
      return false;
    }

    if (result.message && activeToolId !== 'plant') {
      showToast(result.message, activeToolId === 'plant' ? 1600 : 1700, result.action === 'inspect' ? 'info' : 'success');
    }
    playSfx(TOOL_SFX[activeToolId]);

    if (activeToolId === 'water') {
      scene.flashCell(cellIndex, 0x4f8fca, 320);
      playGardenerAction('water', { cellIndex });
    } else if (activeToolId === 'harvest') {
      scene.flashCell(cellIndex, 0xd0b24a, 320);
      playGardenerAction('harvest', { cellIndex });
    } else if (activeToolId === 'protect') {
      scene.flashCell(cellIndex, 0x88a1d8, 320);
      playGardenerAction('protect', { cellIndex });
    } else if (activeToolId === 'mulch') {
      scene.flashCell(cellIndex, 0x8b5d2c, 320);
      playGardenerAction('mulch', { cellIndex });
    } else {
      scene.flashCell(cellIndex, 0xe8c84a, 260);
    }

    if (activeToolId === 'plant' && beforeCropId == null && state.selectedCropId) {
      const cropInfo = getCropById(state.selectedCropId);
      if (cropInfo) {
        showPlantedToast(cropInfo);
      }
      scene.playPlantAction?.(cellIndex);
      try {
        const freshState = store.getState();
        const placed = scoreCell(cellIndex, freshState.season.grid, freshState.season.siteConfig ?? {}, freshState.season.season);
        if (placed && Number.isFinite(placed.total)) spawnFloatingScore(cellIndex, placed.total);
      } catch { /* score feedback is cosmetic — never block planting */ }
      if (
        cellIndex === 0
        && state.campaign.currentChapter === 1
        && !hasKeepsake(state.campaign, 'moms_trowel')
      ) {
        awardCampaignKeepsake('moms_trowel', { cellIndex, cropId: state.selectedCropId });
      }
    }

    return true;
  }

  function handleCellInteraction(cellIndex, source = 'pointer') {
    if (pauseController.isOpen()) return false;
    if (!gameInputEnabled || cutsceneMachine.isActive()) return false;
    // A stale mesh index (bed resized, grid shorter than bed.cellMeshes) must
    // be a no-op, not a TypeError on grid[cellIndex].cropId. -1 (a miss) keeps
    // its palette behaviour below. Bug pass 2026-11-25.
    if (cellIndex >= 0 && !state.season.grid?.[cellIndex]) return false;

    if (interventionTargeting.isActive()) {
      handleInterventionTargetClick(cellIndex);
      return true;
    }

    if (state.season.phase !== PHASES.PLANNING) return false;

    if (toolHUD && letItGrowInteractionMode) {
      const handled = handleEquippedToolInteraction(cellIndex);
      if (handled) {
        updateHUD();
      }
      return handled;
    }

    if (cellIndex < 0) {
      if (!cropPaletteOpen) {
        showCropPalette();
        return true;
      }
      return false;
    }

    const cell = state.season.grid[cellIndex];
    if (cell.cropId && !state.selectedCropId) {
      dispatch({
        type: Actions.REMOVE_CROP,
        payload: { cellIndex },
      });
      showToast('Crop removed', 1400);
    } else if (state.selectedCropId) {
      const cropInfo = getCropById(state.selectedCropId);
      dispatch({
        type: Actions.PLANT_CROP,
        payload: { cellIndex, cropId: state.selectedCropId },
      });
      scene.flashCell(cellIndex, 0x4a9a4a, 350);
      if (cropInfo) {
        showPlantedToast(cropInfo);
      }
      scene.playPlantAction?.(cellIndex);
      if (
        cellIndex === 0
        && state.campaign.currentChapter === 1
        && !hasKeepsake(state.campaign, 'moms_trowel')
      ) {
        awardCampaignKeepsake('moms_trowel', { cellIndex, cropId: state.selectedCropId });
      }
    } else {
      showCropPalette();
      return true;
    }

    updateHUD();
    return true;
  }

  function handleViewportSelection(clientX, clientY) {
    const inZone = shouldRenderActiveZone();
    // Zone scenes hide the yard; never pick bed cells through them.
    // A tap squarely on a priority figure (ARIA) beats the bed cell behind it.
    if (!inZone && !interventionTargeting.isActive()) {
      const priority = findTapTargets(clientX, clientY, TAP_PRIORITY_PX, (entry) => entry.tap?.priority);
      if (priority && tryTapToWalk(clientX, clientY, priority)) return;
    }
    const cellIndex = inZone ? -1 : scene.raycastCell(clientX, clientY);
    if (cellIndex >= 0 || interventionTargeting.isActive()) {
      handleCellInteraction(cellIndex, 'pointer');
      return;
    }
    if (tryTapToWalk(clientX, clientY)) return;
    if (!inZone) handleCellInteraction(cellIndex, 'pointer');
  }

  // ── Click / tap to walk (Nov 30 town update) ───────────────────────────
  // A click or tap that misses the bed walks the gardener there. Tapping an
  // NPC, sign, forage spot or exit walks up to it and then uses it. Bed cells
  // keep their tap-to-plant / tool behaviour, WASD and the stick cancel the
  // walk (getMovementVector), and a drag (camera orbit) never counts as a tap.
  const TAP_DRAG_TOLERANCE_PX = 10;
  const TAP_PRIORITY_PX = 36;
  const DEFAULT_TAP_HEIGHTS = [0.3, 1.0];
  let tapPointerDown = null;

  function handleTapPointerDown(event) {
    if (!event.isPrimary) return;
    tapPointerDown = { x: event.clientX, y: event.clientY, at: performance.now() };
  }

  function wasDragGesture(clientX, clientY) {
    if (!tapPointerDown) return false;
    return Math.hypot(clientX - tapPointerDown.x, clientY - tapPointerDown.y) > TAP_DRAG_TOLERANCE_PX;
  }

  function clampToZoneBounds(point, zoneId = getCurrentZoneId()) {
    const bounds = movementBoundsFor(zoneId);
    if (!bounds) return point;
    const margin = 0.3;
    return {
      x: Math.min(bounds.maxX - margin, Math.max(bounds.minX + margin, point.x)),
      z: Math.min(bounds.maxZ - margin, Math.max(bounds.minZ + margin, point.z)),
    };
  }

  function raycastWalkGround(clientX, clientY) {
    if (shouldRenderActiveZone()) {
      const zone = zoneManager?.getActiveZoneInstance?.();
      const element = zoneManager?.renderer?.domElement ?? scene.getRenderer?.()?.domElement;
      return raycastGroundPlane(zone?.camera, element, clientX, clientY);
    }
    return scene.raycastGround?.(clientX, clientY) ?? null;
  }

  // Walk around blockers (bed, houses) instead of grinding into them: plan
  // corner waypoints, then hand each leg to the straight-line autopilot.
  function queueRoutedWalk({ x, z, radius = 0.12, reachDistance = 0, onArrive = null, stillValid = null, reportBlocked = false }) {
    const zoneId = getCurrentZoneId();
    syncCalvinInteractable(zoneId);
    syncAriaInteractable(zoneId);
    const start = playerController.getState()?.position ?? null;
    // The Village paths over its own walk grid (turned houses, plots, seams).
    const villageRoute = start && shouldRenderActiveZone()
      ? zoneManager?.getActiveZoneInstance?.()?.planPathTo?.({ x, z })
      : null;
    const route = villageRoute?.length
      ? [...villageRoute, { x, z }]
      : start
        ? planWalkRoute(start, { x, z }, movementBlockersFor(zoneId), {
          clearance: WALK_CLEARANCE,
          bounds: movementBoundsFor(zoneId),
        })
        : [{ x, z }];
    // The Village's own tap walk steers first, so it must not outlive this one.
    if (villageRoute) zoneManager?.getActiveZoneInstance?.()?.clearWalk?.();
    const marker = { x, z };
    const stepTo = (index) => {
      const point = route[index];
      const last = index >= route.length - 1;
      walkAutopilot.queue(last
        ? { x, z, radius, reachDistance, onArrive, stillValid, reportBlocked }
        : { x: point.x, z: point.z, radius: 0.3, reachDistance: 0.6, onArrive: () => stepTo(index + 1), stillValid, reportBlocked });
      worldGuides.setWalkTarget(walkAutopilot.hasTarget() ? marker : null);
    };
    stepTo(0);
  }

  // A click on the minimap walks there. It hands over zone-local points, so a
  // streamed chunk's are moved back into the world first. The Village (and the
  // chunks it hosts) plans on its own grid; other zones use the routed walk.
  function walkToMinimapPoint(point) {
    if (!canMovePlayer()) return;
    const hosted = hostedZone(getCurrentZoneId());
    const spot = hosted ? toChunkWorld(point, hosted.offset) : point;
    const zone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
    clearWalkTarget();
    if (zone?.walkTo) {
      if (!zone.walkTo(spot)) {
        showToast('Path blocked', 1500, 'info');
        return;
      }
    } else {
      const zoneId = getCurrentZoneId();
      const player = playerController.getState()?.position ?? spot;
      const walkable = clampToZoneBounds(
        standBesideBlocker(spot, player, movementBlockersFor(zoneId), WALK_CLEARANCE, movementBoundsFor(zoneId)),
      );
      queueRoutedWalk({ x: walkable.x, z: walkable.z, radius: 0.12, reportBlocked: true });
    }
    playSfx('ui_click');
  }

  function walkToInteractable(entry, source = 'tap') {
    const radius = entry.type === 'cell' ? BED_CELL_ARRIVE_RADIUS : interactableArriveRadius(entry, movementBlockersFor(getCurrentZoneId()));
    const target = entry.position;
    queueRoutedWalk({
      x: target.x,
      z: target.z,
      radius,
      reachDistance: (entry.radius ?? 0.8) + 0.4,
      onArrive: () => entry.onInteract?.({ source, store, target: entry }),
      stillValid: () => ((entry.id?.startsWith?.('inspect:') || entry.id?.startsWith?.('cottage:'))
        ? canMovePlayer()
        : (isProximityInteractionEnabled() || state.season.phase === PHASES.PLANNING)),
    });
  }

  // Hit-test interactables at foot and chest height, so tapping a figure's
  // body (not just its feet) picks it on a phone.
  function findTapTargets(clientX, clientY, maxDistancePx = 46, accept = null) {
    const host = viewport ?? document.getElementById('viewport');
    const rect = host?.getBoundingClientRect?.();
    if (!rect) return null;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const inZone = shouldRenderActiveZone();
    const project = (position) => (inZone
      ? zoneManager.projectWorldPosition?.(position)
      : scene.projectWorldPosition?.(position));
    let best = null;
    interactionSystem.listInteractables().forEach((entry) => {
      if (typeof entry.onInteract !== 'function' || !entry.position) return;
      if (accept && !accept(entry)) return;
      (entry.tap?.heights ?? DEFAULT_TAP_HEIGHTS).forEach((y) => {
        const projected = project({ x: entry.position.x, y, z: entry.position.z });
        if (!projected?.visible) return;
        const distance = Math.hypot(projected.x - px, projected.y - py);
        if (distance <= maxDistancePx && (!best || distance < best.distance)) best = { entry, distance };
      });
    });
    return best?.entry ?? null;
  }

  let lastTapDebug = null;
  function isTapAwayFromHighlighted(position, thresholdPx = 80) {
    if (!position || !canMovePlayer() || getCurrentZoneId() === VILLAGE_ZONE_ID) return false;
    const highlighted = interactionSystem.getHighlighted?.();
    if (!highlighted || highlighted.type === 'cell' || !highlighted.position) return false;
    const host = viewport ?? document.getElementById('viewport');
    const rect = host?.getBoundingClientRect?.();
    if (!rect) return false;
    const px = position.clientX - rect.left;
    const py = position.clientY - rect.top;
    const inZone = shouldRenderActiveZone();
    let nearest = Infinity;
    [0.3, 1.0].forEach((y) => {
      const point = { x: highlighted.position.x, y, z: highlighted.position.z };
      const projected = inZone ? zoneManager.projectWorldPosition?.(point) : scene.projectWorldPosition?.(point);
      if (projected?.visible) nearest = Math.min(nearest, Math.hypot(projected.x - px, projected.y - py));
    });
    return nearest > thresholdPx;
  }

  function tryTapToWalk(clientX, clientY, preferred = null) {
    if (!canMovePlayer()) return false;
    if (getCurrentZoneId() === VILLAGE_ZONE_ID) return false;
    if (wasDragGesture(clientX, clientY)) return true; // swallow: it was a camera drag
    const near = preferred ?? findTapTargets(clientX, clientY);
    const isDirectTarget = Boolean(near?.id?.startsWith?.('inspect:') || near?.id?.startsWith?.('cottage:'));
    if (near && (state.season.phase === PHASES.PLANNING || isDirectTarget)) {
      lastTapDebug = { clientX, clientY, target: near.id ?? near.npcId ?? near.type ?? 'entry' };
      const pos = playerController.getState()?.position;
      const dist = pos ? Math.hypot(near.position.x - pos.x, near.position.z - pos.z) : Infinity;
      if (isDirectTarget && dist <= (near.radius ?? 1.2) + 0.45) {
        clearWalkTarget();
        near.onInteract?.({ source: 'tap', store, target: near });
      } else {
        walkToInteractable(near);
      }
      return true;
    }
    if (state.season.phase === PHASES.PLANNING) {
      lastTapDebug = { clientX, clientY, target: null };
    }
    const ground = raycastWalkGround(clientX, clientY);
    if (!ground) return false;
    const walkable = clampToZoneBounds(standableWalkPoint(ground.x, ground.z));
    queueRoutedWalk({ x: walkable.x, z: walkable.z, radius: 0.12, reportBlocked: true });
    if (audioInitialized) audioManager.playSFX('ui_click');
    return true;
  }

  if (viewport) {
    viewport.addEventListener('pointerdown', handleTapPointerDown, { capture: true, signal: sessionListeners.signal });
  }

  // ── RuneScape-style right-click menu (Story and Free Play) ─────────────
  // Bed cells sit inside the collision blocker, so the player can never stand
  // on one. Cell actions walk round to the nearest bed edge that can reach the
  // cell (bedEdgeForCell). Reach 2.75 covers the farthest row (2.35) with margin.
  const WALK_CLEARANCE = 0.25; // player radius 0.18 + margin
  const BED_CELL_ARRIVE_RADIUS = 1.5;
  const BED_CELL_REACH = 2.75;

  function standableWalkPoint(x, z) {
    return nearestPointOutsideBlockers(x, z, movementBlockersFor(getCurrentZoneId()), WALK_CLEARANCE);
  }

  const worldContextMenu = createWorldContextMenu({
    onOutsideDismiss: (event) => {
      if (event?.target && viewport?.contains(event.target)) {
        armViewportClickSuppression(event);
      }
    },
  });

  // Where to stand to reach a bed cell: null when it is already in reach,
  // otherwise the nearest spot on the bed's edge that reaches it.
  function bedEdgeForCell(cell) {
    const player = playerController.getState()?.position;
    if (player && Math.hypot(cell.x - player.x, cell.z - player.z) <= BED_CELL_ARRIVE_RADIUS) return null;
    const bed = movementBlockersFor(getCurrentZoneId()).find((b) => (
      cell.x >= b.minX && cell.x <= b.maxX && cell.z >= b.minZ && cell.z <= b.maxZ
    ));
    if (!bed || !player) return { x: cell.x, z: cell.z };
    return [
      { x: cell.x, z: bed.maxZ + WALK_CLEARANCE },
      { x: cell.x, z: bed.minZ - WALK_CLEARANCE },
      { x: bed.minX - WALK_CLEARANCE, z: cell.z },
      { x: bed.maxX + WALK_CLEARANCE, z: cell.z },
    ]
      .filter((spot) => Math.hypot(spot.x - cell.x, spot.z - cell.z) <= BED_CELL_REACH)
      .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0]
      ?? { x: cell.x, z: cell.z };
  }

  function buildCellMenuOptions(cellIndex) {
    const options = [];
    const cell = state.season.grid[cellIndex];
    if (!cell) return options;

    const layout = scene.getGridLayout?.();
    const cellPosition = layout?.[cellIndex] ?? null;
    const cropName = cell.cropId ? (getCropById(cell.cropId)?.name ?? 'crop') : null;

    // Deferred actions must still be legal when the walk ends, not just when
    // the menu was built — the phase can advance mid-walk.
    const phaseAtBuild = state.season.phase;
    const cellActionStillValid = () => state.season.phase === phaseAtBuild;

    const walkThenRun = (action) => {
      if (!cellPosition) {
        if (cellActionStillValid()) action();
        return;
      }
      const stand = bedEdgeForCell(cellPosition);
      if (!stand) {
        if (cellActionStillValid()) action();
        return;
      }
      queueRoutedWalk({
        x: stand.x,
        z: stand.z,
        radius: 0.3,
        reachDistance: 0.8,
        onArrive: action,
        stillValid: cellActionStillValid,
      });
    };
    const walkThenApplyTool = (toolId) => walkThenRun(() => {
      if (applyToolToCell(toolId, cellIndex)) updateHUD();
    });

    if (state.season.phase === PHASES.PLANNING) {
      if (!cell.cropId) {
        const selectedCrop = state.selectedCropId ? getCropById(state.selectedCropId) : null;
        options.push({
          verb: 'Plant',
          target: selectedCrop?.name ?? '…',
          onSelect: () => {
            if (selectedCrop) walkThenApplyTool('plant');
            else showCropPalette();
          },
        });
      }

      [
        ['water', 'Water', cropName],
        ['harvest', 'Harvest', cropName],
        ['protect', 'Protect', cropName],
        ['mulch', 'Mulch', null],
      ].forEach(([toolId, verb, target]) => {
        if (toolId !== 'mulch' && !cell.cropId) return;
        const availability = canUseTool(state, toolId, cellIndex);
        if (availability.valid) {
          options.push({ verb, target, onSelect: () => walkThenApplyTool(toolId) });
        } else if (availability.reason) {
          options.push({ verb, target, disabled: true, hint: availability.reason });
        }
      });

      if (cell.cropId) {
        options.push({
          verb: 'Remove',
          target: cropName,
          onSelect: () => walkThenRun(() => {
            if (!state.season.grid[cellIndex]?.cropId) return;
            dispatch({ type: Actions.REMOVE_CROP, payload: { cellIndex } });
            showToast('Crop removed', 1400);
            updateHUD();
          }),
        });
      }
    }

    options.push({
      verb: 'Inspect',
      target: cropName ?? 'Soil',
      onSelect: () => openReadOnlySheet(buildBedCellPayload(cellIndex, state)),
    });

    return options;
  }

  function findInteractablesNearScreenPoint(clientX, clientY, maxDistancePx = 48) {
    const host = viewport ?? document.getElementById('viewport');
    const rect = host?.getBoundingClientRect?.();
    if (!rect) return [];
    const pointX = clientX - rect.left;
    const pointY = clientY - rect.top;
    const project = (position) => (shouldRenderActiveZone()
      ? zoneManager.projectWorldPosition?.(position)
      : scene.projectWorldPosition?.(position));

    return interactionSystem.listInteractables()
      .map((entry) => {
        let distancePx = Infinity;
        (entry.tap?.heights ?? DEFAULT_TAP_HEIGHTS).forEach((y) => {
          const projected = project({ x: entry.position.x, y, z: entry.position.z });
          if (!projected?.visible) return;
          distancePx = Math.min(distancePx, Math.hypot(projected.x - pointX, projected.y - pointY));
        });
        return distancePx <= maxDistancePx ? { entry, distancePx } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.distancePx - b.distancePx);
  }

  function findSceneryAtScreenPoint(clientX, clientY) {
    const host = viewport ?? document.getElementById('viewport');
    const rect = host?.getBoundingClientRect?.();
    if (!rect) return [];
    const zoneId = getCurrentZoneId();
    const hosted = hostedZone(zoneId);
    const inZone = shouldRenderActiveZone();
    return findSceneryNear(
      getSceneryForZone(zoneId),
      { x: clientX - rect.left, y: clientY - rect.top },
      (point) => {
        const world = hosted ? { ...toChunkWorld(point, hosted.offset), y: point.y } : point;
        return inZone ? zoneManager.projectWorldPosition?.(world) : scene.projectWorldPosition?.(world);
      },
    );
  }

  function openWorldContextMenu(clientX, clientY) {
    if (!gameInputEnabled || pauseController.isOpen() || cutsceneMachine.isActive() || interventionTargeting.isActive()) {
      return false;
    }

    const options = [];
    const inZone = shouldRenderActiveZone();

    if (!inZone) {
      const cellIndex = scene.raycastCell(clientX, clientY);
      if (cellIndex >= 0) options.push(...buildCellMenuOptions(cellIndex));
    }

    // Same gate as the walk-up prompt and click-to-walk, and the same route
    // round the bed and houses (walkToInteractable).
    findInteractablesNearScreenPoint(clientX, clientY).slice(0, 4).forEach(({ entry }) => {
      const isDirect = Boolean(entry.id?.startsWith?.('inspect:') || entry.id?.startsWith?.('cottage:'));
      if (!isDirect && !isProximityInteractionEnabled() && state.season.phase !== PHASES.PLANNING) return;
      options.push({
        verb: interactionSystem.resolveLabel(entry),
        onSelect: () => walkToInteractable(entry, 'context-menu'),
      });
    });

    // Scenery is look-only, so it opens from where you stand.
    findSceneryAtScreenPoint(clientX, clientY).forEach((entry) => {
      options.push({
        verb: 'Inspect',
        target: entry.name,
        onSelect: () => openReadOnlySheet(buildSceneryPayload(entry, state.season.season)),
      });
    });

    const ground = raycastWalkGround(clientX, clientY);
    if (ground) {
      // Clicks onto the bed (or any blocker) walk to its edge instead of
      // grinding against the wall until the stall timeout fires.
      const village = inZone ? zoneManager?.getActiveZoneInstance?.() : null;
      const walkable = clampToZoneBounds(standableWalkPoint(ground.x, ground.z));
      options.push({
        verb: 'Walk here',
        onSelect: () => {
          clearWalkTarget();
          if (village?.walkTo) village.walkTo({ x: ground.x, z: ground.z });
          else queueRoutedWalk({ x: walkable.x, z: walkable.z, radius: 0.12, reportBlocked: true });
        },
      });
    }

    if (!options.length) return false;
    options.push({ verb: 'Cancel', onSelect: () => {} });

    if (audioInitialized) audioManager.playSFX('ui_click');
    return worldContextMenu.open({ x: clientX, y: clientY, options });
  }

  function handleViewportContextMenu(event) {
    event.preventDefault();
    openWorldContextMenu(event.clientX, event.clientY);
  }

  // Touch: long-press opens the same menu (500ms hold, cancelled by drift).
  let longPressState = null;
  let suppressNextViewportClick = false;
  let suppressionArmingEvent = null;

  // One-shot, event-anchored (not timer-based): the flag survives until the
  // armed gesture's click arrives, or until a NEW pointerdown proves that
  // click will never reach the viewport. A held long-press can no longer
  // outlive a timer window and leak its trailing click into the game.
  function armViewportClickSuppression(event = null) {
    suppressNextViewportClick = true;
    suppressionArmingEvent = event;
  }

  // Capture-phase: the click that trails a long-press or a menu-dismissing
  // pointerdown (implicit pointer capture routes it to the viewport) must
  // not reach the select handlers.
  function handleViewportClickCapture(event) {
    if (!suppressNextViewportClick) return;
    suppressNextViewportClick = false;
    suppressionArmingEvent = null;
    event.preventDefault();
    event.stopPropagation();
  }

  function handleViewportPointerDownCapture(event) {
    if (!suppressNextViewportClick || event === suppressionArmingEvent) return;
    suppressNextViewportClick = false;
    suppressionArmingEvent = null;
  }

  function cancelLongPress() {
    if (!longPressState) return;
    clearTimeout(longPressState.timer);
    longPressState = null;
  }

  function handleViewportPointerDownForMenu(event) {
    if (event.button === 2) {
      // Preserve the control that had keyboard focus so Escape can restore it
      // after a mouse-opened context menu closes.
      event.preventDefault();
      return;
    }
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    cancelLongPress();
    const { clientX, clientY, pointerId } = event;
    longPressState = {
      pointerId,
      x: clientX,
      y: clientY,
      timer: setTimeout(() => {
        longPressState = null;
        if (openWorldContextMenu(clientX, clientY)) {
          armViewportClickSuppression(null);
        }
      }, 500),
    };
  }

  function handleViewportPointerMoveForMenu(event) {
    if (!longPressState || event.pointerId !== longPressState.pointerId) return;
    if (Math.hypot(event.clientX - longPressState.x, event.clientY - longPressState.y) > 12) {
      cancelLongPress();
    }
  }

  if (viewport) {
    viewport.addEventListener('contextmenu', handleViewportContextMenu);
    viewport.addEventListener('pointerdown', handleViewportPointerDownForMenu);
    viewport.addEventListener('pointerdown', handleViewportPointerDownCapture, true);
    viewport.addEventListener('pointermove', handleViewportPointerMoveForMenu);
    viewport.addEventListener('pointerup', cancelLongPress);
    viewport.addEventListener('pointercancel', cancelLongPress);
    viewport.addEventListener('click', handleViewportClickCapture, true);
  }

  // Zone changes (both travelToZone and exit-trigger transitions dispatch
  // ZONE_CHANGED) and phase advances invalidate any open menu and queued
  // walk — their options and destinations were built for the old context.
  const unsubscribeMenuInvalidation = store.subscribe((nextState, action) => {
    if (action?.type === Actions.ZONE_CHANGED) {
      clearWalkTarget();
      worldContextMenu?.close();
    } else if (action?.type === Actions.ADVANCE_PHASE) {
      worldContextMenu?.close();
    }
  });
  // ── End right-click menu ───────────────────────────────────────────────

  inputManager.on('select_cell', ({ source, position }) => {
    // Phones used to fire the highlighted prompt (e.g. "Travel: Your Garden")
    // on a tap anywhere, which made tapping an NPC across the street leave the
    // zone. Now a tap well away from a non-bed prompt is a tap-to-walk.
    if (source === 'touch' && isTapAwayFromHighlighted(position)) {
      if (getCurrentZoneId() === VILLAGE_ZONE_ID) return;
      handleViewportSelection(position.clientX, position.clientY);
      return;
    }
    if ((source === 'keyboard' || source === 'touch') && activateHighlightedInteraction(source)) {
      return;
    }
    if (source === 'keyboard') return;
    // The village owns taps on the shared canvas (tap-to-move); the hidden
    // garden scene must not pick bed cells behind it.
    if (getCurrentZoneId() === VILLAGE_ZONE_ID) return;
    handleViewportSelection(position.clientX, position.clientY);
  });

  inputManager.on('interact', ({ source }) => {
    if (source === 'keyboard') {
      activateHighlightedInteraction(source);
    }
  });

  ['move_up', 'move_down', 'move_left', 'move_right'].forEach((actionName) => {
    inputManager.on(actionName, (payload) => {
      payload.preventDefault();
    });
  });

  inputManager.on('cancel', (payload) => {
    const { event } = payload;
    if (interventionTargeting.isActive()) {
      payload.preventDefault();
      clearInterventionTargeting();
      setGameInputEnabled(false);
      openEventCard();
      return;
    }

    const activeReadOnlySheet = panelContainer?.querySelector('#season-journal-sheet, #story-log-sheet, #bug-reports-sheet');
    if (event?.key === 'Escape' && activeReadOnlySheet) {
      payload.preventDefault();
      activeReadOnlySheet.querySelector('[data-close="true"]')?.click();
      return;
    }

    // Esc closes only the top-most sheet; it reaches pause (next binding on
    // the same key) only when nothing is open. Without this, pause's own
    // "close every sheet" ran too and one Esc closed the crop picker AND
    // opened the pause menu.
    if (event?.key !== 'Escape') return;
    const layer = topEscapeLayer({
      pauseOpen: pauseController.isOpen(),
      cutsceneActive: cutsceneMachine.isActive(),
      inspectOpen,
      cropPaletteOpen,
      backpackOpen,
      worldMapOpen,
    });
    if (!layer) return;
    payload.preventDefault();
    if (layer === 'inspect-sheet') closeInspectSheet();
    else if (layer === 'crop-palette') closePalette();
    else if (layer === 'backpack') closeBackpackPanel();
    else if (layer === 'world-map') closeWorldMap();
  });

  inputManager.on('pause', (payload) => {
    if (payload.event?.key !== 'Escape') return;
    payload.preventDefault();
    if (cutsceneMachine.isActive()) {
      cutsceneMachine.skip();
      return;
    }
    togglePauseMenu();
  });

  inputManager.on('cutscene_next', (payload) => {
    if (!cutsceneMachine.isActive()) return;
    if (cutsceneMachine.hasChoices()) return;
    payload.preventDefault();
    cutsceneMachine.next();
  });

  inputManager.on('advance', (payload) => {
    if (pauseController.isOpen() || cutsceneMachine.isActive() || !gameInputEnabled) return;
    // No phase advances in the village (and no "plant first" toast either).
    if (isInVillage()) return;
    payload.preventDefault();
    phaseRouter.doAdvance();
  });

  inputManager.on('toggle_palette', (payload) => {
    if (pauseController.isOpen() || cutsceneMachine.isActive() || !gameInputEnabled) return;
    if (isInVillage()) return;
    payload.preventDefault();
    showCropPalette();
  });

  inputManager.on('toggle_backpack', (payload) => {
    if (pauseController.isOpen() || cutsceneMachine.isActive() || !gameInputEnabled) return;
    payload.preventDefault();
    toggleBackpack();
  });

  inputManager.on('toggle_skills', (payload) => {
    if (pauseController.isOpen() || cutsceneMachine.isActive() || !gameInputEnabled) return;
    payload.preventDefault();
    toggleSkills();
  });

  inputManager.on('toggle_world_map', (payload) => {
    if (pauseController.isOpen() || cutsceneMachine.isActive() || !gameInputEnabled) return;
    payload.preventDefault();
    toggleWorldMap();
  });

  inputManager.on('emote_wave', (payload) => {
    if (!canMovePlayer()) return;
    payload.preventDefault();
    playGardenerAction('wave');
    if (audioInitialized) audioManager.playSFX('ui_click');
  });

  inputManager.on('emote_cheer', (payload) => {
    if (!canMovePlayer()) return;
    payload.preventDefault();
    playGardenerAction('celebrate');
    if (audioInitialized) audioManager.playSFX('harvest_chime');
  });

  dialoguePanel.getSkipButton().addEventListener('click', (event) => {
    // Skip lives inside the panel; without this the same click bubbles to the
    // panel's tap-to-continue handler and advances whatever scene comes next.
    event.stopPropagation();
    cutsceneMachine.skip();
  });

  dialoguePanel.getPanelElement().addEventListener('click', (event) => {
    if (dialoguePanel.isChoiceTarget(event.target) || dialoguePanel.hasVisibleChoices()) {
      return;
    }
    if (cutsceneMachine.isActive()) {
      cutsceneMachine.next();
    }
  });

  dialoguePanel.getPanelElement().addEventListener('pointerdown', () => {
    if (!cutsceneMachine.isActive()) return;
    holdTimer = setTimeout(() => cutsceneMachine.startFastForward(), 300);
  });

  dialoguePanel.getPanelElement().addEventListener('pointerup', () => {
    clearTimeout(holdTimer);
    cutsceneMachine.stopFastForward();
  });

  dialoguePanel.getPanelElement().addEventListener('pointercancel', () => {
    clearTimeout(holdTimer);
    cutsceneMachine.stopFastForward();
  });

  fab?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (isInVillage()) return;
    phaseRouter.doAdvance();
  }, sessionSignal);

  hudAction?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (isInVillage()) return;
    phaseRouter.doAdvance();
  }, sessionSignal);

  fabPlant?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (state.season.phase !== PHASES.PLANNING) return;
    if (toolHUD && letItGrowInteractionMode) {
      toolHUD.selectTool('plant');
      syncPlayerTool();
    }
    if (cropPaletteOpen) {
      closePalette();
    } else {
      showCropPalette();
    }
  }, sessionSignal);

  fabBackpack?.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleBackpack();
  }, sessionSignal);

  const pauseController = createPauseController({
    getState: () => state,
    dispatch,
    persistState,
    showToast,
    closePalette,
    closePanelSheets,
    syncToolHUDVisibility,
    updateHUD,
    stopLoop: () => loop.stop(),
    cleanupGame,
    remount,
    slot,
    isInterventionTargeting: () => !!interventionTargeting.isActive(),
    isCropPaletteOpen: () => cropPaletteOpen,
    playSFX: (id) => { if (audioInitialized) audioManager.playSFX(id); },
    getArtQuality: () => scene.getArtQuality?.() ?? null,
    setArtQuality: (choice) => applyPlayerArtQuality(choice),
    getMusicStatus,
    cycleMusicMode,
    onOpen: renderPauseWorldMap,
  });

  const windowSounds = createWindowSounds({ playSfx });

  // The pause screen opens on a small world map: where you are, what is
  // open, what is locked. Tap it for the full map (same as M).
  function renderPauseWorldMap() {
    const slotEl = document.querySelector('[data-pause-map-graph]');
    const textEl = document.querySelector('[data-pause-map-text]');
    if (!slotEl) return;
    const model = buildWorldMapModel(state, getWorldSystems(), undefined, { includeVillage: Boolean(villageSession) });
    if (wayfindingDestination) model.objectiveZoneId = wayfindingDestination;
    slotEl.replaceChildren(createWorldMapGraph(model, { compact: true }));
    if (textEl) {
      const here = model.zones.find((zone) => zone.current);
      const open = model.zones.filter((zone) => zone.allowed).length;
      textEl.textContent = `${here?.name ?? 'Your Garden'} · ${open} of ${model.zones.length} places open · tap for the full map`;
    }
  }

  // Touch players have no M key: the pause menu's World Map entry opens the
  // same map. Pause closes first so the map sheet is the only thing up.
  document.getElementById('pause-map')?.addEventListener('click', () => {
    pauseController.close();
    if (cutsceneMachine.isActive() || interventionTargeting.isActive()) return;
    if (!worldMapOpen) showWorldMap();
  }, sessionSignal);
  // The map preview at the top of the pause screen does the same.
  document.getElementById('pause-world-map')?.addEventListener('click', () => {
    document.getElementById('pause-map')?.click();
  }, sessionSignal);
  // Controls overlay: ? / F1 in play, or the pause menu's Controls entry.
  const keysHelp = createKeysHelp({
    container: document.body,
    keymap,
    playSfx: (id) => { if (audioInitialized) audioManager.playSFX(id); },
  });
  sessionListeners.signal.addEventListener('abort', () => keysHelp.dispose(), { once: true });
  document.getElementById('pause-controls')?.addEventListener('click', () => {
    pauseController.close();
    keysHelp.open();
  }, sessionSignal);
  // One-time zone hints come back from here once they have faded.
  document.getElementById('pause-hint')?.addEventListener('click', () => {
    pauseController.close();
    showObjectiveHintAgain();
  }, sessionSignal);
  inputManager.on('toggle_help', (payload) => {
    if (cutsceneMachine.isActive()) return;
    payload.preventDefault();
    if (pauseController.isOpen()) pauseController.close();
    keysHelp.toggle();
  });
  updatePauseMapHint();
  const togglePauseMenu = pauseController.toggle;
  const closePauseMenu = pauseController.close;
  const toggleBugPanel = pauseController.toggleBugPanel;


  function resize() {
    const rect = viewport.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    scene.resize(width, height);
    zoneManager?.resize?.(width, height);
  }

  // Populate lazy intervention context now that all functions are defined
  Object.assign(interventionCtx, {
    getState: () => state,
    scene,
    panelContainer,
    showToast,
    setGameInputEnabled,
    openEventCard,
    updateHUD,
    persistState,
    produceState,
    getCropById,
    phaseRouter,
  });

  window.addEventListener('resize', resize);
  resize();

  // ── Work avoidance: hidden tab, pause menu, idle ─────────────────────────
  // Hidden tab / pause menu: hold the render loop and stop the simulation
  // worker's 60 Hz tick. Idle (no input for IDLE_AFTER_MS, player still, no
  // cutscene): cap rendering at IDLE_FPS so ambient life (butterflies, Calvin,
  // day/night) keeps moving at a fraction of the cost.
  const IDLE_AFTER_MS = 5000;
  const IDLE_FPS = 20;
  let lastActivityAt = performance.now();
  const markActivity = () => { lastActivityAt = performance.now(); };
  const activityOptions = { capture: true, passive: true, signal: sessionListeners.signal };
  ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup', 'wheel', 'touchstart', 'touchmove'].forEach((type) => {
    window.addEventListener(type, markActivity, activityOptions);
  });
  const sceneHolds = new Set();
  let sessionLoop = null; // assigned once createLoop() below has run
  function setSceneHold(reason, on) {
    if (on) sceneHolds.add(reason); else sceneHolds.delete(reason);
    // CSS hook: theme.css stops the dialogue panel's animations and blur
    // while the scene is held (pause menu open or tab hidden).
    document.body.toggleAttribute('data-scene-held', sceneHolds.size > 0);
    if (!sessionLoop) return; // applied when the loop is created
    if (on) sessionLoop.hold(reason); else sessionLoop.release(reason);
    if (sceneHolds.size) {
      simulationWorker.pause();
      sessionLoop.requestRender();
    } else {
      simulationWorker.resume();
      markActivity();
    }
  }
  function isSessionIdle() {
    if (performance.now() - lastActivityAt < IDLE_AFTER_MS) return false;
    if (cutsceneMachine.isActive()) return false;
    const player = playerController.getState();
    if (player?.moving) return false;
    return true;
  }
  // Pause menu: follow the overlay's is-open class instead of hooking
  // pause-controller internals (it has several open/close paths).
  const pauseOverlayEl = document.getElementById('pause-menu');
  const pauseOverlayObserver = pauseOverlayEl && typeof MutationObserver === 'function'
    ? new MutationObserver(() => setSceneHold('pause-menu', pauseOverlayEl.classList.contains('is-open')))
    : null;
  pauseOverlayObserver?.observe(pauseOverlayEl, { attributes: true, attributeFilter: ['class'] });
  sessionListeners.signal.addEventListener('abort', () => pauseOverlayObserver?.disconnect(), { once: true });
  const onVisibilityChange = () => setSceneHold('hidden', document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', onVisibilityChange, { signal: sessionListeners.signal });
  window.addEventListener('resize', () => sessionLoop?.requestRender(), { signal: sessionListeners.signal });
  const perfHud = isPerfDebugEnabled() ? createPerfHud({ renderer: scene.getRenderer?.() }) : null;

  // ── Town guides: walk ring, objective pointer, NPC '!' / '?' markers ──
  let townSyncTimer = 0;
  let cachedObjective = null;

  function localObjectivePoint(objective, zoneId) {
    if (!objective) return null;
    if (objective.npcId) {
      const zone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
      const figure = zone?.npcFigures?.find?.((entry) => entry.npcId === objective.npcId);
      if (figure) return { ...figure.getPosition(), height: 2.25 };
      if (String(objective.npcId).startsWith('neighbor_')) {
        const board = questController.getSiteInteractables(zoneId).find((entry) => entry.id.includes('notice_board'));
        if (board) return { x: board.position.x, z: board.position.z, height: 1.9 };
      }
    }
    const site = siteForRequirement(objective.requirement, zoneId);
    if (site) return { x: site.position.x, z: site.position.z, height: 1.6 };
    return null;
  }

  function resolveObjectiveTarget(objective, zoneId) {
    if (!objective?.zone) return null;
    const local = objective.zone === zoneId ? localObjectivePoint(objective, zoneId) : null;
    const point = pointerPoint({
      fromZone: zoneId,
      targetZone: objective.zone,
      localPoint: local,
    });
    if (!point) return null;
    // Seamless: the first hop across a seam is the seam itself, not the old fade exit.
    const world = seamlessWorld();
    const hosted = hostedZone(zoneId);
    const seamHop = world && point.via === 'gate'
      ? (zoneId === VILLAGE_ZONE_ID
        ? world.getChunks().find((c) => c.zoneId === point.viaZone && world.isOpen(c.zoneId))?.seam
        : (hosted?.seam?.from === point.viaZone ? hosted.seam : null))
      : null;
    let clamped;
    if (seamHop) {
      clamped = seamPoint(seamHop);
    } else {
      const bounds = getZoneMovementBounds(zoneId);
      const margin = 0.3;
      const local2 = bounds ? {
        x: Math.min(bounds.maxX - margin, Math.max(bounds.minX + margin, point.x)),
        z: Math.min(bounds.maxZ - margin, Math.max(bounds.minZ + margin, point.z)),
      } : point;
      clamped = hosted ? toChunkWorld(local2, hosted.offset) : local2;
    }
    return {
      x: clamped.x,
      z: clamped.z,
      height: point.via === 'here' ? (local?.height ?? 2.1) : 1.4,
      via: point.via,
      viaZone: point.viaZone ?? null,
      destination: point.destination,
    };
  }

  // HUD stack: the objective line sits under the season calendar and the hint
  // under the objective line, whatever height the calendar has at this size.
  let hudAvoidCache = [];
  let lastTagDodges = [];
  function setRootPx(name, value) {
    const root = document.documentElement;
    const next = Number.isFinite(value) ? `${Math.round(value)}px` : '';
    if (root.style.getPropertyValue(name) === next) return;
    if (next) root.style.setProperty(name, next);
    else root.style.removeProperty(name);
  }
  function syncHudStack() {
    const calendar = document.getElementById('season-calendar');
    let calendarBottom = null;
    if (calendar?.getClientRects().length && getComputedStyle(calendar).display !== 'none') {
      const rect = calendar.getBoundingClientRect();
      if (rect.height > 0) calendarBottom = rect.bottom + 6;
    }
    setRootPx('--hud-objective-top', calendarBottom);
    const line = wayfindingChip.element;
    const lineRect = !line.hidden ? line.getBoundingClientRect() : null;
    setRootPx('--hud-objective-bottom', lineRect?.height ? lineRect.bottom + 6 : calendarBottom);
    // Desktop: sit "Back to village" just under the quest tracker so they
    // don't overlap (layout check at 1280x720). Phones keep the 88px default.
    let backTop = null;
    const desktop = (window.innerWidth ?? 0) >= 431 && (window.innerHeight ?? 0) >= 501;
    const tracker = document.querySelector('.quest-tracker');
    if (desktop && tracker && !tracker.hidden) {
      const cs = getComputedStyle(tracker);
      if (cs.display !== 'none' && cs.visibility !== 'hidden') {
        const tr = tracker.getBoundingClientRect();
        if (tr.height > 0) backTop = tr.bottom + 8;
      }
    }
    setRootPx('--hud-back-top', backTop);
    hudAvoidCache = hudAvoidRects();
  }
  // NPC name tags fade while they sit under a HUD box (hud-label-dodge.js).
  function dodgeNameTags(zone) {
    const figures = Array.isArray(zone?.npcFigures) ? zone.npcFigures : null;
    const projY = zone?.camera?.projectionMatrix?.elements?.[5];
    if (!figures?.length || !projY) {
      lastTagDodges = [];
      return;
    }
    const viewportHeight = zoneManager?.renderer?.domElement?.clientHeight || window.innerHeight;
    const tags = figures.map((figure) => {
      const info = figure.getTagInfo?.();
      const projected = info ? zoneManager?.projectWorldPosition?.(info.anchor) : null;
      return {
        id: figure.npcId,
        rect: projected?.visible
          ? spriteScreenRect(projected, { scaleX: info.scaleX, scaleY: info.scaleY, projY, viewportHeight })
          : null,
      };
    });
    lastTagDodges = planTagDodges(tags, hudAvoidCache);
    lastTagDodges.forEach((entry, index) => figures[index].setTagDodged?.(entry.dodged));
  }

  function syncTownGuides(dt, playerState) {
    const zoneId = getCurrentZoneId();
    syncCalvinInteractable(zoneId);
    syncAriaInteractable(zoneId);
    const inVillage = zoneId === VILLAGE_ZONE_ID;
    const activeZone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
    const zoneScene = activeZone?.scene ?? null;
    // Zone cameras were created at 16:9 and never followed the canvas, which
    // squashed the Neighborhood on phones. Keep their aspect in step.
    if (activeZone?.camera && !inVillage) {
      const element = zoneManager?.renderer?.domElement;
      const aspect = element?.clientWidth && element?.clientHeight ? element.clientWidth / element.clientHeight : 0;
      if (aspect && (Math.abs((activeZone.camera.aspect ?? 0) - aspect) > 0.001 || activeZone.__fitAspect !== aspect)) {
        activeZone.__fitAspect = aspect;
        if (typeof activeZone.fitCamera === 'function') activeZone.fitCamera(aspect);
        else {
          activeZone.camera.aspect = aspect;
          activeZone.camera.updateProjectionMatrix?.();
        }
      }
    }
    worldGuides.attach(zoneScene ?? scene.getGuideRoot?.() ?? null);
    if (!walkAutopilot.hasTarget()) worldGuides.setWalkTarget(null);

    townSyncTimer -= dt;
    if (townSyncTimer <= 0) {
      townSyncTimer = 0.4;
      cachedObjective = questController.getNextObjective?.() ?? null;
      const zone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
      if (zone?.setNpcMarkers && zone.npcFigures) {
        zone.setNpcMarkers(Object.fromEntries(zone.npcFigures.map((figure) => [
          figure.npcId,
          questController.getGiverMarker?.(figure.npcId) ?? null,
        ])));
      }
    }
    const pointerOn = !cutsceneMachine.isActive() && !pauseController.isOpen() && gameInputEnabled;
    const objectiveTarget = pointerOn ? resolveObjectiveTarget(cachedObjective, zoneId) : null;
    wayfindingDestination = objectiveTarget?.destination ?? cachedObjective?.zone ?? null;
    wayfindingPoint = objectiveTarget;
    const playerPos = playerState?.position ?? null;
    const dx = objectiveTarget && playerPos ? objectiveTarget.x - playerPos.x : 0;
    const dz = objectiveTarget && playerPos ? objectiveTarget.z - playerPos.z : 0;
    const yaw = activeZone?.getCameraAzimuth?.() ?? scene.getCameraAzimuth?.() ?? 0;
    // The season goal fills the objective line when no quest is active,
    // unless the step hint is already on screen saying the same thing.
    const stepHintUp = Boolean(phaseHelper?.classList.contains('is-visible') && !phaseHelper.classList.contains('is-dismissed'));
    wayfindingChip.update({
      pointer: objectiveTarget ? { ...objectiveTarget, distance: Math.hypot(dx, dz) } : null,
      destinationName: zoneDisplayName(wayfindingDestination),
      yaw,
      dx,
      dz,
      visible: pointerOn,
      objectiveText: cachedObjective?.text ?? '',
      fallbackText: stepHintUp ? '' : objectiveFallbackText,
    });
    if (townSyncTimer === 0.4) syncHudStack();
    dodgeNameTags(activeZone);
    worldGuides.setObjectiveTarget(objectiveTarget);
    worldGuides.update(dt, playerPos);
    // A streamed chunk draws its own zone-local minimap: shift the player and the pointer into it.
    const hostedNow = hostedZone(zoneId);
    minimap.update(hostedNow ? {
      zoneId,
      zoneName: getCurrentZoneName(),
      activeZone: { interactables: hostedNow.localInteractables },
      playerState: playerState?.position ? { ...playerState, position: toChunkLocal(playerState.position, hostedNow.offset) } : playerState,
      objectiveTarget: objectiveTarget ? toChunkLocal(objectiveTarget, hostedNow.offset) : objectiveTarget,
    } : {
      zoneId,
      zoneName: getCurrentZoneName(),
      activeZone,
      playerState,
      objectiveTarget,
    });
  }

  const qualityGovernor = createQualityGovernor({
    enabled: isQualityGovernorEnabled({ quality: resolveArtQuality() }),
    preset: getArtQualityPreset(resolveArtQuality().tier),
  });

  function applyGovernorCaps() {
    const stateNow = qualityGovernor.getState();
    const caps = stateNow.level > 0 ? stateNow.caps : null;
    scene.applyRuntimeQualityCaps?.(caps);
    const village = zoneManager?.getActiveZoneInstance?.();
    if (village?.applyRuntimeQualityCaps) {
      const shadowMapSize = caps?.shadowMapSize
        ?? getArtQualityPreset(scene.getArtQuality?.()?.tier ?? resolveArtQuality().tier).shadowMapSize;
      village.applyRuntimeQualityCaps({ shadowMapSize });
    }
  }

  function applyPlayerArtQuality(choice) {
    const applied = scene.setArtQuality?.(choice) ?? null;
    const quality = scene.getArtQuality?.() ?? resolveArtQuality();
    qualityGovernor.setPreset(getArtQualityPreset(quality.tier));
    qualityGovernor.setEnabled(isQualityGovernorEnabled({ quality }));
    applyGovernorCaps();
    return applied;
  }

  function sampleGovernor(workMs, manual) {
    if (manual || !qualityGovernor.getState().enabled) return;
    const result = qualityGovernor.sample(workMs);
    if (result.stepped) applyGovernorCaps();
  }

  const loop = createLoop({
    scene,
    getState: () => state,
    update: (dt) => {
      inputManager.update(dt);
      const movementEnabled = canMovePlayer();
      touchStick.setEnabled(movementEnabled);
      updateCameraOrbitKeys(dt, movementEnabled);
      playerController.setEnabled(movementEnabled);
      simulationWorker.setEnabled(movementEnabled);
      const movementVector = movementEnabled ? getMovementVector(dt) : null;
      simulationWorker.setInput(movementVector);
      const playerState = simulationWorker.available
        ? (simulationWorker.getSnapshot() ?? playerController.getState())
        : playerController.update(dt, movementVector);
      if (simulationWorker.available) {
        playerController.setState(playerState);
      }
      scene.setPlayerState?.(playerState, dt);
      syncPlayerTool();
      const proximityEnabled = isProximityInteractionEnabled();
      interactionSystem.setEnabled(proximityEnabled);
      interactionSystem.setGridCellsEnabled?.(bedCellPromptsEnabled(state.season.phase));
      if (proximityEnabled) {
        scene.clearPointerHover();
      }
      interactionSystem.update(dt);
      syncInteractionPresentation();
      syncBedFocusForSheets();
      dayNightController.sync();
      zoneManager?.update?.(dt, playerState);
      syncTownGuides(dt, playerState);
    },
    render: () => {
      if (qualityGovernor.getState().level > 0) {
        zoneManager?.getActiveZoneInstance?.()?.applyRuntimeQualityCaps?.(qualityGovernor.getCaps());
      }
      if (shouldRenderActiveZone() && zoneManager.render()) {
        return;
      }
      scene.render();
    },
    onFrame: ({ dt, manual, workMs }) => {
      perfHud?.sample({ dt });
      sampleGovernor(workMs, manual);
    },
    onHold: (reason) => {
      if (reason === 'hidden') qualityGovernor.reset();
    },
    onRelease: (reason) => {
      if (reason === 'hidden') qualityGovernor.reset();
    },
    getMinFrameIntervalMs: () => (isSessionIdle() ? 1000 / IDLE_FPS : 0),
  });
  sessionLoop = loop;
  sceneHolds.forEach((reason) => loop.hold(reason));
  if (document.visibilityState === 'hidden') setSceneHold('hidden', true);
  // Any state change wakes the idle cap, and redraws once behind a hold.
  const unsubscribeRenderOnChange = store.subscribe(() => {
    markActivity();
    if (loop.isHeld()) loop.requestRender();
  });

  function renderGameToText() {
    const plantedCells = state.season.grid
      .map((cell, index) => (cell.cropId ? {
        index,
        cropId: cell.cropId,
        damageState: cell.damageState,
      } : null))
      .filter(Boolean);

    return JSON.stringify({
      chapter: state.campaign.currentChapter,
      season: state.season.season,
      phase: state.season.phase,
      currentZone: getCurrentZoneId(),
      pauseMenuOpen: pauseController.isOpen(),
      cutsceneActive: cutsceneMachine.isActive(),
      selectedCropId: state.selectedCropId,
      playerProfile: state.campaign.playerProfile,
      plantedCount: plantedCells.length,
      plantedCells: plantedCells.slice(0, 12),
      score: hudScore?.textContent ?? '--',
      pointer: inputManager.getPointerPosition(),
      player: playerController.getState(),
      proximityMode: letItGrowInteractionMode,
      highlightedInteraction: interactionSystem.getHighlighted(),
      routes: getZoneTravelSummary(),
      worldMap: buildWorldMapModel(state, getWorldSystems()),
      foraging: getForagingSummary(),
      selectedTool: getSelectedToolId(),
      toolHudVisible: shouldShowToolHUD(),
    });
  }

  function stepSimulation(dt) {
    const movementEnabled = canMovePlayer();
    const movementVector = movementEnabled ? getMovementVector() : null;
    if (simulationWorker.available) {
      const playerState = simulationWorker.stepLocal(dt, movementVector, movementEnabled);
      playerController.setState(playerState);
    }
  }

  function advanceTime(ms) {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let index = 0; index < steps; index += 1) {
      stepSimulation(1 / 60);
      loop.tick(1 / 60);
    }
  }

  window.render_game_to_text = renderGameToText;
  window.advanceTime = advanceTime;
  window.gardenOS = {
    _sceneDebug: scene,
    render_game_to_text: renderGameToText,
    advanceTime,
    activateForageForSmoke,
    quests: {
      talkTo: (npcId) => questController.talkTo(npcId),
      interactSite: (siteId) => questController.interactSite(siteId),
      toggleLog: () => questController.toggleLog(),
      getSnapshot: () => questController.getSnapshot(),
    },
    getVisualDebug: () => scene.getVisualDebug?.() ?? null,
    music: {
      getStatus: () => getMusicStatus(),
      setMode: (mode) => setMusicMode(mode),
      cycle: () => cycleMusicMode(),
      getTracks: () => MUSIC_TRACKS,
    },
    town: {
      getGuides: () => worldGuides.getDebugState(),
      getMinimap: () => minimap.getDebugState(),
      getCalvinState: () => scene.getCalvinState?.() ?? null,
      inspectObject: (itemId) => openInspectObject(itemId),
      playGardenerAction,
      getGardenerAction: () => {
        const activeZone = shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.() : null;
        return activeZone?.getPlayerActionKind?.() ?? scene.getPlayerActionKind?.() ?? null;
      },
      getNextObjective: () => questController.getNextObjective?.() ?? null,
      /** HUD layout audit (tests/hud-layout-check.mjs): counts and overlaps. */
      getHudAudit: () => {
        syncHudStack();
        return auditHudLayout({ labels: lastTagDodges });
      },
      getNameTags: () => lastTagDodges.map((entry) => ({ ...entry })),
      travelTo: (zoneId) => travelToZone(zoneId),
      getNpcs: () => (shouldRenderActiveZone() ? zoneManager?.getActiveZoneInstance?.()?.getNpcDebug?.() ?? [] : []),
      project: (x, z) => (shouldRenderActiveZone()
        ? zoneManager?.projectWorldPosition?.({ x, y: 0, z })
        : scene.projectWorldPosition?.({ x, y: 0, z })) ?? null,
      hasWalkTarget: () => walkAutopilot.hasTarget(),
      getLastTap: () => lastTapDebug,
    },
    getLoopStats: () => ({ ...loop.getStats(), idle: isSessionIdle(), workerPaused: simulationWorker.paused }),
    getQualityGovernor: () => qualityGovernor.getState(),
    showHarvestRevealDebug: (result, extras = {}) => {
      showHarvestReveal(
        document.getElementById('overlay-container'),
        result,
        extras,
        () => {},
      );
    },
  };

  installArtReviewHook({
    loop,
    scene,
    stepSimulation,
    pauseWorker: () => simulationWorker.pause(),
    resumeWorker: () => simulationWorker.resume(),
  });

  try {
      villageSession = createVillageSession({
        store,
        zoneManager,
        travelToZone,
        getCurrentZoneId,
        container: document.getElementById('app'),
        inventory,
        craftingSystem,
        toolHUD,
        showToast,
      });
    } catch (err) {
      console.error('[village] session failed to start', err);
      villageSession = null;
    }
  // The Village instance, also while it hosts a streamed chunk (seamless walking).
  const activeVillage = () => {
    const instance = zoneManager?.getActiveZoneInstance?.();
    return instance?.id === VILLAGE_ZONE_ID ? instance : null;
  };
  // Smoke / playtest hooks (read-only except walkTo, which uses the village's own tap-to-move path).
  window.gardenOS.village = villageSession ? {
    getDebugState: () => villageSession.getDebugState(),
    getZoneDebug: () => activeVillage()?.getDebugState?.() ?? null,
    /** Seamless walking: streamer state, derived zone and crossings, or null when off. */
    getWorld: () => activeVillage()?.world?.getStats?.() ?? null,
    getInteractables: () => (zoneManager?.getActiveZoneInstance?.()?.layout?.interactables ?? []).map((t) => ({
      id: t.id, type: t.type, position: { ...t.position }, radius: t.radius, exit: t.exit ? { ...t.exit } : null,
    })),
    project: (x, z) => (activeVillage() ? zoneManager?.projectWorldPosition?.({ x, y: 0, z }) ?? null : null),
    walkTo: (x, z) => Boolean(activeVillage()?.walkTo?.({ x, z })),
    getCollision: () => {
      const zone = activeVillage();
      return zone ? { bounds: zone.getMovementBounds?.(), blockers: zone.getMovementBlockers?.() } : null;
    },
    getRenderInfo: () => {
      const info = zoneManager?.renderer?.info;
      return info?.render ? {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory?.geometries ?? null,
        textures: info.memory?.textures ?? null,
        programs: info.programs?.length ?? null,
      } : null;
    },
    savePosition: () => villageSession.savePosition({ force: true }),
    // Economy readout for the shop / compost checks (read-only).
    getEconomy: (itemIds = []) => ({
      // The shops spend the shared coin balance (tokens kept as an alias for older checks).
      balance: getCurrencyBalance(store.getState().campaign),
      tokens: getCurrencyBalance(store.getState().campaign),
      items: Object.fromEntries(itemIds.map((id) => [id, inventory.getItemCount(id)])),
    }),
  } : null;

  let cleanedUp = false;
  function cleanupGame() {
    // Stale handlers from earlier sessions used to call this repeatedly;
    // keep it idempotent anyway.
    if (cleanedUp) return;
    cleanedUp = true;
    sessionListeners.abort();
    windowSounds.dispose();
    unbindWorld?.();
    unbindWorld = null;
    boundWorld = null;
    villageSession?.dispose();
    villageSession = null;
    worldGuides.dispose();
    minimap.dispose();
    document.body.removeAttribute('data-scene-held');
    questController.dispose();
    destroyInit?.();
    unsubscribeState();
    unsubscribeRenderOnChange();
    cancelLongPress();
    unsubscribeMenuInvalidation();
    if (worldContextMenu) {
      worldContextMenu.dispose();
      if (viewport) {
        viewport.removeEventListener('contextmenu', handleViewportContextMenu);
        viewport.removeEventListener('pointerdown', handleViewportPointerDownForMenu);
        viewport.removeEventListener('pointerdown', handleViewportPointerDownCapture, true);
        viewport.removeEventListener('pointermove', handleViewportPointerMoveForMenu);
        viewport.removeEventListener('pointerup', cancelLongPress);
        viewport.removeEventListener('pointercancel', cancelLongPress);
        viewport.removeEventListener('click', handleViewportClickCapture, true);
      }
    }
    inputManager.dispose();
    interactionSystem.dispose();
    interactionPrompt.dispose();
    toolHUD?.dispose();
    touchStick.dispose();
    touchControls.dispose();
    unbindZoneOrbit();
    scene.setCameraInputGate?.(null);
    simulationWorker.dispose();
    calendarEl.remove();
    dialoguePanel?.destroy();
    dayNightController?.dispose();
    zoneManager?.dispose();
    musicPlayer?.dispose();
    musicPlayer = null;
    audioManager?.dispose();
    pauseController.dispose();
    perfHud?.dispose();
    window.removeEventListener('resize', resize);
    delete window.render_game_to_text;
    delete window.advanceTime;
    delete window.gardenOS;
    if (window.__TEST?.run) delete window.__TEST;
    zoneManager?.dispose?.();
    scene.dispose?.();
  }

  updateHUD();
  scene.setPlayerState?.(playerController.getState());
  syncPlayerTool();
  syncInteractionPresentation();
  loop.start();
  if (isSandboxRules(state.campaign)) {
    setGameInputEnabled(true);
  } else {
    setGameInputEnabled(false);
    const cutsceneStarted = phaseRouter.handleNarrativeTrigger({
      type: 'chapter_start',
      chapter: state.campaign.currentChapter,
      season: state.season.season,
    });
    if (!cutsceneStarted) {
      setGameInputEnabled(true);
    }
  }

  return {
    cleanup: cleanupGame,
    store,
  };
}

export { bindUI };
