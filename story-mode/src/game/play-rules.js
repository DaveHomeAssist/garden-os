/**
 * One ruleset. A sandbox world (the Sandbox card) and a finished story that
 * chose Keep Gardening share it. A story still in its chapters does not:
 * those chapters stay a mission layer on top.
 *
 * Keep Gardening sets postCampaign and leaves mode and chapter alone.
 * Older Keep Gardening saves also set sandbox and chapter 99; both still
 * count as sandbox rules. complete by itself is the ending beat, not the
 * switch.
 */

export function isSandboxWorld(campaign) {
  return campaign?.mode === 'sandbox' || campaign?.sandbox === true;
}

/** Sandbox world, or a story that has chosen Keep Gardening. */
export function isSandboxRules(campaign) {
  if (!campaign) return false;
  return isSandboxWorld(campaign) || campaign.postCampaign === true;
}

/** A story still on its chapter missions, including the ending beat. */
export function isStoryActive(campaign) {
  if (!campaign) return false;
  return !isSandboxRules(campaign);
}
