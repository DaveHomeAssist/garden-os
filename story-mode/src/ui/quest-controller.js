/**
 * Quest UI controller: talking to quest givers, the neighborhood notice
 * board, quest sites in the world, the HUD quest tracker and the quest log.
 *
 * - NPC interactables (Old Gus, Maya, Lila) get an onInteract that opens a
 *   talk scene in the existing dialogue panel (cutscene machine). The scene
 *   offers available quests with their acceptDialogue, shows progressDialogue
 *   for active ones, takes item deliveries, and turns in ready quests with
 *   their completeDialogue and the deck's two outcome choices.
 * - Pat, Sam, Jo and Robin also post on the neighborhood notice board.
 *   In Free Play the seven neighbours stand in the village.
 * - Progress is re-evaluated after every store action (deferred to a
 *   microtask so nested dispatches never reach other subscribers out of
 *   order), timed quests are checked when the season turns, and the season's
 *   festival opens during planning.
 *
 * All DOM listeners use the session AbortSignal and dispose() removes every
 * element, so returning to the Main Menu leaves nothing behind.
 */
import '../../assets/css/hud-quests.css';

import { FESTIVALS } from '../data/festivals-data.js';
import { getNPC, getNPCFarewell, getNPCGreeting } from '../data/npcs.js';
import { getQuestSite, getQuestSitesForZone } from '../data/quest-sites.js';
import { getCropById } from '../data/crops.js';
import { getItemDef } from '../game/inventory.js';
import { QuestStates } from '../game/quest-engine.js';
import {
  canPlantAtSite,
  getActivePlanting,
  progressYear,
  getSitePlantingCount,
  isPlantingReady,
  normalizeQuestLedger,
} from '../game/quest-ledger.js';
import { ReputationTiers } from '../game/reputation.js';
import { PHASES } from '../game/state.js';
import { Actions } from '../game/store.js';
import { VILLAGE_RESIDENT_IDS } from '../game/village/village-residents.js';
import { publishVillageMarkers, setVillageNpcTalkHandler } from '../game/village/village-npc-bridge.js';
import { showFreePlayGoals } from './freeplay-goals-panel.js';
import { summarizeFreePlayGoals } from '../game/freeplay-progress.js';
import { resolveNpcPresence } from '../scene/npc-presence.js';
import { getLatestChoiceEcho } from '../data/quest-echoes.js';
import {
  describeQuestGiverLocation,
  describeReturnTarget,
  getNoticeBoardGivers,
  isNoticeBoardQuest,
  describeRequirement,
  getQuestGiverName,
  itemName,
} from './quest-text.js';
import { requirementTarget } from './wayfinding.js';
import { NPC_GREET_EVENT } from './npc-greet.js';

const ACTIVE_STATES = new Set([QuestStates.ACCEPTED, QuestStates.IN_PROGRESS, QuestStates.READY_TO_TURN_IN]);

/**
 * Title-screen Free Play moves quest givers into the village, so a zone-gated
 * delivery (Gus's logs at the forest edge) can be handed over where they stand.
 * The ledger still records the quest, not the stand-in zone. Post-campaign
 * play keeps the story zones, so it does not remap.
 */
