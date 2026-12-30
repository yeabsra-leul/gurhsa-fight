import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULES, advanceArmBy, createInitialState, predictPlayer, step, type GameState } from '../src';
import { HOLD, armOut, IDLE, coverage, of, playingState, run, scriptedInputs, type Pair } from './helpers';

function play(seed: number, inputs: Pair[]) {
  let s: GameState = createInitialState(seed);
  const events = [];
  for (const i of inputs) {
    const r = step(s, i);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

describe('determinism', () => {
  const inputs = scriptedInputs(7, 6000);

  it('same seed + inputs gives an identical final state and event log', () => {
    const a = play(123, inputs);
    const b = play(123, inputs);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.events).toEqual(b.events);
    // The script must actually exercise the rules.
    const types = new Set(a.events.map((e) => e.type));
    expect(types.has('throw')).toBe(true);
    expect(types.has('hit') || types.has('clash')).toBe(true);
  });

  it('the state is plain JSON: a round trip through JSON mid-game changes nothing', () => {
    const a = play(5, inputs);
    let s: GameState = createInitialState(5);
    inputs.forEach((i, n) => {
      if (n % 97 === 0) s = JSON.parse(JSON.stringify(s));
      s = step(s, i).state;
    });
    expect(s).toEqual(a.state);
  });

  it('different seeds only change cosmetic fx, never the rules outcome', () => {
    const a = play(1, inputs).state;
    const b = play(2, inputs).state;
    expect({ ...a, rng: 0 }).toEqual({ ...b, rng: 0 });
  });

  it('does not modify the state passed in', () => {
    const s = playingState();
    const frozen = JSON.stringify(s);
    const deepFreeze = (o: unknown) => {
      if (o && typeof o === 'object') {
        Object.values(o).forEach(deepFreeze);
        Object.freeze(o);
      }
    };
    deepFreeze(s);
    expect(() => step(s, [HOLD, HOLD])).not.toThrow();
    expect(JSON.stringify(s)).toBe(frozen);
  });

  it('events are returned beside the state, not stored in it', () => {
    const r = run(playingState(), 1, () => [HOLD, IDLE]);
    expect(JSON.stringify(r.state)).not.toContain('events');
    expect(Object.keys(r.state).sort()).toEqual(
      ['matchWinner', 'phase', 'phaseTick', 'players', 'rng', 'round', 'roundWinner', 'tick', 'wins'],
    );
  });
});

describe('fairness', () => {
  const swap = (p: Pair): Pair => [p[1], p[0]];
  const flip = (w: 0 | 1 | null) => (w === null ? null : ((1 - w) as 0 | 1));

  const MIRROR_SCRIPTS = [1, 2, 3, 4, 5, 6];
  const MIRROR_TICKS = 14000;

  it.each(MIRROR_SCRIPTS)('swapping the players swaps the result exactly (script %i)', (n) => {
    const inputs = scriptedInputs(n * 101, MIRROR_TICKS);
    const a = play(9, inputs);
    const b = play(9, inputs.map(swap));
    expect(b.state.players[0]).toEqual(a.state.players[1]);
    expect(b.state.players[1]).toEqual(a.state.players[0]);
    expect(b.state.wins).toEqual([a.state.wins[1], a.state.wins[0]]);
    expect(b.state.roundWinner).toBe(flip(a.state.roundWinner));
    expect(b.state.matchWinner).toBe(flip(a.state.matchWinner));
    expect(b.state.round).toBe(a.state.round);
    expect(b.state.phase).toBe(a.state.phase);
    // Events must mirror too (same types, same order).
    expect(b.events.map((e) => e.type)).toEqual(a.events.map((e) => e.type));
  });

  it('the mirror scripts really exercised hits, misses, clashes, overcharges and a finished match', () => {
    // Runs the same scripts itself, so it passes on its own (e.g. with -t) as well as in the full file.
    const totals = { throw: 0, hit: 0, miss: 0, messy: 0, clash: 0, overcharge: 0, roundWon: 0, roundReplay: 0, matchOver: 0 };
    for (const n of MIRROR_SCRIPTS) {
      for (const [k, v] of Object.entries(coverage(play(9, scriptedInputs(n * 101, MIRROR_TICKS)).events))) {
        totals[k as keyof typeof totals] += v;
      }
    }
    expect(totals.hit).toBeGreaterThan(30);
    expect(totals.miss).toBeGreaterThan(5);
    expect(totals.messy).toBeGreaterThan(5);
    expect(totals.clash).toBeGreaterThan(3);
    expect(totals.overcharge).toBeGreaterThan(5);
    expect(totals.roundWon).toBeGreaterThan(5);
    expect(totals.matchOver).toBeGreaterThanOrEqual(1);
  });

  it('both players start every round at the same height', () => {
    const s = createInitialState(1);
    expect(s.players[0].y).toBe(s.players[1].y);
  });

  it('identical inputs on both sides stay symmetric and clash', () => {
    const hold = Array.from({ length: 40 }, () => [HOLD, HOLD] as Pair);
    const release = Array.from({ length: 60 }, () => [IDLE, IDLE] as Pair);
    const r = play(1, [...Array.from({ length: RULES.countdownTicks }, () => [IDLE, IDLE] as Pair), ...hold, ...release]);
    expect(of(r.events, 'clash')).toHaveLength(1);
    expect(r.state.players[0].belly).toBe(0);
    expect(r.state.players[1].belly).toBe(0);
  });
});

describe('purity', () => {
  it('core source uses no DOM, network, timers or Math.random', () => {
    const dir = join(__dirname, '..', 'src');
    const banned = /\b(Math\.random|setTimeout|setInterval|requestAnimationFrame|Date\.now|performance\.now|window|document|fetch|WebSocket|localStorage)\b/;
    for (const f of readdirSync(dir)) {
      const code = readFileSync(join(dir, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(code, f).not.toMatch(banned);
    }
  });
});

describe('helpers for a client that draws ahead', () => {
  it('predictPlayer is what step does to a player nothing else touches', () => {
    let s = playingState();
    let p = s.players[0];
    for (let i = 0; i < 200; i++) {
      const input = { move: i < 60 ? 1 : -1, targetY: null, hold: i % 90 < 50 };
      s = step(s, [input, IDLE]).state;
      p = predictPlayer(p, input);
      expect({ ...p, outcome: null }).toEqual({ ...s.players[0], outcome: null });
    }
  });

  it('advanceArmBy follows the arm and leaves it waiting at the target', () => {
    const s = playingState();
    armOut(s, 0, 0.5, 5);
    const p = s.players[0];
    expect(advanceArmBy(p, 2.5).travel).toBeCloseTo(7.5 / p.armDur);
    const far = advanceArmBy(p, 500);
    expect([far.arm, far.travel]).toEqual(['out', 1]);
    expect(p.armT).toBe(5); // the input is not touched
  });
});
