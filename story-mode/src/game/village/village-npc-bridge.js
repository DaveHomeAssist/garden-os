/**
 * Tiny bridge so the quest UI can mark and talk to village residents
 * without the village scene importing the quest controller.
 */
const listeners = new Set();
let markers = {};
let talkHandler = null;

export function publishVillageMarkers(next) {
  markers = next && typeof next === 'object' ? next : {};
  listeners.forEach((fn) => {
    try { fn(markers); } catch { /* a disposed scene must not break the HUD */ }
  });
}

export function getVillageMarkers() {
  return markers;
}

export function subscribeVillageMarkers(fn) {
  listeners.add(fn);
  fn(markers);
  return () => listeners.delete(fn);
}

export function setVillageNpcTalkHandler(fn) {
  const handler = typeof fn === 'function' ? fn : null;
  talkHandler = handler;
  return () => {
    if (talkHandler === handler) talkHandler = null;
  };
}

export function talkToVillageNpc(npcId) {
  if (!talkHandler || !npcId) return false;
  return talkHandler(npcId) !== false;
}
