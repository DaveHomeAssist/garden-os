import '../../assets/css/hud-market.css';
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { getZoneExitPoints } from '../scene/zones/world-zone-contract.js';
import { evaluateZoneAccess } from '../scene/zone-manager.js';
import { getZoneBiomeCropProgress } from '../game/biome-crops.js';
import { createWorldMapGraph } from './world-map-graph.js';

/**
 * What is at each hub, in one plain line (backlog: Neighborhood and Village,
 * 2026-12-05). Players met two towns with no explanation. These lines only
 * say what you find there, never that the places are kept apart: the
 * one-world plan (Dec 6) folds the Neighborhood's houses and props into the
 * Village, and then the Village line simply grows.
 */
export const HUB_NOTES = Object.freeze({
  village: Object.freeze({
    summary: "Seed stand, seed box, tool shed, compost bin, the neighbor plots, and Gus's and Maya's houses, Lila's stall and the Corner Bed. Roads lead to the Meadow, Forest Edge, Market and Festival Grounds.",
  }),
});

/**
 * Your Cottage sits on the map beside your garden. It is an interior reached
 * through the garden's back door, so it shows where you are when you are inside
 * but is not a fast-travel stop. WORLD_MAP.json does not list it, so the card
 * is added here (the world block of that file stays as it is).
 */
export const COTTAGE_MAP_ZONE = Object.freeze({
  id: 'cottage_interior', // COTTAGE_ZONE_ID in scene/zones/cottage-interior.js
  name: 'Your Cottage',
  biome: 'interior',
  description: 'Kitchen, keepsake shelf, garden journal, wardrobe and Calvin. Step in through your garden door.',
  mapPosition: Object.freeze({ x: 200, y: 174 }),
});

export const VILLAGE_MAP_ZONE = Object.freeze({
  id: 'village',
  name: 'The Village',
  biome: 'town',
  description: HUB_NOTES.village.summary,
});

/** "Entered ..." toast text, with what is at a hub when it is one. */
export function describeZoneArrival(zoneId, zoneName) {
  const note = HUB_NOTES[zoneId];
  const name = zoneName ?? (zoneId === 'village' ? VILLAGE_MAP_ZONE.name : zoneId);
  return note ? `Entered ${name}. ${note.summary}` : `Entered ${name}.`;
}

/**
 * @param {object} [options]
 * @param {boolean} [options.includeVillage] Show The Village. Free Play passes
 *   true. Story passes true only while the one-world flag is on (the caller
 *   already has a village session). The zone lives in WORLD_MAP.json, so this
 *   hides it rather than inventing it. A map that still lacks the zone gets
 *   the older synthetic card, linked to Your Garden.
 * @param {Record<string, {x:number,y:number}>} [options.layout] node positions
 *   for the drawn map; defaults to WORLD_MAP_LAYOUT. A zone's own
 *   `mapPosition` (world map data) beats both, so moving the Village to the
 *   centre is a data change.
 */
function showsVillageZone() {
  return true;
}

function buildWorldMapModel(state, systems = {}, worldMap = WORLD_MAP, { includeVillage = false, layout = null } = {}) {
  const currentZoneId = state?.campaign?.worldState?.currentZone ?? 'player_plot';
  const visited = new Set(state?.campaign?.worldState?.visitedZones ?? [currentZoneId]);
  const zones = Object.values(worldMap.zones ?? {})
    .filter((zone) => showsVillageZone(zone.id, includeVillage))
    .map((zone) => {
      const access = evaluateZoneAccess(zone.id, state, systems);
      const links = (zone.connections ?? []).filter((id) => showsVillageZone(id, includeVillage));
      return {
        id: zone.id,
        name: zone.name,
        biome: zone.biome,
        description: zone.description,
        current: zone.id === currentZoneId,
        visited: visited.has(zone.id),
        allowed: access.allowed,
        blockers: access.blockers,
        connectionCount: links.length,
        exitCount: getZoneExitPoints(zone.id, worldMap).length,
        biomeCropCount: zone.biomeCrops?.length ?? 0,
        wildCrops: getZoneBiomeCropProgress(state, zone.id),
        hub: zone.hub ?? Boolean(HUB_NOTES[zone.id]),
        role: zone.hubSummary ?? HUB_NOTES[zone.id]?.summary ?? null,
        mapPosition: zone.mapPosition ?? null,
      };
    });
  const connections = (worldMap.connections ?? []).filter(
    (link) => showsVillageZone(link.from, includeVillage) && showsVillageZone(link.to, includeVillage),
  );

  if (includeVillage && !worldMap.zones?.village) {
    zones.push({
      ...VILLAGE_MAP_ZONE,
      current: currentZoneId === 'village',
      visited: visited.has('village') || currentZoneId === 'village',
      allowed: true,
      blockers: [],
      connectionCount: 1,
      exitCount: 1,
      biomeCropCount: 0,
      wildCrops: null,
      hub: true,
      role: HUB_NOTES.village.summary,
      mapPosition: null,
    });
    connections.push({ from: 'player_plot', to: 'village', bidirectional: true });
    const garden = zones.find((zone) => zone.id === 'player_plot');
    if (garden) garden.connectionCount += 1;
  }

  const garden = zones.find((zone) => zone.id === 'player_plot');
  if (garden && !worldMap.zones?.[COTTAGE_MAP_ZONE.id]) {
    zones.push({
      ...COTTAGE_MAP_ZONE,
      mapPosition: { ...COTTAGE_MAP_ZONE.mapPosition },
      current: currentZoneId === COTTAGE_MAP_ZONE.id,
      visited: visited.has(COTTAGE_MAP_ZONE.id) || currentZoneId === COTTAGE_MAP_ZONE.id,
      allowed: true,
      blockers: [],
      connectionCount: 1,
      exitCount: 1,
      biomeCropCount: 0,
      wildCrops: null,
      hub: false,
      interior: true,
      role: COTTAGE_MAP_ZONE.description,
    });
    // An interior is not a path out of the garden, so Your Garden's path count stays as it was.
    connections.push({ from: 'player_plot', to: COTTAGE_MAP_ZONE.id, bidirectional: true });
  }

  return {
    version: worldMap.version,
    currentZoneId,
    zones,
    connections,
    layout,
  };
}

