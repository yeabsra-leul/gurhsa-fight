import { describe, expect, it } from 'vitest';
import { eggY, grandmaAt, rulesForVariant } from '../src';
import { HOLD, IDLE, armOut, of, playingState, run } from './helpers';

describe('spicy', () => {
  const rules = rulesForVariant('spicy');
  it('a fed mouth burns: it sways by itself and charges twice as fast', () => {
    let s = playingState(1, rules);
    armOut(s, 0, 1, rules.outTicks(1) - 1, rules);
    s = run(s, 1, undefined, rules).state;
    expect(s.players[1].burn).toBe(rules.burnTicks);
    s = run(s, rules.chewTicks, undefined, rules).state;
    const y = s.players[1].y;
    const r = run(s, 10, () => [IDLE, HOLD], rules).state;
    expect(r.players[1].charge).toBe(20);
    expect(r.players[1].y).not.toBeCloseTo(y);
    expect(run(r, rules.burnTicks, undefined, rules).state.players[1].burn).toBe(0);
  });
});

describe('holiday', () => {
  const rules = rulesForVariant('holiday');
  const fed = (through: boolean) => {
    const s = playingState(1, rules);
    armOut(s, 0, 1, Math.floor(rules.outTicks(1) * 0.45) - 1, rules);
    const y = eggY(s.phaseTick + 2, rules) + (through ? 0 : rules.eggTolerance + 20);
    for (const p of s.players) p.y = y;
    return run(s, rules.outTicks(1), () => [{ targetY: y }, { targetY: y }], rules);
  };
  it('a gursha through the egg is worth double', () => {
    const plain = fed(false);
    const gold = fed(true);
    expect(of(plain.events, 'golden')).toHaveLength(0);
    expect(of(gold.events, 'golden')).toHaveLength(1);
    expect(gold.state.players[1].belly).toBe(plain.state.players[1].belly * 2);
  });
});

describe('grandma', () => {
  const rules = rulesForVariant('grandma');
  it('warns, then feeds whoever is still charging, and only them', () => {
    const seen = Array.from({ length: rules.watchPeriodTicks }, (_, t) => grandmaAt(t, rules));
    expect(seen.indexOf('warn')).toBeGreaterThan(0);
    expect(seen.indexOf('watch') - seen.indexOf('warn')).toBe(rules.watchWarnTicks);
    const s = playingState(1, rules);
    s.phaseTick = seen.indexOf('watch') - 1;
    const r = run(s, 1, () => [HOLD, IDLE], rules);
    expect(of(r.events, 'scold')).toHaveLength(1);
    expect(r.state.players.map((p) => p.belly)).toEqual([rules.scoldBelly, 0]);
    expect(r.state.players[0].charge).toBe(0);
  });
});