export function deliveryZoneForTalk(quest, zoneId, state) {
  if (zoneId !== 'village' || !state?.campaign?.sandbox || state.campaign.postCampaign === true) return zoneId;
  const presence = resolveNpcPresence(quest?.npc, state);
  if (presence?.zone !== 'village') return zoneId;
  const zoned = (quest?.requirements ?? []).find((requirement) => requirement.type === 'item_delivered' && requirement.zone);
  return zoned?.zone ?? zoneId;
}
const BOARD_SITE_ID = 'neighborhood_notice_board';
const FESTIVAL_HOSTS = ['old_gus', 'maya', 'lila'];
const ORDERED_TIERS = Object.values(ReputationTiers).sort((a, b) => a.threshold - b.threshold);
const QUEST_SPEAKERS = new Set(['old_gus', 'maya', 'lila', 'neighbor_pat', 'neighbor_sam', 'neighbor_jo', 'neighbor_robin']);

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function titleCase(value) {
  return String(value ?? '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function getTierId(value = 0) {
  let tier = ORDERED_TIERS[0];
  ORDERED_TIERS.forEach((entry) => {
    if (value >= entry.threshold) tier = entry;
  });
  return tier.id;
}

function formatItems(items) {
  return items.map((entry) => `${entry.count} ${itemName(entry.itemId)}`).join(' and ');
}

// Seed rewards are either a crop or variety (basil, heritage_pepper ->
// "Basil seeds", "Heritage Pepper seeds") or a named packet whose id already
// says what it is (herb_seeds, legendary_seed, rare_seed_bundle,
// shiitake_spores). Don't append "seeds" to those, so herb_seeds reads
// "Herb Seeds", not "Herb Seeds seeds".
const SEED_PACKET_NAME = /\b(seeds?|spores|bundle)$/i;
export function formatSeedReward(reward) {
  const name = getCropById(reward?.id)?.name ?? titleCase(reward?.id);
  return SEED_PACKET_NAME.test(name) ? name : `${name} seeds`;
}

export function summarizeRewards(rewards = []) {
  const reputation = {};
  const parts = [];
  rewards.forEach((reward) => {
    if (reward.type === 'reputation') {
      reputation[reward.id] = (reputation[reward.id] ?? 0) + (reward.amount ?? 0);
    } else if (reward.type === 'xp') {
      parts.push(`+${reward.amount} ${titleCase(reward.id)} XP`);
    } else if (reward.type === 'seed') {
      parts.push(formatSeedReward(reward));
    } else if (reward.type === 'item') {
      const def = getItemDef(reward.id);
      parts.push(`${reward.amount > 1 ? `${reward.amount} ` : ''}${def.name}`);
    }
  });
  Object.entries(reputation).forEach(([npcId, amount]) => {
    parts.unshift(`+${amount} ${getQuestGiverName(npcId)}`);
  });
  return parts.join(' · ');
}

export function createQuestController({
  store,
  questEngine,
  festivalEngine = null,
  cutsceneMachine,
  getZoneId = () => store.getState().campaign?.worldState?.currentZone ?? 'player_plot',
  showToast = () => {},
  persist = () => {},
  playSfx = () => {},
  isInputBlocked = () => false,
  // Remappable via the Controls overlay (feat/keyboard-shortcuts); Q by default.
  isQuestLogKey = (event) => event.key === 'q' || event.key === 'Q',
  canEnterZone = null,
  hudRoot = typeof document !== 'undefined' ? document.body : null,
  signal = null,
} = {}) {
  let disposed = false;
  let evaluateQueued = false;
  let lastSeasonKey = null;
  let trackerEl = null;
  let logEl = null;

  const getState = () => store.getState();
  const deck = () => questEngine.questDeck ?? [];
  const questById = (questId) => questEngine.getQuestById(questId);
  const entryOf = (questId, state = getState()) => state.campaign?.questLog?.[questId] ?? null;
  const isActive = (questId, state = getState()) => ACTIVE_STATES.has(entryOf(questId, state)?.state);

  function isAvailable(quest, state = getState()) {
    const questState = entryOf(quest.id, state)?.state;
    if (questState === QuestStates.COMPLETED || ACTIVE_STATES.has(questState)) return false;
    return questEngine.meetsPrerequisites(quest, state);
  }

  function isReady(quest, state = getState()) {
    return isActive(quest.id, state) && questEngine.requirementsMet(quest, state);
  }

  function giverStatus(giverIds, state = getState()) {
    const quests = deck().filter((quest) => giverIds.includes(quest.npc));
    return {
      ready: quests.filter((quest) => isReady(quest, state)).length,
      offers: quests.filter((quest) => isAvailable(quest, state)).length,
    };
  }

  function speakerFor(quest) {
    return QUEST_SPEAKERS.has(quest.npc) ? quest.npc : 'narrator';
  }

  function quoteFor(quest, text) {
    // Board quests are read off a handwritten note; NPC lines are spoken.
    return QUEST_SPEAKERS.has(quest.npc) ? text : `${getQuestGiverName(quest.npc)}: “${text}”`;
  }

  function lockedCropHint(requirement, state) {
    // Home-bed crop objectives can be offered before the crop unlocks (Sam's
    // nasturtium); say when the seeds arrive instead of leaving it a mystery.
    if (requirement.zone || !['crop_planted', 'crop_harvested'].includes(requirement.type)) return '';
    const unlock = getCropById(requirement.id)?.chapterUnlock ?? 0;
    const chapter = state.campaign?.currentChapter ?? 1;
    return unlock > chapter ? ` (seeds unlock in Chapter ${unlock})` : '';
  }

  function progressLines(quest, state = getState()) {
    return questEngine.getQuestProgress(quest, state).map((entry) => ({
      label: `${describeRequirement(entry.requirement, quest)}${entry.met ? '' : lockedCropHint(entry.requirement, state)}`,
      current: Math.min(entry.current, entry.target),
      target: entry.target,
      met: entry.met,
    }));
  }

  function progressSummary(quest, state = getState()) {
    return progressLines(quest, state)
      .map((line) => `${line.met ? '✓' : '•'} ${line.label} ${line.current}/${line.target}`)
      .join('  ');
  }

  // --- Actions -------------------------------------------------------------

  function accept(questId) {
    const quest = questById(questId);
    if (!quest) return false;
    const ok = questEngine.acceptQuest(questId);
    if (!ok) {
      showToast(`Can't take “${quest.title}” right now.`, 2400, 'info');
      return false;
    }
    playSfx('quest_accept');
    questEngine.evaluateProgress();
    showToast(`Quest accepted: ${quest.title}`, 2400, 'success');
    persist();
    render();
    return true;
  }

  function turnIn(questId, choiceId) {
    const quest = questById(questId);
    questEngine.evaluateProgress();
    const rewards = questEngine.turnInQuest(questId, choiceId);
    if (!quest || !rewards) {
      showToast('Not quite done yet.', 2200, 'info');
      render();
      return null;
    }
    playSfx('quest_complete');
    const summary = summarizeRewards(rewards);
    showToast(`Quest complete: ${quest.title}${summary ? ` — ${summary}` : ''}`, 3600, 'success');
    persist();
    render();
    return rewards;
  }

  function drop(questId) {
    const quest = questById(questId);
    if (!quest || !isActive(questId) || !questEngine.abandonQuest(questId)) return false;
    showToast(`Dropped “${quest.title}”. You can pick it up again from ${describeReturnTarget(quest)}.`, 3000, 'info');
    persist();
    render();
    return true;
  }

  function deliver(questId) {
    const quest = questById(questId);
    const delivered = questEngine.deliverItems(questId, deliveryZoneForTalk(quest, getZoneId(), getState()));
    if (delivered.length) {
      questEngine.evaluateProgress();
      persist();
      render();
    }
    return delivered;
  }

  // --- Talk scenes -----------------------------------------------------------

  function predictReadyAfterDelivery(quest, items, state) {
    return questEngine.getQuestProgress(quest, state).every((entry) => {
      if (entry.met) return true;
      if (entry.requirement.type !== 'item_delivered') return false;
      const handed = items.find((item) => item.itemId === entry.requirement.id)?.count ?? 0;
      return entry.current + handed >= entry.target;
    });
  }

  function turnInBeat(quest) {
    return {
      speaker: speakerFor(quest),
      text: quoteFor(quest, quest.completeDialogue),
      choices: questEngine.getQuestOutcomes(quest).map((outcome) => ({
        label: outcome.label,
        effect: { run: () => turnIn(quest.id, outcome.id) },
      })),
    };
  }

  function buildTalkScene(giverIds, { sceneId, greeting, farewell, speaker }) {
    const state = getState();
    const zoneId = getZoneId();
    const quests = deck().filter((quest) => giverIds.includes(quest.npc));
    const activeCount = questEngine.getActiveQuests().length;
    const atLimit = activeCount >= 3;
    const choices = [];
    const branches = {
      farewell: [{ speaker, text: farewell }],
    };

    quests.forEach((quest) => {
      if (isReady(quest, state)) {
        choices.push({ label: `Turn in: ${quest.title}`, branchId: `turnin:${quest.id}` });
        branches[`turnin:${quest.id}`] = [turnInBeat(quest)];
        return;
      }
      if (isActive(quest.id, state)) {
        const items = questEngine.getDeliverableItems(quest.id, deliveryZoneForTalk(quest, zoneId, state), state);
        if (items.length) {
          choices.push({
            label: `Hand over ${formatItems(items)}`,
            branchId: `deliver:${quest.id}`,
            effect: { run: () => deliver(quest.id) },
          });
          const beats = [{ speaker: 'narrator', text: `You hand over ${formatItems(items)}.` }];
          if (predictReadyAfterDelivery(quest, items, state)) beats.push(turnInBeat(quest));
          else beats.push({ speaker: speakerFor(quest), text: quoteFor(quest, quest.progressDialogue) });
          branches[`deliver:${quest.id}`] = beats;
          return;
        }
        choices.push({ label: `About “${quest.title}”`, branchId: `progress:${quest.id}` });
        branches[`progress:${quest.id}`] = [
          { speaker: speakerFor(quest), text: quoteFor(quest, quest.progressDialogue) },
          { speaker: 'narrator', text: progressSummary(quest, state) || 'Keep at it.' },
        ];
        return;
      }
      if (isAvailable(quest, state)) {
        choices.push({ label: `New request: ${quest.title}`, branchId: `offer:${quest.id}` });
        branches[`offer:${quest.id}`] = [{
          speaker: speakerFor(quest),
          text: quoteFor(quest, quest.acceptDialogue),
          choices: atLimit
            ? [{ label: 'Maybe later (quest log full: 3 active)', branchId: 'farewell' }]
            : [
              { label: "I'll do it", effect: { run: () => accept(quest.id) }, branchId: `accepted:${quest.id}` },
              { label: 'Not right now', branchId: 'farewell' },
            ],
        }];
        branches[`accepted:${quest.id}`] = [{
          speaker: 'narrator',
          text: `Quest accepted: ${quest.title}.  ${progressLines(quest, state).map((line) => `• ${line.label} (${line.target})`).join('  ')}`,
        }];
      }
    });

    const beats = [];
    if (choices.length) {
      choices.push({ label: speaker === 'narrator' ? 'Step away' : 'Goodbye', branchId: 'farewell' });
      beats.push({ speaker, text: greeting, choices });
    } else {
      beats.push({ speaker, text: greeting });
      beats.push({ speaker: 'narrator', text: 'No requests right now. Check back as the seasons turn.' });
    }
    return { id: sceneId, priority: 1, skippable: true, beats, branches };
  }

  function startScene(scene) {
    if (!cutsceneMachine || cutsceneMachine.isActive?.()) return false;
    cutsceneMachine.start(scene, getState().campaign);
    return true;
  }

  function announceGreeting(npcId) {
    try {
      const doc = globalThis.document;
      const EventCtor = globalThis.CustomEvent;
      if (doc && typeof EventCtor === 'function') doc.dispatchEvent(new EventCtor(NPC_GREET_EVENT, { detail: { npcId } }));
    } catch { /* a missing wave never blocks a conversation */ }
  }

  function talkTo(npcId) {
    const npc = getNPC(npcId);
    if (!npc) return false;
    questEngine.evaluateProgress();
    const state = getState();
    const tier = getTierId(state.campaign?.reputation?.[npcId] ?? 0);
    // Choices made in other neighbors' quests come back around in greetings.
    const baseGreeting = getNPCGreeting(npcId, tier) || `${npc.name} looks up from the soil.`;
    const echo = getLatestChoiceEcho(npcId, state.campaign);
    const started = startScene(buildTalkScene([npcId], {
      sceneId: `quest_talk:${npcId}`,
      speaker: npcId,
      greeting: echo ? `${baseGreeting} ${echo.line}` : baseGreeting,
      farewell: getNPCFarewell(npcId, tier) || 'See you around.',
    }));
    // The gardener waves as the talk opens: a listener on the Village session
    // plays it in whichever zone is live. Nothing else depends on it.
    if (started) announceGreeting(npcId);
    return started;
  }

  function readNoticeBoard() {
    questEngine.evaluateProgress();
    return startScene(buildTalkScene(getNoticeBoardGivers(), {
      sceneId: 'quest_talk:notice_board',
      speaker: 'narrator',
      greeting: 'The neighborhood notice board is layered with handwritten notes from Pat, Sam, Jo and Robin.',
      farewell: 'You leave the notes where they are.',
    }));
  }

  // --- Quest sites -------------------------------------------------------------

  function siteQuestActive(site, state = getState()) {
    return !site.questId || isActive(site.questId, state);
  }

  function getSiteLabel(site, state = getState()) {
    const ledger = normalizeQuestLedger(state.campaign?.questLedger);
    switch (site.kind) {
      case 'notice_board': {
        const status = giverStatus(getNoticeBoardGivers(), state);
        if (status.ready) return 'Notice board · quest ready';
        if (status.offers) return 'Notice board · new request';
        return 'Read the notice board';
      }
      case 'discovery':
        if (!isActive(site.questId, state)) return 'The big oak';
        return (ledger.foundByZone[site.zoneId]?.[site.itemId] ?? 0) > 0 ? 'The big oak (searched)' : site.label;
      case 'planter': {
        if (site.crops.every((crop) => crop.growSeasons == null)) {
          if (!siteQuestActive(site, state)) return "Sam's restoration plot";
          const planted = getSitePlantingCount(ledger, site.id);
          return planted >= site.slots ? 'Clover patches planted' : `${site.label} (${planted}/${site.slots})`;
        }
        const ready = site.crops.some((crop) => isPlantingReady(getActivePlanting(ledger, site.id, crop.cropId), site, state.campaign?.currentChapter));
        return ready ? 'Greenhouse planter · ready to harvest' : site.label;
      }
      case 'festival_booth': {
        const active = state.campaign?.activeFestival;
        const festival = active?.id ? FESTIVALS[active.id] : null;
        const activity = festival?.activities?.[site.activityIndex];
        if (!activity) return 'Festival booth (closed)';
        const done = (active.activitiesCompleted ?? []).includes(activity.id);
        return done ? `${activity.name} ✓` : `${activity.name} · ${festival.name}`;
      }
      default:
        return site.label ?? site.id;
    }
  }

  function searchDiscovery(site) {
    const state = getState();
    if (!isActive(site.questId, state)) {
      showToast('Just roots and old leaves.', 1800, 'info');
      return false;
    }
    const ledger = normalizeQuestLedger(state.campaign?.questLedger);
    if ((ledger.foundByZone[site.zoneId]?.[site.itemId] ?? 0) > 0) {
      showToast('You already found what was hidden here.', 1800, 'info');
      return false;
    }
    store.dispatch({
      type: Actions.QUEST_ITEM_FOUND,
      payload: { itemId: site.itemId, zoneId: site.zoneId, count: 1 },
    });
    persist();
    startScene({
      id: `quest_site:${site.id}`,
      priority: 1,
      skippable: true,
      beats: [{ speaker: 'narrator', text: site.foundText ?? `You found ${itemName(site.itemId)}.` }],
    });
    showToast(`Found: ${itemName(site.itemId)}`, 2400, 'success');
    return true;
  }

  function plantAtSite(site, cropId) {
    if (!canPlantAtSite(getState().campaign, site.id, cropId)) return false;
    store.dispatch({ type: Actions.QUEST_SITE_PLANT, payload: { siteId: site.id, cropId } });
    persist();
    return true;
  }

  function harvestAtSite(site, cropId) {
    const before = getState().campaign?.pantry?.[cropId] ?? 0;
    store.dispatch({ type: Actions.QUEST_SITE_HARVEST, payload: { siteId: site.id, cropId } });
    const harvested = (getState().campaign?.pantry?.[cropId] ?? 0) > before;
    if (harvested) {
      showToast(`Harvested ${getCropById(cropId)?.name ?? cropId} from the greenhouse.`, 2400, 'success');
      persist();
    }
    return harvested;
  }

  function useCloverPlot(site) {
    const state = getState();
    if (!siteQuestActive(site, state)) {
      showToast("Sam's restoration plot. Check the notice board in the village.", 2400, 'info');
      return false;
    }
    const cropId = site.crops[0].cropId;
    if (!plantAtSite(site, cropId)) {
      showToast('All the clover patches are in.', 2000, 'info');
      return false;
    }
    const planted = getSitePlantingCount(normalizeQuestLedger(getState().campaign?.questLedger), site.id);
    showToast(`Wild clover patch planted (${planted}/${site.slots})`, 2200, 'success');
    return true;
  }

  function tendGreenhouse(site) {
    const state = getState();
    const chapter = state.campaign?.currentChapter ?? 1;
    const ledger = normalizeQuestLedger(state.campaign?.questLedger);
    const lines = [];
    const choices = [];
    site.crops.forEach((crop) => {
      const name = getCropById(crop.cropId)?.name ?? titleCase(crop.cropId);
      const planting = getActivePlanting(ledger, site.id, crop.cropId);
      if (!planting) {
        lines.push(`${name}: empty bed`);
        choices.push({
          label: `Plant ${name} (${crop.growSeasons} season${crop.growSeasons === 1 ? '' : 's'})`,
          effect: { run: () => {
            if (plantAtSite(site, crop.cropId)) showToast(`${name} planted in the greenhouse.`, 2200, 'success');
          } },
        });
      } else if (isPlantingReady(planting, site, chapter)) {
        lines.push(`${name}: ready to harvest`);
        choices.push({ label: `Harvest ${name}`, effect: { run: () => harvestAtSite(site, crop.cropId) } });
      } else {
        const left = planting.plantedChapter + crop.growSeasons - chapter;
        lines.push(`${name}: growing, ${left} more season${left === 1 ? '' : 's'}`);
      }
    });
    choices.push({ label: 'Leave' });
    return startScene({
      id: `quest_site:${site.id}`,
      priority: 1,
      skippable: true,
      beats: [{ speaker: 'narrator', text: `${site.plantText}  ${lines.join(' · ')}`, choices }],
    });
  }

  function visitFestivalBooth(site) {
    const state = getState();
    const active = state.campaign?.activeFestival;
    const festival = active?.id ? FESTIVALS[active.id] : null;
    const activity = festival?.activities?.[site.activityIndex];
    if (!festival || !activity) {
      showToast('The booth is packed away until the next festival.', 2000, 'info');
      return false;
    }
    if ((active.activitiesCompleted ?? []).includes(activity.id)) {
      showToast(`You already did the ${activity.name}.`, 2000, 'info');
      return false;
    }
    const host = FESTIVAL_HOSTS[(site.activityIndex + FESTIVAL_HOSTS.indexOf('maya')) % FESTIVAL_HOSTS.length];
    return startScene({
      id: `quest_site:${festival.id}:${activity.id}`,
      priority: 1,
      skippable: true,
      beats: [
        { speaker: host, text: festival.npcDialogue?.[host] ?? `Welcome to the ${festival.name}!` },
        {
          speaker: 'narrator',
          text: `${festival.name}: ${activity.name}. ${activity.description}.`,
          choices: [
            { label: 'Join in', effect: { run: () => joinFestivalActivity(activity.id) } },
            { label: 'Maybe later' },
          ],
        },
      ],
    });
  }

  function joinFestivalActivity(activityId) {
    const rewards = festivalEngine?.doActivity(activityId);
    if (!rewards) return null;
    const festival = festivalEngine.getActiveFestival();
    const remaining = festivalEngine.getAvailableActivities().length;
    const summary = summarizeRewards(rewards);
    showToast(
      remaining
        ? `${festival?.name ?? 'Festival'}: activity done${summary ? ` — ${summary}` : ''}. ${remaining} to go.`
        : `${festival?.name ?? 'Festival'} complete for this year!${summary ? ` ${summary}` : ''}`,
      3200,
      'success',
    );
    persist();
    return rewards;
  }

  function interactSite(siteId) {
    const site = getQuestSite(siteId);
    if (!site) return false;
    switch (site.kind) {
      case 'notice_board': return readNoticeBoard();
      case 'discovery': return searchDiscovery(site);
      case 'planter':
        return site.crops.every((crop) => crop.growSeasons == null) ? useCloverPlot(site) : tendGreenhouse(site);
      case 'festival_booth': return visitFestivalBooth(site);
      default: return false;
    }
  }

  function getSiteInteractables(zoneId) {
    return getQuestSitesForZone(zoneId).map((site) => ({
      id: `quest-site:${site.id}`,
      position: { x: site.position.x, y: 0, z: site.position.z },
      radius: site.radius ?? 1,
      label: (state) => getSiteLabel(site, state ?? getState()),
      onInteract: () => interactSite(site.id),
    }));
  }

  function getNpcLabel(npcId, state = getState()) {
    const name = getNPC(npcId)?.name ?? titleCase(npcId);
    const status = giverStatus([npcId], state);
    if (status.ready) return `Talk to ${name} · quest ready`;
    if (status.offers) return `Talk to ${name} · new request`;
    return `Talk to ${name}`;
  }

  /** Wrap a zone NPC interactable (scene markers carry only npcId) with talk behavior. */
  function decorateNpcInteractable(definition) {
    if (!definition?.npcId || !getNPC(definition.npcId)) return definition;
    return {
      ...definition,
      label: (state) => getNpcLabel(definition.npcId, state ?? getState()),
      onInteract: () => talkTo(definition.npcId),
    };
  }

  // --- Season, festivals, evaluation ------------------------------------------

  function festivalYear(state) {
    return progressYear(state.campaign);
  }

  function syncFestival(state) {
    if (!festivalEngine) return;
    const season = state.season?.season;
    const chapter = state.campaign?.currentChapter ?? 1;
    const active = state.campaign?.activeFestival;
    if (active) {
      const stale = active.season !== season || (Number.isInteger(active.chapter) && active.chapter !== chapter);
      if (!stale) return;
      // Close last season's festival, then fall through so this season's opens right away.
      festivalEngine.endFestival();
    }
    if (state.season?.phase !== PHASES.PLANNING) return;
    const festival = festivalEngine.getFestivalForSeason(season);
    if (!festival) return;
    const year = festivalYear(state);
    const ledger = normalizeQuestLedger(state.campaign?.questLedger);
    if (ledger.festivalsCompleted.some((entry) => entry.festivalId === festival.id && entry.year === year)) return;
    if (festivalEngine.startFestival(festival.id)) {
      showToast(`${festival.name} is on! The Festival Grounds are open this season.`, 3200, 'success');
    }
  }

  function syncSeason() {
    const state = getState();
    const key = `${state.campaign?.currentChapter ?? 1}:${state.season?.season ?? ''}`;
    if (key !== lastSeasonKey) {
      lastSeasonKey = key;
      questEngine.checkTimedQuests().forEach((questId) => {
        showToast(`Quest failed: ${questById(questId)?.title ?? questId}. The season turned.`, 3200, 'error');
      });
    }
    syncFestival(getState());
  }

  function evaluateNow() {
    if (disposed) return [];
    syncSeason();
    const changes = questEngine.evaluateProgress();
    changes
      .filter((change) => change.newState === QuestStates.READY_TO_TURN_IN)
      .forEach((change) => {
        const quest = questById(change.questId);
        if (!quest) return;
        const where = describeReturnTarget(quest);
        showToast(`Ready to turn in: ${quest.title}. Return to ${where}.`, 3200, 'success');
      });
    if (changes.length) persist();
    render();
    return changes;
  }

  function scheduleEvaluate() {
    if (evaluateQueued || disposed) return;
    evaluateQueued = true;
    queueMicrotask(() => {
      evaluateQueued = false;
      evaluateNow();
    });
  }

  const unsubscribe = store.subscribe((_snapshot, action) => {
    if (disposed) return;
    if (action?.type === Actions.UPDATE_QUEST_STATE) {
      render();
      return;
    }
    scheduleEvaluate();
  });

  // --- HUD tracker and quest log ------------------------------------------------

  function presenceZone(quest, state) {
    if (isNoticeBoardQuest(quest)) return 'village';
    return resolveNpcPresence(quest.npc, state, canEnterZone ? { canEnterZone } : {})?.zone ?? null;
  }

  /** '!' / '?' marker for a figure: 'ready' (turn-in waiting), 'offer' (new request) or null. */
  function getGiverMarker(npcId, state = getState()) {
    const status = giverStatus([npcId], state);
    if (status.ready) return 'ready';
    if (status.offers) return 'offer';
    return null;
  }

  function giverPresenceZone(npcId, state) {
    return resolveNpcPresence(npcId, state, canEnterZone ? { canEnterZone } : {})?.zone ?? null;
  }

  /**
   * The one next thing to do, for the HUD line and the world pointer:
   * { kind: 'turnin' | 'offer' | 'progress', text, npcId?, zone? }.
   * Turn-ins first, then a new request from someone you can walk to (town
   * errands before the rest), then the first unfinished step of an active quest.
   */
  function getNextObjective(state = getState()) {
    const active = questEngine.getActiveQuests();
    const ready = active.find((quest) => isReady(quest, state));
    if (ready) {
      const zone = giverPresenceZone(ready.npc, state) ?? presenceZone(ready, state);
      return {
        kind: 'turnin',
        questId: ready.id,
        npcId: getNPC(ready.npc) ? ready.npc : null,
        zone,
        text: `Turn in “${ready.title}” to ${describeReturnTarget(ready)}`,
      };
    }
    if (active.length < 3) {
      const offers = deck()
        .filter((quest) => isAvailable(quest, state) && getNPC(quest.npc))
        .map((quest) => ({ quest, zone: giverPresenceZone(quest.npc, state) }))
        .filter((entry) => entry.zone);
      offers.sort((a, b) => Number(Boolean(b.quest.errand)) - Number(Boolean(a.quest.errand))
        || Number(b.zone === 'village') - Number(a.zone === 'village'));
      const offer = offers[0];
      if (offer) {
        return {
          kind: 'offer',
          questId: offer.quest.id,
          npcId: offer.quest.npc,
          zone: offer.zone,
          text: `${getQuestGiverName(offer.quest.npc)} has a request: “${offer.quest.title}”`,
        };
      }
    }
    for (const quest of active) {
      const step = questEngine.getQuestProgress(quest, state).find((entry) => !entry.met);
      if (step) {
        const line = progressLines(quest, state).find((entry) => !entry.met);
        return {
          kind: 'progress',
          questId: quest.id,
          npcId: null,
          zone: requirementTarget(step.requirement)?.zoneId ?? null,
          requirement: step.requirement,
          text: `${line?.label ?? describeRequirement(step.requirement, quest)} (${Math.min(step.current, step.target)}/${step.target})`,
        };
      }
    }
    return null;
  }

  const TRACKER_COLLAPSED_KEY = 'gos-quest-tracker-collapsed';
  let trackerCollapsed = (() => {
    try { return globalThis.localStorage?.getItem(TRACKER_COLLAPSED_KEY) === '1'; } catch { return false; }
  })();

  function renderTracker() {
    if (!hudRoot || typeof document === 'undefined') return;
    if (!trackerEl) {
      trackerEl = document.createElement('aside');
      trackerEl.className = 'quest-tracker';
      trackerEl.setAttribute('aria-label', 'Active quests');
      trackerEl.addEventListener('click', (event) => {
        if (event.target.closest('[data-quest-tracker-collapse]')) {
          trackerCollapsed = !trackerCollapsed;
          try { globalThis.localStorage?.setItem(TRACKER_COLLAPSED_KEY, trackerCollapsed ? '1' : '0'); } catch { /* private mode */ }
          renderTracker();
          return;
        }
        if (event.target.closest('[data-freeplay-goals]')) {
          showFreePlayGoals(hudRoot, getState().campaign);
          return;
        }
        if (event.target.closest('[data-quest-log-toggle]')) toggleLog();
      }, signal ? { signal } : undefined);
      hudRoot.appendChild(trackerEl);
    }
    const state = getState();
    const active = questEngine.getActiveQuests();
    const items = active.map((quest) => {
      const ready = isReady(quest, state);
      const giver = getQuestGiverName(quest.npc);
      const lines = progressLines(quest, state);
      return `
        <li class="quest-tracker__item${ready ? ' is-ready' : ''}">
          <div class="quest-tracker__title">${escapeHtml(quest.title)}${quest.modded ? ' <span class="quest-modded-tag">Modded</span>' : ''}</div>
          ${ready
    ? `<div class="quest-tracker__giver">Return to ${escapeHtml(describeReturnTarget(quest))}</div>`
    : `<ul class="quest-tracker__steps">${lines.map((line) => `
              <li class="${line.met ? 'is-done' : ''}">${escapeHtml(line.label)} <span>${line.current}/${line.target}</span></li>`).join('')}
            </ul>`}
        </li>`;
    }).join('');
    const next = getNextObjective(state);
    const nextLine = next
      ? `<p class="quest-tracker__next" data-next-kind="${next.kind}"><span aria-hidden="true">➜</span> <strong>Next:</strong> ${escapeHtml(next.text)}</p>`
      : '';
    const goals = summarizeFreePlayGoals(state.campaign);
    const goalsButton = goals
      ? `<button type="button" class="quest-tracker__goals" data-freeplay-goals>Goals ${goals.found}/${goals.total}</button>`
      : '';
    trackerEl.classList.toggle('is-collapsed', trackerCollapsed);
    const listHtml = items
      ? `<ol class="quest-tracker__list">${items}</ol>`
      : (nextLine ? '' : '<p class="quest-tracker__empty">Talk to neighbors to pick up requests.</p>');
    trackerEl.innerHTML = `
      <div class="quest-tracker__bar">
        <button type="button" class="quest-tracker__header" data-quest-log-toggle>
          <span>Quests</span> <span class="quest-tracker__count">${active.length}/3</span> <kbd>Q</kbd><span class="sr-only">, open quest log</span>
        </button>
        ${goalsButton}
        <button type="button" class="quest-tracker__collapse" data-quest-tracker-collapse
          aria-expanded="${trackerCollapsed ? 'false' : 'true'}"
          aria-label="${trackerCollapsed ? 'Show quest list' : 'Hide quest list'}">${trackerCollapsed ? '▾' : '▴'}</button>
      </div>
      ${nextLine}
      ${trackerCollapsed ? '' : listHtml}
    `;
  }

  function renderLogCard(quest, state, mode) {
    const entry = entryOf(quest.id, state);
    const meta = mode === 'available'
      ? describeQuestGiverLocation(quest, presenceZone(quest, state))
      : mode === 'completed'
        ? `${getQuestGiverName(quest.npc)} · ${questEngine.resolveQuestOutcome(quest.id, entry?.choiceId ?? entry?.outcome?.id ?? null)?.label ?? 'Completed'}`
        : `${isReady(quest, state) ? 'Ready to turn in' : 'In progress'} · ${describeQuestGiverLocation(quest, presenceZone(quest, state))}`;
    const steps = mode === 'active'
      ? `<ul class="quest-log__steps">${progressLines(quest, state).map((line) => `
          <li class="${line.met ? 'is-done' : ''}">${line.met ? '✓' : '•'} ${escapeHtml(line.label)} <span>${line.current}/${line.target}</span></li>`).join('')}</ul>`
      : '';
    const dropButton = mode === 'active' && !isReady(quest, state)
      ? `<button type="button" class="quest-log__drop" data-quest-drop="${escapeHtml(quest.id)}">Drop quest</button>`
      : '';
    return `
      <article class="read-only-sheet__card quest-log__card">
        <div class="read-only-sheet__card-title">${escapeHtml(quest.title)}${quest.modded ? ' <span class="quest-modded-tag">Modded</span>' : ''}</div>
        <div class="read-only-sheet__card-meta">${escapeHtml(meta)}</div>
        ${mode === 'completed' ? '' : `<p class="quest-log__desc">${escapeHtml(quest.description)}</p>`}
        ${steps}
        ${dropButton}
      </article>`;
  }

  function renderLog() {
    if (!logEl) return;
    const state = getState();
    const active = questEngine.getActiveQuests();
    const available = deck().filter((quest) => isAvailable(quest, state));
    const completed = deck().filter((quest) => entryOf(quest.id, state)?.state === QuestStates.COMPLETED);
    const section = (title, list, mode, empty) => `
      <section class="quest-log__section">
        <h3 class="quest-log__heading">${title} <span>${list.length}</span></h3>
        ${list.length
    ? `<div class="read-only-sheet__list">${list.map((quest) => renderLogCard(quest, state, mode)).join('')}</div>`
    : `<div class="read-only-sheet__empty">${empty}</div>`}
      </section>`;
    logEl.innerHTML = `
      <div class="panel-handle"></div>
      <div class="palette-header quest-log__header">
        <div>
          <div class="palette-title quest-log__title">Quest Log</div>
          <div class="quest-log__subtitle">${active.length}/3 active · ${completed.length}/${deck().length} completed</div>
        </div>
        <button type="button" class="palette-dismiss" data-quest-log-close aria-label="Close quest log">&times;</button>
      </div>
      <div class="quest-log__body">
        ${section('Active', active, 'active', 'No active quests.')}
        ${section('Available now', available, 'available', 'Nothing new this season. Requests open up as chapters and seasons change.')}
        ${section('Completed', completed, 'completed', 'None yet.')}
      </div>
    `;
    logEl.querySelector('[data-quest-log-close]')?.addEventListener('click', closeLog, signal ? { signal } : undefined);
    logEl.querySelectorAll('[data-quest-drop]').forEach((button) => {
      button.addEventListener('click', () => drop(button.dataset.questDrop), signal ? { signal } : undefined);
    });
  }

  function openLog() {
    if (logEl || !hudRoot || typeof document === 'undefined') return;
    logEl = document.createElement('div');
    logEl.className = 'panel-sheet is-open quest-log';
    logEl.id = 'quest-log-panel';
    logEl.setAttribute('role', 'dialog');
    logEl.setAttribute('aria-modal', 'true');
    logEl.setAttribute('aria-label', 'Quest log');
    hudRoot.appendChild(logEl);
    renderLog();
  }

  function closeLog() {
    logEl?.remove();
    logEl = null;
  }

  function toggleLog() {
    if (logEl) closeLog();
    else openLog();
  }

  function render() {
    if (disposed) return;
    renderTracker();
    renderLog();
    publishVillageMarkers(Object.fromEntries(
      VILLAGE_RESIDENT_IDS.map((npcId) => [npcId, getGiverMarker(npcId)]),
    ));
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', (event) => {
      if (disposed || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!isQuestLogKey(event)) return;
      const target = event.target;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (isInputBlocked()) return;
      toggleLog();
    }, signal ? { signal } : undefined);

    // Escape closes the quest log before anything else sees the key. The
    // input manager's pause/cancel bindings listen on document in the bubble
    // phase, so without this the pause menu opened behind the open log.
    document.addEventListener('keydown', (event) => {
      if (disposed || !logEl || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeLog();
    }, signal ? { capture: true, signal } : { capture: true });
  }

  const clearVillageTalk = setVillageNpcTalkHandler((npcId) => talkTo(npcId) !== false);

  render();

  return {
    talkTo,
    readNoticeBoard,
    dropQuest: drop,
    interactSite,
    getSiteInteractables,
    decorateNpcInteractable,
    getNpcLabel,
    getGiverMarker,
    getNextObjective,
    getSiteLabel: (siteId, state) => {
      const site = getQuestSite(siteId);
      return site ? getSiteLabel(site, state ?? getState()) : null;
    },
    evaluateNow,
    toggleLog,
    openLog,
    closeLog,
    isLogOpen: () => Boolean(logEl),
    getSnapshot: () => {
      const state = getState();
      return {
        active: questEngine.getActiveQuests().map((quest) => ({
          id: quest.id,
          state: entryOf(quest.id, state)?.state ?? null,
          progress: progressLines(quest, state),
        })),
        available: deck().filter((quest) => isAvailable(quest, state)).map((quest) => quest.id),
        completed: deck().filter((quest) => entryOf(quest.id, state)?.state === QuestStates.COMPLETED).map((quest) => quest.id),
        activeFestival: state.campaign?.activeFestival?.id ?? null,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearVillageTalk();
      unsubscribe();
      closeLog();
      trackerEl?.remove();
      trackerEl = null;
    },
  };
}
