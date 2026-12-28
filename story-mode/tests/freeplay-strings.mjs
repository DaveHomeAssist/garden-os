// What Free Play may and may not say. Used by freeplay-e2e.mjs and unit tested in
// src/game/freeplay-strings.test.js.
//
// Campaign text belongs to the 12-chapter story and must not reach Free Play.
// Festivals are not campaign text: they are world events both modes share, with
// Free Play years counted by progressYear() in game/quest-ledger.js. So their
// pop-ups are expected here, once per season, rather than banned.
import { FESTIVALS } from '../src/data/festivals-data.js';

const CAMPAIGN_TEXT = /Year 3 of 3|Chapter closed|Winter chapter|Paths \d|Zone:|Quests \d\/3/g;

export function findCampaignText(text) {
  return String(text ?? '').match(CAMPAIGN_TEXT) ?? [];
}

/** Each season played must announce its own festival exactly once. */
export function festivalToastFailures(toasts, seasonsPlayed) {
  return [...new Set(seasonsPlayed)].flatMap((season) => {
    const festival = Object.values(FESTIVALS).find((entry) => entry.season === season);
    if (!festival) return [`no festival is defined for ${season}`];
    const expected = seasonsPlayed.filter((played) => played === season).length;
    const seen = toasts.filter((toast) => toast?.startsWith(`${festival.name} is on!`)).length;
    // A run ends on the planning screen of the next season, which has already announced its festival.
    return seen === expected || (seen === expected + 1 && seasonsPlayed.length % 4 === 0 && season === seasonsPlayed[0])
      ? [] : [`${festival.name} announced ${seen} times in ${expected} ${season} season(s)`];
  });
}
