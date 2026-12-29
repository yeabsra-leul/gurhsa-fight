import { RULES, createInitialState, step, type PlayerInput } from '@gursha/core';
import { describe, expect, it } from 'vitest';
import { foodRadius, handXAt } from '../art/port';
import { Engine, MAX_CATCH_UP_TICKS } from './engine';
import { InputHub } from './inputhub';
import { blend, isReset } from './interp';
import { Latch } from './latch';
import { K_MAX, K_MIN, armExponent, clashGap, layout, meetingExtension } from './layout';

describe('latch: a press or a release between two ticks counts for one tick', () => {
  it('steady states pass through', () => {
    const l = new Latch();
    expect(l.sample()).toBe(false);
    l.set(true);
    expect(l.sample()).toBe(true);
    expect(l.sample()).toBe(true);
    l.set(false);
    expect(l.sample()).toBe(false);
    expect(l.sample()).toBe(false);
  });

  it('press then release between two ticks is a one-tick HOLD', () => {
    const l = new Latch();
    l.sample();
    l.set(true);
    l.set(false);
    expect([l.sample(), l.sample(), l.sample()]).toEqual([true, false, false]);
  });

  it('release then press between two ticks is a one-tick RELEASE', () => {
    const l = new Latch();
    l.set(true);
    expect(l.sample()).toBe(true);
    l.set(false);
    l.set(true);
    // the tick sees the release, then the button is down again
    expect([l.sample(), l.sample(), l.sample()]).toEqual([false, true, true]);
  });

  it('many flickers in one tick still give exactly one tick of the opposite value', () => {
    const l = new Latch();
    l.sample();
    for (let n = 0; n < 5; n++) {
      l.set(true);
      l.set(false);
    }
    expect([l.sample(), l.sample()]).toEqual([true, false]);
  });

  it('clear() leaves nothing pending', () => {
    const l = new Latch();
    l.set(true);
    l.set(false);
    l.clear();
    expect(l.sample()).toBe(false);
  });

  it('through the core: a one-tick tap throws, and release+press after a hit really releases', () => {
    const hub = new InputHub();
    let s = createInitialState(1);
    const run = (n: number) => {
      for (let i = 0; i < n; i++) s = step(s, hub.sample()).state;
    };
    run(RULES.countdownTicks + 1);
    expect(s.phase).toBe('playing');
    hub.keyDown('KeyD');
    hub.keyUp('KeyD'); // down and up inside one tick
    run(RULES.minChargeTicks + 2);
    expect(s.players[0].arm).not.toBe('idle'); // the tap was not lost: it threw

    // a player who is locked out (needRelease) can free themselves with a release+press between ticks
    s.players[1].needRelease = true;
    hub.keyDown('ArrowLeft');
    run(3);
    hub.keyUp('ArrowLeft');
    hub.keyDown('ArrowLeft');
    run(1);
    expect(s.players[1].needRelease).toBe(false);
  });
});

describe('two fingers and sliding', () => {
  const base: [number, number] = [275, 275];

  it('two fingers at once: each side steers and holds its own player', () => {
    const hub = new InputHub();
    expect(hub.pointerDown(1, 0.2, 300, base)).toBe(0);
    expect(hub.pointerDown(2, 0.8, 250, base)).toBe(1);
    hub.pointerMove(1, 310); // +10 logical px -> 13 px of mouth height
    hub.pointerMove(2, 240);
    const [a, b] = hub.sample();
    expect(a.hold && b.hold).toBe(true);
    expect(a.targetY).toBeCloseTo(275 + 10 * 1.3);
    expect(b.targetY).toBeCloseTo(275 - 10 * 1.3);
    hub.pointerUp(1);
    const [a2, b2] = hub.sample();
    expect(a2.hold).toBe(false);
    expect(a2.targetY).toBeNull();
    expect(b2.hold).toBe(true); // the other finger is untouched
  });

  it('a finger that slides across the middle keeps its original player', () => {
    const hub = new InputHub();
    hub.pointerDown(7, 0.1, 300, base);
    hub.pointerMove(7, 200); // x is not even looked at again
    expect(hub.playerOf(7)).toBe(0);
    const [a, b] = hub.sample();
    expect(a.hold).toBe(true);
    expect(b.hold).toBe(false);
    expect(b.targetY).toBeNull();
  });

  it('targets are clamped to the mouth range', () => {
    const hub = new InputHub();
    hub.pointerDown(1, 0.2, 300, base);
    hub.pointerMove(1, -5000);
    expect(hub.sample()[0].targetY).toBe(RULES.minY);
  });

  it('a quick tap with a finger still counts as a one-tick hold', () => {
    const hub = new InputHub();
    hub.sample();
    hub.pointerDown(1, 0.2, 300, base);
    hub.pointerUp(1);
    expect(hub.sample()[0].hold).toBe(true);
    expect(hub.sample()[0].hold).toBe(false);
  });

  it('releaseAll lets go of keys and fingers', () => {
    const hub = new InputHub();
    hub.keyDown('KeyD');
    hub.keyDown('ArrowDown');
    hub.pointerDown(1, 0.9, 300, base);
    hub.releaseAll();
    const [a, b] = hub.sample();
    const none: PlayerInput = { move: 0, targetY: null, hold: false };
    expect(a).toEqual(none);
    expect(b).toEqual(none);
  });

  it('keys: W/S/D for the first player, arrows for the second', () => {
    const hub = new InputHub();
    hub.keyDown('KeyW');
    hub.keyDown('ArrowDown');
    hub.keyDown('ArrowLeft');
    const [a, b] = hub.sample();
    expect(a.move).toBe(-1);
    expect(a.hold).toBe(false);
    expect(b.move).toBe(1);
    expect(b.hold).toBe(true);
  });
});

