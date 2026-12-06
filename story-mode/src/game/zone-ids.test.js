import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';
import questDeck from 'specs/QUEST_DECK.json';

import { QUEST_SITES } from '../data/quest-sites.js';
import { listAllNPCs } from '../data/npcs.js';
import { COTTAGE_ZONE_ID } from '../scene/zones/cottage-interior.js';

const KNOWN_ZONES = new Set([...Object.keys(WORLD_MAP.zones), COTTAGE_ZONE_ID]);

function collectQuestZones(node, found) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((entry) => collectQuestZones(entry, found));
    return;
  }
  if (node.type === 'zone_visited' && typeof node.id === 'string') found.push(node.id);
  if (typeof node.zone === 'string') found.push(node.zone);
  if (typeof node.zoneId === 'string') found.push(node.zoneId);
  Object.values(node).forEach((value) => collectQuestZones(value, found));
}

describe('zone ids', () => {
  it('only names zones that exist on the world map or in the cottage', () => {
    const found = [];
    collectQuestZones(questDeck, found);
    QUEST_SITES.forEach((site) => found.push(site.zoneId));
    listAllNPCs().forEach((npc) => {
      Object.values(npc.schedule ?? {}).forEach((entry) => {
        if (entry?.zone) found.push(entry.zone);
      });
    });
    (WORLD_MAP.connections ?? []).forEach((link) => {
      found.push(link.from, link.to);
    });
    Object.values(WORLD_MAP.zones).forEach((zone) => {
      (zone.connections ?? []).forEach((id) => found.push(id));
      (zone.exitPoints ?? []).forEach((exit) => found.push(exit.destination));
    });
    const unknown = [...new Set(found.filter((id) => !KNOWN_ZONES.has(id)))];
    expect(unknown).toEqual([]);
  });
});
