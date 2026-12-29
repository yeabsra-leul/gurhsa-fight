import { RULES, VARIANT_IDS, createInitialState, rulesForVariant, step, type GameState, type PlayerInput } from '@gursha/core';
import { describe, expect, it } from 'vitest';
import { Bot, LEVELS, PARAMS, type BotParams } from '../src';

function playState(): GameState {
  const s = createInitialState(1);
  s.phase = 'playing';
  return s;
}

function playMatch(a: Bot, b: Bot, seed: number, rules = RULES, maxTicks = 60 * 600) {
  let s = createInitialState(seed, rules);
  const inputs: PlayerInput[] = [];
  const events: string[] = [];
  for (let t = 0; t < maxTicks && s.phase !== 'matchOver'; t++) {
    const i: [PlayerInput, PlayerInput] = [a.act(s), b.act(s)];
    inputs.push(i[0], i[1]);
    const r = step(s, i, rules);
    s = r.state;
    for (const e of r.events) events.push(e.type);
  }
  return { s, inputs, events };
}

describe('computer player', () => {
  it('same seed, same game: same moves (its own RNG, nothing else)', () => {
    const a = playMatch(new Bot('medium', 5, 0), new Bot('easy', 6, 1), 9, RULES, 4000);
    const b = playMatch(new Bot('medium', 5, 0), new Bot('easy', 6, 1), 9, RULES, 4000);
    expect(b.inputs).toEqual(a.inputs);
    const c = playMatch(new Bot('medium', 7, 0), new Bot('easy', 6, 1), 9, RULES, 4000);
    expect(c.inputs).not.toEqual(a.inputs);
  });

  it('produces normal inputs only: a steering height in range or null, hold a real boolean, nothing else', () => {
    for (const level of LEVELS) {
      const { inputs } = playMatch(new Bot(level, 3, 0), new Bot(level, 4, 1), 2, RULES, 6000);
      for (const i of inputs) {
        expect(Object.keys(i).sort()).toEqual(['hold', 'move', 'targetY']);
        expect(typeof i.hold).toBe('boolean');
        expect(i.move).toBe(0);
        if (i.targetY !== null) {
          expect(i.targetY).toBeGreaterThanOrEqual(RULES.minY);
          expect(i.targetY).toBeLessThanOrEqual(RULES.maxY);
        }
      }
    }
  });

  it('sees the opponent N ticks late', () => {
    const exact: BotParams = { ...PARAMS.hard, delayTicks: 20, aimError: 0, distraction: 0, thinkSeconds: [1 / 60, 1 / 60], dodgeChance: 0 };
    const bot = new Bot(exact, 1, 0);
    const s = playState();
    s.players[1].y = 200;
    const seen: (number | null)[] = [];
    for (let t = 0; t < 40; t++) {
      if (t === 10) s.players[1].y = 350; // the opponent moves at tick 10
      seen.push(bot.act(structuredClone(s)).targetY); // the game hands out a new state object every tick
    }
    expect(seen[10 + 19]).toBe(200); // still the old height one tick before the delay is up
    expect(seen[10 + 20]).toBe(350);
  });

  it('does nothing outside the playing phase', () => {
    const bot = new Bot('hard', 1, 0);
    const s = createInitialState(1); // countdown
    expect(bot.act(s)).toEqual({ move: 0, targetY: null, hold: false });
  });

  it('a hard computer never spills; every level eventually throws', () => {
    const r = playMatch(new Bot('hard', 1, 0), new Bot('hard', 2, 1), 4, RULES, 6000);
    expect(r.events).not.toContain('overcharge');
    for (const level of LEVELS) expect(playMatch(new Bot(level, 1, 0), new Bot(level, 2, 1), 4, RULES, 6000).events).toContain('throw');
  });

  it('hard beats easy clearly, in every variant (the full 1,000-match check is scripts/matches.ts)', () => {
    for (const v of VARIANT_IDS) {
      const rules = rulesForVariant(v);
      let wins = 0;
      const N = 30;
      for (let n = 0; n < N; n++) {
        const hardSeat = (n % 2) as 0 | 1;
        const bots = [new Bot(hardSeat === 0 ? 'hard' : 'easy', n * 2 + 1, 0, rules), new Bot(hardSeat === 1 ? 'hard' : 'easy', n * 2 + 2, 1, rules)] as const;
        const r = playMatch(bots[0], bots[1], 100 + n, rules);
        if (r.s.matchWinner === hardSeat) wins++;
      }
      expect(wins / N).toBeGreaterThanOrEqual(0.85);
    }
  });
});
