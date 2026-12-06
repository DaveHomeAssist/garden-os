import { describe, expect, it } from 'vitest';
import { isSandboxRules, isSandboxWorld, isStoryActive } from './play-rules.js';

describe('play rules', () => {
  it('keeps a story in progress on chapter missions', () => {
    const campaign = { mode: 'story', sandbox: false, currentChapter: 4 };
    expect(isSandboxWorld(campaign)).toBe(false);
    expect(isSandboxRules(campaign)).toBe(false);
    expect(isStoryActive(campaign)).toBe(true);
  });

  it('treats the ending beat as the story until Keep Gardening', () => {
    const campaign = { mode: 'story', sandbox: false, complete: true, currentChapter: 12 };
    expect(isSandboxRules(campaign)).toBe(false);
    expect(isStoryActive(campaign)).toBe(true);
  });

  it('treats Keep Gardening as sandbox rules without a mode switch', () => {
    const campaign = { mode: 'story', sandbox: false, complete: true, postCampaign: true, currentChapter: 12 };
    expect(isSandboxWorld(campaign)).toBe(false);
    expect(isSandboxRules(campaign)).toBe(true);
    expect(isStoryActive(campaign)).toBe(false);
  });

  it('keeps a sandbox world and an older chapter-99 save on sandbox rules', () => {
    const sandbox = { mode: 'sandbox', sandbox: true, currentChapter: 99 };
    const legacy = { sandbox: true, postCampaign: true, currentChapter: 99 };
    expect(isSandboxRules(sandbox)).toBe(true);
    expect(isStoryActive(sandbox)).toBe(false);
    expect(isSandboxRules(legacy)).toBe(true);
    expect(isStoryActive(legacy)).toBe(false);
  });
});
