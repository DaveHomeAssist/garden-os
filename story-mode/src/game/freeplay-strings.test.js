import { describe, expect, it } from 'vitest';

import { festivalToastFailures, findCampaignText } from '../../tests/freeplay-strings.mjs';

const toast = (name) => `${name} is on! The Festival Grounds are open this season.`;

describe('Free Play text checks', () => {
  it('flags story campaign text', () => {
    ['Year 3 of 3', 'Chapter closed. Keep the momentum.', 'Winter chapter', 'Paths 2', 'Zone: village', 'Quests 1/3']
      .forEach((text) => expect(findCampaignText(text), text).toHaveLength(1));
  });

  it('does not mistake festival pop-ups for campaign text', () => {
    expect(findCampaignText(toast('Bloom Festival'))).toEqual([]);
    expect(findCampaignText(toast('Growth Surge'))).toEqual([]);
    expect(findCampaignText(`${toast('Bloom Festival')} Chapter closed.`)).toEqual(['Chapter closed']);
  });

  it('expects each season played to announce its festival once', () => {
    const toasts = [toast('Bloom Festival'), toast('Growth Surge')];
    expect(festivalToastFailures(toasts, ['spring'])).toEqual([]);
    expect(festivalToastFailures([], ['spring'])).toEqual(['Bloom Festival announced 0 times in 1 spring season(s)']);
    expect(festivalToastFailures([toasts[0], ...toasts], ['spring'])).toHaveLength(1);
  });
});