describe('arm exponent k (drawing only)', () => {
  const phone = layout(360, 450); // a 360 px wide phone: the scene is 560 logical wide
  const desktop = layout(900, 600);

  it('layouts: at least 560 logical wide, so nobody is cut off', () => {
    expect(phone.W).toBeGreaterThanOrEqual(560);
    expect(phone.K).toBeCloseTo(360 / 560);
    expect(desktop.W).toBeCloseTo(900);
    expect(layout(300, 900).W).toBeGreaterThanOrEqual(560);
  });

  it('at 900 px wide k is in range and the two gurshas touch exactly when equal arms reach the clash distance', () => {
    const k = armExponent(desktop.W);
    expect(k).toBeGreaterThan(K_MIN);
    expect(k).toBeLessThan(K_MAX);
    expect(Math.abs(clashGap(desktop.W, k))).toBeLessThan(0.5);
  });

  it('at 360 px wide the players are close, so k is clamped to 2.2 and the gurshas already overlap', () => {
    const k = armExponent(phone.W);
    expect(k).toBe(K_MAX);
    expect(clashGap(phone.W, k)).toBeLessThan(0);
    // wider screens need less exaggeration than narrow ones
    expect(armExponent(desktop.W)).toBeLessThan(k);
  });

  it('k is always within 1..2.2', () => {
    for (const w of [560, 600, 700, 800, 900, 1200, 1600, 3000]) {
      const k = armExponent(w);
      expect(k).toBeGreaterThanOrEqual(K_MIN);
      expect(k).toBeLessThanOrEqual(K_MAX);
    }
  });

  it('travel 1 still lands exactly on the mouth, whatever k is', () => {
    for (const W of [phone.W, desktop.W]) {
      const k = armExponent(W);
      expect(Math.pow(1, k)).toBe(1);
      for (const size of [0.15, 1]) {
        // the hand ends 66 + 17 size short of the other player's x, as in the prototype
        expect(handXAt(W, 0, 1, size)).toBeCloseTo(W / 2 + Math.min(W * 0.34, 350) - (42 + 24 + 17 * size));
      }
    }
    expect(foodRadius(1)).toBe(37);
    expect(meetingExtension(900)).toBeGreaterThan(0);
  });
});

describe('engine and interpolation', () => {
  const none = (): [PlayerInput, PlayerInput] => [
    { move: 0, targetY: null, hold: false },
    { move: 0, targetY: null, hold: false },
  ];

  it('runs exactly the ticks that are due and carries the remainder', () => {
    const e = new Engine(1);
    e.advance(e.tickMs * 2.5, none);
    expect(e.state.tick).toBe(2);
    expect(e.alpha).toBeCloseTo(0.5);
    e.advance(e.tickMs * 0.5, none);
    expect(e.state.tick).toBe(3);
  });

  it('after a stall it catches up at most 5 ticks and drops the rest', () => {
    const e = new Engine(1);
    e.advance(5000, none);
    expect(e.state.tick).toBe(MAX_CATCH_UP_TICKS);
    expect(e.alpha).toBe(0);
  });

  it('interpolates between the last two states', () => {
    const a = createInitialState(1);
    a.phase = 'playing';
    const b = structuredClone(a);
    b.tick = 1;
    b.players[0].y = 300;
    a.players[0].y = 280;
    expect(blend(a, b, 0.5)[0].y).toBeCloseTo(290);
    expect(blend(a, b, 1)[0].y).toBe(300);
  });

  it('never interpolates across a round reset', () => {
    const a = createInitialState(1);
    a.phase = 'roundOver';
    a.round = 1;
    a.players[0].y = 380;
    a.players[0].belly = 100;
    const b = structuredClone(a);
    b.tick = a.tick + 1;
    b.phase = 'countdown';
    b.round = 2;
    b.players[0].y = RULES.startY;
    b.players[0].belly = 0;
    expect(isReset(a, b)).toBe(true);
    expect(blend(a, b, 0.4)[0].y).toBe(RULES.startY);
    expect(blend(a, b, 0.4)[0].belly).toBe(0);
    // a replayed round keeps its number but still resets
    b.round = 1;
    expect(isReset(a, b)).toBe(true);
  });

  it('a charge that was just thrown does not glide down through the hold pose', () => {
    const a = createInitialState(1);
    a.phase = 'playing';
    a.players[0].charge = 50;
    const b = structuredClone(a);
    b.tick = 1;
    b.players[0].charge = 0;
    b.players[0].arm = 'out';
    expect(blend(a, b, 0.5)[0].charge).toBe(0);
  });
});
