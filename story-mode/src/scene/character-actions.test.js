import { describe, expect, it } from 'vitest';

import {
  ACTION_KINDS,
  createCharacterActions,
  evaluateActionPose,
} from './character-actions.js';
import { buildCharacterModel, createPlayerCharacter } from './player-character.js';

describe('character actions state machine', () => {
  it('starts and ends smoothly at zero envelope for every action kind', () => {
    ACTION_KINDS.forEach((kind) => {
      const start = evaluateActionPose(kind, 0);
      const mid = evaluateActionPose(kind, 0.5);
      const end = evaluateActionPose(kind, 1);
      expect(start.env, `${kind} start`).toBeCloseTo(0, 5);
      expect(mid.env, `${kind} mid`).toBeGreaterThan(0.5);
      expect(end.env, `${kind} end`).toBeCloseTo(0, 5);
    });
  });

  it('plays to completion, cancels on movement, and skips under reduced motion', () => {
    const actions = createCharacterActions();
    expect(actions.trigger('unknown').skipped).toBe(true);
    expect(actions.trigger('wave', { reducedMotion: true }).skipped).toBe(true);

    const res = actions.trigger('wave');
    expect(res.skipped).toBe(false);
    expect(actions.isActive()).toBe(true);
    expect(actions.getKind()).toBe('wave');

    expect(actions.update(0.2, { moving: false })).toBeTruthy();
    expect(actions.update(0.05, { moving: true })).toBeNull();
    expect(actions.isActive()).toBe(false);
  });
});

describe('refined gardener 3D model & live actions', () => {
  const snap = (time, extra = {}) => ({
    position: { x: 0, y: 0, z: 1 },
    facing: Math.PI,
    moving: false,
    speed: 0,
    time,
    ...extra,
  });

  it('includes tailored apron, collar, bow, and hat sprout details with derived palette tints', () => {
    const model = buildCharacterModel();
    // Parts are baked into one mesh per joint; their names survive on the model.
    const names = model.partNames;

    expect(names).toEqual(expect.arrayContaining([
      'gardener-collar',
      'gardener-apron-pocket',
      'gardener-apron-bow',
      'gardener-hat-sprout',
    ]));

    const beforeAccent = model.materials.shirtAccent.color.getHex();
    model.applyPalette({ shirt: 0x3366aa, apron: 0xddbb66, pants: 0x223344 });
    expect(model.materials.shirtAccent.color.getHex()).not.toBe(beforeAccent);
  });

  it('equips multi-part handcrafted tools and plays wave, celebrate, water, and pet actions', () => {
    const pc = createPlayerCharacter();
    pc.setEquippedTool('water');
    const waterTool = pc.group.getObjectByName('tool-water');
    expect(waterTool).toBeTruthy();
    expect(waterTool.visible).toBe(true);
    expect(waterTool.children.length).toBeGreaterThanOrEqual(3);

    const rig = pc.group.children.find((c) => c.isGroup);
    const standY = rig.position.y;

    // Celebrate hops upward
    pc.update(snap(0), 1 / 60);
    expect(pc.playAction('celebrate').skipped).toBe(false);
    for (let i = 0; i < 18; i += 1) pc.update(snap(i / 60), 1 / 60);
    expect(pc.getActionKind()).toBe('celebrate');
    expect(rig.position.y).toBeGreaterThan(standY + 0.05);

    // Pet crouches gently toward target
    expect(pc.playAction('pet', { target: { x: 1, z: 1 } }).skipped).toBe(false);
    for (let i = 0; i < 25; i += 1) pc.update(snap(1 + i / 60), 1 / 60);
    expect(pc.getActionKind()).toBe('pet');
    expect(rig.position.y).toBeLessThan(standY - 0.05);

    // Wave: the empty hand goes up, the tool hand stays down
    const water = pc.getArmPose();
    expect(pc.playAction('wave').skipped).toBe(false);
    for (let i = 0; i < 40; i += 1) pc.update(snap(1.5 + i / 60), 1 / 60);
    const waving = pc.getArmPose();
    expect(waving[0].x).toBeLessThan(-1.2); // empty hand raised overhead
    expect(waving[1].x).toBeGreaterThan(-0.3); // tool hand stays low
    expect(waving[1].x).toBeGreaterThan(waving[0].x + 1);
    expect(water).toHaveLength(2);

    // Wave cancels immediately when walking
    expect(pc.playAction('wave').skipped).toBe(false);
    pc.update(snap(2), 1 / 60);
    expect(pc.isActing()).toBe(true);
    pc.update(snap(2.1, { moving: true, speed: 1.2 }), 1 / 60);
    expect(pc.isActing()).toBe(false);
  });
});
