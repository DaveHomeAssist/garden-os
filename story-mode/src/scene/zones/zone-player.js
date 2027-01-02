/**
 * The gardener in an outer zone: the figure, where it stands, and the player
 * half of the zone instance API. The zone adds `group` to its root before it
 * tracks that root, spreads `api`, and calls `update(dt)` each frame.
 */
import { createPlayerCharacter } from '../player-character.js';

const PLAYER_SCALE = 1.25;

export function createZonePlayer(store, tracker, spawnPoint) {
  const player = createPlayerCharacter(tracker, store?.getState?.()?.campaign?.playerProfile ?? null);
  player.group.scale.setScalar(PLAYER_SCALE);

  let time = 0;
  let position = { ...spawnPoint };
  let snapshot = null; // null until the walk sim reports in

  function place(dt = 0) {
    player.update({
      ...(snapshot ?? {}),
      position: { x: position.x, y: 0, z: position.z },
      facing: snapshot?.facing ?? Math.PI,
      moving: Boolean(snapshot?.moving),
      speed: snapshot?.speed ?? 0,
      time,
    }, dt);
  }
  place();

  return {
    group: player.group,
    getPosition: () => position,
    /** Travel arrival: stand here and forget the walk from the last zone. */
    spawnAt(point) {
      position = { ...point };
      snapshot = null;
      place();
    },
    update(dt) {
      time += dt;
      place(dt);
    },
    api: {
      getPlayerPosition() { return { ...position }; },
      setPlayerPosition(pos) {
        if (!pos) return;
        position = { x: pos.x, y: pos.y ?? 0, z: pos.z };
        if (!snapshot) place();
      },
      setPlayerState(next) {
        if (!next?.position) return;
        position = { x: next.position.x, y: 0, z: next.position.z };
        snapshot = next;
        place();
      },
      setPlayerProfile(profile) { player.setProfile?.(profile); },
    },
  };
}
