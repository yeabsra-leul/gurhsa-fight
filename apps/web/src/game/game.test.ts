import { RULES, VARIANT_IDS, createInitialState, freshPlayer, rulesForVariant, step, type PlayerInput } from '@gursha/core';
import { describe, expect, it } from 'vitest';
import { artSeconds, foodRadius, handXAt, viewOf } from '../art/port';
import { Engine, MAX_CATCH_UP_TICKS } from './engine';
import { InputHub } from './inputhub';
import { blend, isReset } from './interp';
import { Latch } from './latch';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from './prefs';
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
    const idle: PlayerInput = { move: 0, targetY: null, hold: false };
    const run = (n: number) => {
      for (let i = 0; i < n; i++) s = step(s, [hub.sample(), idle]).state;
    };
    run(RULES.countdownTicks + 1);
    expect(s.phase).toBe('playing');
    hub.keyDown('KeyD');
    hub.keyUp('KeyD'); // down and up inside one tick
    run(RULES.minChargeTicks + 2);
    expect(s.players[0].arm).not.toBe('idle'); // the tap was not lost: it threw

    // a player who is locked out (needRelease) can free themselves with a release+press between ticks
    s.players[0].needRelease = true;
    hub.keyDown('ArrowLeft');
    run(3);
    hub.keyUp('ArrowLeft');
    hub.keyDown('ArrowLeft');
    run(1);
    expect(s.players[0].needRelease).toBe(false);
  });
});

describe('one human: the whole screen and either keyboard scheme', () => {
  it('any finger anywhere holds; its slide steers (1.3x), clamped to the mouth range', () => {
    const hub = new InputHub();
    hub.pointerDown(1, 300, 275);
    hub.pointerMove(1, 310); // +10 logical px -> 13 px of mouth height
    const a = hub.sample();
    expect(a.hold).toBe(true);
    expect(a.targetY).toBeCloseTo(275 + 13);
    hub.pointerMove(1, -5000);
    expect(hub.sample().targetY).toBe(RULES.minY);
    hub.pointerUp(1);
    const b = hub.sample();
    expect(b.hold).toBe(false);
    expect(b.targetY).toBeNull();
  });

  it('two fingers at once: holding continues until the last one lifts; the oldest finger aims', () => {
    const hub = new InputHub();
    hub.pointerDown(1, 100, 275);
    hub.pointerDown(2, 400, 275);
    hub.pointerMove(1, 110);
    hub.pointerMove(2, 380); // the second finger moving does not take over the aim
    expect(hub.sample().targetY).toBeCloseTo(275 + 13);
    hub.pointerUp(1);
    expect(hub.sample().hold).toBe(true); // the other finger is still down
    expect(hub.sample().targetY).toBeCloseTo(275 + (380 - 400) * 1.3); // now the second finger aims
    hub.pointerUp(2);
    expect(hub.sample().hold).toBe(false);
  });

  it('a finger can slide anywhere (across the middle, off the edges) and stays the same finger', () => {
    const hub = new InputHub();
    hub.pointerDown(7, 300, 300);
    for (const y of [250, 150, 500, 320]) hub.pointerMove(7, y);
    expect(hub.fingerCount).toBe(1);
    expect(hub.sample().hold).toBe(true);
  });

  it('a quick tap with a finger still counts as a one-tick hold', () => {
    const hub = new InputHub();
    hub.sample();
    hub.pointerDown(1, 300, 275);
    hub.pointerUp(1);
    expect(hub.sample().hold).toBe(true);
    expect(hub.sample().hold).toBe(false);
  });

  it('releaseAll lets go of keys and fingers, leaving nothing pending', () => {
    const hub = new InputHub();
    hub.keyDown('KeyD');
    hub.keyDown('ArrowDown');
    hub.pointerDown(1, 300, 275);
    hub.releaseAll();
    expect(hub.sample()).toEqual({ move: 0, targetY: null, hold: false });
  });

  it('both keyboard schemes steer and hold the same player', () => {
    for (const [up, down, hold] of [['KeyW', 'KeyS', 'KeyD'], ['ArrowUp', 'ArrowDown', 'ArrowLeft'], ['ArrowUp', 'KeyS', 'Space']] as const) {
      const hub = new InputHub();
      hub.keyDown(up);
      expect(hub.sample()).toMatchObject({ move: -1, hold: false });
      hub.keyUp(up);
      hub.keyDown(down);
      hub.keyDown(hold);
      expect(hub.sample()).toMatchObject({ move: 1, hold: true });
      hub.keyUp(hold);
      expect(hub.sample().hold).toBe(false);
    }
  });

  it('keys that are not the game\'s are ignored', () => {
    const hub = new InputHub();
    hub.keyDown('KeyZ');
    expect(hub.sample()).toEqual({ move: 0, targetY: null, hold: false });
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

describe('variants in the art and the HUD', () => {
  it('belly is drawn as a share of this variant\'s bellyMax', () => {
    for (const id of VARIANT_IDS) {
      const rules = rulesForVariant(id);
      const p = freshPlayer(rules);
      p.belly = rules.bellyMax / 2;
      expect(viewOf(p, 0, '', 1, rules).belly).toBeCloseTo(50);
      p.belly = rules.bellyMax;
      expect(viewOf(p, 0, '', 1, rules).belly).toBe(100); // full is full
    }
  });

  it('the gursha grows to full size exactly when the variant says charge is full', () => {
    for (const id of VARIANT_IDS) {
      const r = rulesForVariant(id);
      expect(artSeconds(r.chargeFullTicks, r)).toBeCloseTo(1.6);
      expect(artSeconds(r.overchargeTicks, r)).toBeCloseTo(2.3);
    }
    // classic is exactly charge / 60, as the prototype had it
    expect(artSeconds(100, RULES)).toBeCloseTo(100 / 60);
  });

  it('the windup draws as the hold pose at the hand, arm not yet moving', () => {
    const p = freshPlayer(RULES);
    p.arm = 'windup';
    p.size = 0.6;
    const v = viewOf(p, 0);
    expect(v.arm).toBe('out');
    expect(v.e).toBe(0);
    expect(v.sz).toBe(0.6);
  });
});

describe('remembered choices', () => {
  const store = (v: string | null) => ({ getItem: () => v });

  it('falls back to defaults for nothing, junk or unknown values', () => {
    expect(loadPrefs(store(null))).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(store('not json'))).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(store(JSON.stringify({ difficulty: 'impossible', variant: 'nope' })))).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(undefined)).toEqual(DEFAULT_PREFS);
  });

  it('round-trips valid choices, and keeps a valid half of a half-valid record', () => {
    let saved = '';
    savePrefs({ difficulty: 'hard', variant: 'grandma' }, { setItem: (_k, v) => void (saved = v) });
    expect(loadPrefs(store(saved))).toEqual({ difficulty: 'hard', variant: 'grandma' });
    expect(loadPrefs(store(JSON.stringify({ difficulty: 'easy', variant: 'x' })))).toEqual({ difficulty: 'easy', variant: DEFAULT_PREFS.variant });
  });
});