function el(tag, { className, text, attrs } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  Object.entries(attrs ?? {}).forEach(([key, value]) => {
    if (value === false || value == null) return;
    node.setAttribute(key, value === true ? '' : String(value));
  });
  children.filter(Boolean).forEach((child) => node.appendChild(child));
  return node;
}

/** Why a zone is closed, in the player's words, from its first blocker. */
function describeLock(zone) {
  const blocker = zone.blockers?.[0];
  if (!blocker) return null;
  return blocker.message ?? `Needs ${blocker.requirement}.`;
}

// Built from DOM nodes and textContent only. Locked zones say why on the
// card itself, since a disabled button cannot explain itself on tap.
function createWorldMapPanel(model, onTravel) {
  const panel = el('div', { className: 'panel-sheet is-open', attrs: { id: 'world-map-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'World map' } });
  const close = el('button', { className: 'palette-dismiss', text: '×', attrs: { type: 'button', 'data-close': 'true', 'aria-label': 'Close world map' } });
  const cards = model.zones.map((zone) => {
    const canFastTravel = !zone.current && zone.allowed && zone.visited && !zone.interior;
    const lock = !zone.current && !zone.allowed ? describeLock(zone) : null;
    const button = el('button', {
      text: zone.current ? 'Here' : canFastTravel ? 'Travel' : zone.interior ? 'Through your garden' : zone.allowed ? 'Not visited' : 'Locked',
      attrs: {
        type: 'button',
        'data-zone-id': zone.id,
        disabled: !canFastTravel,
        'aria-describedby': lock ? `world-map-lock-${zone.id}` : null,
      },
    });
    return el('article', { className: `read-only-sheet__card${zone.hub ? ' world-map__card--hub' : ''}`, attrs: { 'data-zone-card': zone.id } }, [
      el('div', { className: 'read-only-sheet__card-top' }, [
        el('div', {}, [
          el('div', { className: 'read-only-sheet__card-title', text: zone.name }),
          el('div', { className: 'read-only-sheet__card-meta', text: `${zone.biome} · ${zone.connectionCount} paths${zone.wildCrops?.total ? ` · ${zone.wildCrops.found} of ${zone.wildCrops.total} wild crops found` : ''}${zone.visited ? '' : ' · not visited'}` }),
          zone.role ? el('div', { className: 'world-map__role', text: zone.role }) : null,
          lock ? el('div', { className: 'world-map__lock', text: lock, attrs: { id: `world-map-lock-${zone.id}` } }) : null,
        ]),
        button,
      ]),
    ]);
  });

  panel.append(
    el('div', { className: 'panel-handle' }),
    el('div', { className: 'palette-header' }, [
      el('div', {}, [
        el('div', { className: 'palette-title', text: 'World Map' }),
        el('div', { className: 'read-only-sheet__subtitle', text: `${model.zones.length} zones` }),
      ]),
      close,
    ]),
    el('div', { className: 'world-map__graph' }, [
      createWorldMapGraph(model, { interactive: true, onSelect: (zoneId) => onTravel?.(zoneId) }),
    ]),
    el('div', { className: 'world-map__legend', attrs: { 'aria-hidden': 'true' } }, [
      el('span', { className: 'world-map__key world-map__key--current', text: 'You are here' }),
      el('span', { className: 'world-map__key world-map__key--open', text: 'Open' }),
      el('span', { className: 'world-map__key world-map__key--locked', text: 'Locked' }),
    ]),
    el('div', { className: 'read-only-sheet__list' }, cards),
  );

  panel.addEventListener('click', (event) => {
    if (event.target.closest('[data-close="true"]')) {
      panel.remove();
      return;
    }
    const zoneButton = event.target.closest('[data-zone-id]');
    if (zoneButton && !zoneButton.disabled) {
      onTravel?.(zoneButton.dataset.zoneId);
    }
  });
  return panel;
}

function showWorldMapPanel(container, model, onTravel) {
  if (!container) return null;
  const panel = createWorldMapPanel(model, onTravel);
  container.replaceChildren(panel);
  return panel;
}

export {
  WORLD_MAP,
  createWorldMapGraph,
  buildWorldMapModel,
  createWorldMapPanel,
  showWorldMapPanel,
};
