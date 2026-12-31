import { describe, expect, it } from 'vitest';
import { CONFIG, RULES, VARIANT_IDS, createInitialState, deriveRules, rulesForVariant, step } from '../src';
import { HOLD, IDLE, armOut, of, playingState, run } from './helpers';

const FULL = RULES.chargeFullTicks; // 96 ticks = size 1

describe('hit', () => {
  it('lands on arrival, fills the belly, starts chewing and wipes the target charge', () => {
    const s = playingState();
    const charged = run(s, FULL, () => [HOLD, IDLE]); // player 0 charges to size 1
    expect(charged.state.players[0].charge).toBe(FULL);
    const thrown = run(charged.state, 1, () => [IDLE, IDLE]);
    const throwTick = thrown.state.tick;
    expect(of(thrown.events, 'throw')[0]).toMatchObject({ player: 0, size: 1 });
    expect(thrown.state.players[0].arm).toBe('windup'); // 0.2 s wind-up first

    // Same height (both at startY), so it must hit exactly outTicks(1) ticks after the throw.
    // The target starts charging late in the flight, so it has a charge when the food arrives.
    const flight = run(thrown.state, RULES.windupTicks + RULES.outTicks(1), (i) => [IDLE, i >= 20 ? HOLD : IDLE]);
    const hit = of(flight.events, 'hit');
    expect(hit).toHaveLength(1);
    expect(hit[0].tick).toBe(throwTick + RULES.windupTicks + RULES.outTicks(1));
    expect(hit[0]).toMatchObject({ from: 0, to: 1, size: 1 });
    const t = flight.state.players[1];
    expect(t.belly).toBe(RULES.bellyBase + RULES.bellySize * 1);
    expect(t.chew).toBe(RULES.chewTicks);
    expect(t.charge).toBe(0); // had ~13 ticks of charge, lost on the hit
    expect(flight.state.players[0].arm).toBe('back');
    expect(flight.state.players[0].outcome).toBe('hit');
  });

  it('small gursha: belly gain scales with size (4 + 28 * size)', () => {
    const s = playingState();
    s.players[0].charge = RULES.minChargeTicks; // already at the minimum: throws on release
    const r = run(s, 1 + RULES.windupTicks + RULES.outTicks(RULES.minChargeTicks / FULL));
    const hit = of(r.events, 'hit')[0];
    expect(hit.size).toBeCloseTo(15 / 96);
    expect(r.state.players[1].belly).toBeCloseTo(4 + 28 * (15 / 96));
  });

  it('hits just inside the tolerance and not at it', () => {
    const size = 1;
    const tol = RULES.hitBaseTolerance + RULES.hitSizeTolerance * size; // 48
    for (const [dy, expected] of [[tol - 0.01, 'hit'], [tol, 'messy']] as const) {
      const s = playingState();
      s.players[1].y = s.players[0].y + dy;
      armOut(s, 0, size, RULES.outTicks(size) - 1);
      // keep clash from taking priority: other arm idle
      const r = run(s, 1);
      expect(r.events.map((e) => e.type)).toContain(expected);
    }
  });
});

describe('minimum charge', () => {
  it('config: minChargeTicks is 15 (0.25 s), balance is 4 + 28 * size', () => {
    expect(RULES.minChargeTicks).toBe(15);
    expect(RULES.bellyBase).toBe(4);
    expect(RULES.bellySize).toBe(28);
  });

  it('a one-tick tap throws at exactly 15 charge ticks', () => {
    const s = playingState();
    const r = run(s, 40, (i) => [i === 0 ? HOLD : IDLE, IDLE]);
    const th = of(r.events, 'throw');
    expect(th).toHaveLength(1);
    expect(th[0].tick).toBe(s.tick + 15); // tick 1 = the tap, tick 15 = 15th charge tick
    expect(th[0].size).toBeCloseTo(15 / 96);
    // Not before: after 14 ticks nothing has been thrown and the charge is 14.
    const early = run(s, 14, (i) => [i === 0 ? HOLD : IDLE, IDLE]);
    expect(early.state.players[0].charge).toBe(14);
    expect(early.state.players[0].arm).toBe('idle');
  });

  it('pressing hold again before 15 continues the charge normally', () => {
    const s = playingState();
    // tap, 5 ticks released (auto-charging), then hold for 40 more ticks, then let go
    const r = run(s, 80, (i) => [i === 0 || (i >= 6 && i < 46) ? HOLD : IDLE, IDLE]);
    const th = of(r.events, 'throw');
    expect(th).toHaveLength(1);
    expect(th[0].size).toBeCloseTo(46 / 96); // 1 + 5 auto + 40 held
  });

  it('a hit during the automatic charge cancels the throw', () => {
    const s = playingState();
    s.players[0].charge = 3; // mid auto-charge, hold already released
    armOut(s, 1, 0.5, RULES.outTicks(0.5) - 1); // lands on player 0 this tick
    const r = run(s, 40);
    expect(of(r.events, 'hit')).toEqual([expect.objectContaining({ from: 1, to: 0 })]);
    expect(of(r.events, 'throw')).toHaveLength(0);
    expect(r.state.players[0].charge).toBe(0);
    expect(r.state.players[0].arm).toBe('idle');
  });

  describe.each(VARIANT_IDS)('balance, variant %s: damage per full cycle rises from quick tap to half to full charge', (id) => {
    const rules = rulesForVariant(id);
    const full = rules.chargeFullTicks;
    const sizeOf = (charge: number) => Math.min(1, Math.max(rules.minSize, Math.max(charge, rules.minChargeTicks) / full));
    // ticks from first press to the arm being ready again; a held charge is thrown on the release tick
    // (one more tick), a tap throws as it reaches the minimum
    const cycleOf = (charge: number) => {
      const eff = Math.max(charge, rules.minChargeTicks);
      return (charge < rules.minChargeTicks ? eff : charge + 1) + rules.windupTicks + rules.outTicks(sizeOf(charge)) + rules.retractTicks;
    };
    const perTick = (charge: number) => (rules.bellyBase + rules.bellySize * sizeOf(charge)) / cycleOf(charge);

    it('rises with charge (formula)', () => {
      expect(perTick(1)).toBeLessThan(perTick(full / 2));
      expect(perTick(full / 2)).toBeLessThan(perTick(full));
    });

    it('is what the simulation really does', () => {
      const measure = (hold: number) => {
        // plain damage: the egg's bonus is tested in modes.test.ts
        const plain = { ...rules, eggPeriodTicks: 0 };
        const s = playingState(1, plain);
        const total = cycleOf(hold);
        const r = run(s, total, (i) => [i < hold ? HOLD : IDLE, IDLE], plain);
        expect(r.state.players[0].arm).toBe('idle'); // cycle complete, ready again
        return r.state.players[1].belly / total;
      };
      expect(measure(1)).toBeCloseTo(perTick(1), 10);
      expect(measure(full / 2)).toBeCloseTo(perTick(full / 2), 10);
      expect(measure(full)).toBeCloseTo(perTick(full), 10);
    });

    it('a match is neither instant nor endless: full hits to fill a belly', () => {
      const fullHit = rules.bellyBase + rules.bellySize;
      const hits = Math.ceil(rules.bellyMax / fullHit);
      expect(hits).toBeGreaterThanOrEqual(2);
      expect(hits).toBeLessThanOrEqual(8);
      // a full charge fits inside the overcharge limit
      expect(rules.chargeFullTicks).toBeLessThan(rules.overchargeTicks);
    });
  });
});

describe('miss', () => {
  it('far away: miss, no belly, no mess', () => {
    const s = playingState();
    s.players[1].y = s.players[0].y + 120;
    armOut(s, 0, 1, RULES.outTicks(1) - 1);
    const r = run(s, 1);
    expect(of(r.events, 'miss')).toHaveLength(1);
    expect(r.state.players[1].belly).toBe(0);
    expect(r.state.players[1].mess).toBe(0);
    expect(r.state.players[0].outcome).toBe('miss');
  });

  it('near miss (under 85) is messy: visual only, no belly', () => {
    const s = playingState();
    s.players[1].y = s.players[0].y + 70;
    armOut(s, 0, 0.15, RULES.outTicks(0.15) - 1);
    const r = run(s, 1);
    expect(of(r.events, 'messy')).toHaveLength(1);
    expect(r.state.players[1].belly).toBe(0);
    expect(r.state.players[1].mess).toBe(RULES.messTicks);
    expect(r.state.players[1].chew).toBe(0);
  });
});

describe('clash', () => {
  it('both arms out, combined travel >= 0.9, close in height: both gurshas destroyed, no damage', () => {
    const s = playingState();
    armOut(s, 0, 1, 15);
    armOut(s, 1, 1, 15); // 15/34 each = 0.44 -> after the tick 16/34 each = 0.94 combined
    const r = run(s, 1);
    expect(of(r.events, 'clash')).toHaveLength(1);
    for (const p of r.state.players) {
      expect(p.arm).toBe('back');
      expect(p.outcome).toBe('clash');
      expect(p.belly).toBe(0);
    }
  });

  it('does not clash below the combined travel', () => {
    const s = playingState();
    armOut(s, 0, 1, 5);
    armOut(s, 1, 1, 5);
    const r = run(s, 1);
    expect(of(r.events, 'clash')).toHaveLength(0);
    expect(r.state.players[0].arm).toBe('out');
  });

  it('does not clash when the heights differ by 48 or more', () => {
    const s = playingState();
    s.players[1].y = s.players[0].y + RULES.clashTolerance;
    armOut(s, 0, 1, 20);
    armOut(s, 1, 1, 20);
    expect(of(run(s, 1).events, 'clash')).toHaveLength(0);
  });

  it('needs BOTH arms to have travelled clashMinTravel', () => {
    const s = playingState();
    armOut(s, 0, 1, 31); // about to arrive
    armOut(s, 1, 1, 1); // 2/34 = 0.06 after the tick: under 0.15
    const r = run(s, 1);
    expect(of(r.events, 'clash')).toHaveLength(0);
    expect(RULES.clashMinTravel).toBe(0.15);
  });

  it('is checked before hits: an arriving arm that meets another arm clashes instead of hitting', () => {
    const s = playingState();
    armOut(s, 0, 1, RULES.outTicks(1) - 1); // arrives this tick
    armOut(s, 1, 1, 10);
    const r = run(s, 1);
    expect(of(r.events, 'clash')).toHaveLength(1);
    expect(of(r.events, 'hit')).toHaveLength(0);
    expect(r.state.players[1].belly).toBe(0);
  });

  it('retracts from where the arm was, not from full reach', () => {
    const s = playingState();
    armOut(s, 0, 1, 15);
    armOut(s, 1, 1, 15);
    const r = run(s, 1).state.players[0];
    expect(r.retractFrom).toBeCloseTo(16 / 34);
    expect(r.armDur).toBeLessThan(RULES.retractTicks);
  });
});

describe('overcharge', () => {
  it('falls apart after 2.3 s, then needs a release before charging again', () => {
    const over = RULES.overchargeTicks; // 138
    const s = playingState();
    const a = run(s, over, () => [HOLD, IDLE]);
    expect(a.state.players[0].charge).toBe(over);
    expect(of(a.events, 'overcharge')).toHaveLength(0);

    const b = run(a.state, 1, () => [HOLD, IDLE]);
    expect(of(b.events, 'overcharge')).toEqual([expect.objectContaining({ player: 0 })]);
    expect(b.state.players[0].charge).toBe(0);
    expect(b.state.players[0].spill).toBeGreaterThan(0);
    expect(b.state.players[0].arm).toBe('idle'); // nothing was thrown

    // Still holding: no recharge, no throw.
    const c = run(b.state, 60, () => [HOLD, IDLE]);
    expect(c.state.players[0].charge).toBe(0);
    expect(of(c.events, 'throw')).toHaveLength(0);

    // Release, then hold: charges again.
    const d = run(c.state, 1, () => [IDLE, IDLE]);
    const e = run(d.state, 5, () => [HOLD, IDLE]);
    expect(e.state.players[0].charge).toBe(5);
  });
});

describe('chewing', () => {
  it('is immune while chewing, vulnerable again afterwards', () => {
    const s = playingState();
    // First hit.
    armOut(s, 0, 0.5, RULES.outTicks(0.5) - 1);
    const first = run(s, 1);
    expect(of(first.events, 'hit')).toHaveLength(1);
    const belly = first.state.players[1].belly;

    // Second arrives while chewing: the whole 0.75 s window is protected.
    let t = first.state;
    t = run(t, RULES.retractTicks + 2).state; // arm finished retracting
    expect(t.players[0].arm).toBe('idle');
    expect(t.players[1].chew).toBeGreaterThan(0);
    const during = structuredClone(t);
    armOut(during, 0, 0.5, RULES.outTicks(0.5) - 1);
    const r1 = run(during, 1);
    expect(of(r1.events, 'hit')).toHaveLength(0);
    expect(r1.state.players[1].belly).toBe(belly);

    // Last tick of the window is still protected; the next one is not.
    const rest = run(t, t.players[1].chew - 1).state; // chew: 1 tick left
    expect(rest.players[1].chew).toBe(1);
    const lastProtected = structuredClone(rest);
    armOut(lastProtected, 0, 0.5, RULES.outTicks(0.5) - 1);
    expect(of(run(lastProtected, 1).events, 'hit')).toHaveLength(0);
    const after = run(rest, 1).state;
    expect(after.players[1].chew).toBe(0);
    armOut(after, 0, 0.5, RULES.outTicks(0.5) - 1);
    expect(of(run(after, 1).events, 'hit')).toHaveLength(1);
  });

  it('a chewing player cannot charge, and must release hold after being hit', () => {
    const s = playingState();
    armOut(s, 0, 0.5, RULES.outTicks(0.5) - 1);
    let t = run(s, 1).state;
    expect(t.players[1].needRelease).toBe(true);
    // Holds all the way through chewing and beyond: never charges.
    t = run(t, RULES.chewTicks + 30, () => [IDLE, HOLD]).state;
    expect(t.players[1].chew).toBe(0);
    expect(t.players[1].charge).toBe(0);
    // Release, then hold: charging works again.
    t = run(t, 1).state;
    t = run(t, 4, () => [IDLE, HOLD]).state;
    expect(t.players[1].charge).toBe(4);
  });

  it('releasing during chew clears needRelease so charging resumes right after', () => {
    const s = playingState();
    armOut(s, 0, 0.5, RULES.outTicks(0.5) - 1);
    let t = run(s, 1).state;
    t = run(t, 5, () => [IDLE, IDLE]).state; // let go while chewing
    t = run(t, RULES.chewTicks, () => [IDLE, HOLD]).state;
    expect(t.players[1].charge).toBeGreaterThan(0);
  });

  it('a hit does not cancel an arm that is already out', () => {
    const s = playingState();
    armOut(s, 0, 0.5, RULES.outTicks(0.5) - 1);
    // Player 1's arm is out but far from arriving and too young to clash (< 0.15 after the tick).
    armOut(s, 1, 1, 0);
    const r = run(s, 1);
    expect(of(r.events, 'hit')).toHaveLength(1);
    expect(r.state.players[1].arm).toBe('out');
    expect(r.state.players[1].armT).toBe(1);
  });
});

describe('movement', () => {
  it('moves at 430/s and clamps to 170..380', () => {
    const s = playingState();
    const a = run(s, 6, () => [{ move: 1 }, IDLE]).state.players[0].y;
    expect(a - s.players[0].y).toBeCloseTo(430 / 10, 5);
    const b = run(s, 60, () => [{ move: -1 }, { move: 1 }]).state;
    expect(b.players[0].y).toBe(170);
    expect(b.players[1].y).toBe(380);
  });

  it('is slower while charging and while chewing, and impossible while the arm is out', () => {
    const base = playingState();
    const free = run(base, 1, () => [{ move: 1 }, IDLE]).state.players[0].y - 275;
    const full = structuredClone(base);
    full.players[0].charge = RULES.chargeFullTicks;
    const slow = run(full, 1, () => [{ move: 1, hold: true }, IDLE]).state.players[0].y - 275;
    expect(slow / free).toBeCloseTo(0.6, 5);
    const chewing = structuredClone(base);
    chewing.players[0].chew = 10;
    const slowC = run(chewing, 1, () => [{ move: 1 }, IDLE]).state.players[0].y - 275;
    expect(slowC / free).toBeCloseTo(0.6, 5);

    const out = structuredClone(base);
    armOut(out, 0, 1, 2);
    expect(run(out, 3, () => [{ move: 1 }, IDLE]).state.players[0].y).toBe(275);
  });

  it('targetY wins over move and never overshoots', () => {
    const s = playingState();
    const r = run(s, 1, () => [{ move: 1, targetY: 270 }, IDLE]).state.players[0].y;
    expect(r).toBe(270);
    const far = run(s, 1, () => [{ move: -1, targetY: 380 }, IDLE]).state.players[0].y;
    expect(far).toBeCloseTo(275 + 430 / 60, 5);
  });
});

describe('untrusted input', () => {
  it('clamps and ignores garbage', () => {
    const s = playingState();
    const junk: unknown[] = [
      [{ move: NaN, targetY: NaN, hold: 'yes' }, { move: Infinity, targetY: -1e9, hold: 1 }],
      [null, undefined],
      undefined,
      'nope',
      [{ move: '1', targetY: '300' }],
      [{ move: 50, targetY: null, hold: true }],
    ];
    for (const j of junk) {
      const r = step(s, j).state;
      for (const p of r.players) {
        expect(Number.isFinite(p.y)).toBe(true);
        expect(p.y).toBeGreaterThanOrEqual(170);
        expect(p.y).toBeLessThanOrEqual(380);
        expect(p.charge === 0 || p.charge === 1).toBe(true);
      }
    }
    // hold must be literally true; move is clamped to 1, so speed never exceeds the limit.
    expect(step(s, [{ move: 50 }, IDLE]).state.players[0].y - 275).toBeCloseTo(430 / 60, 5);
    expect(step(s, [{ hold: 'true' }, IDLE]).state.players[0].charge).toBe(0);
    // Infinite targetY is ignored, not clamped to the edge.
    expect(step(s, [{ targetY: Infinity }, IDLE]).state.players[0].y).toBe(275);
    expect(step(s, [{ targetY: 1e9 }, IDLE]).state.players[0].y).toBeCloseTo(275 + 430 / 60, 5);
  });
});

describe('same-tick double win', () => {
  const noClash = deriveRules({ ...CONFIG, clashTolerance: 0 });

  function bothArriveBothFull(rules: typeof RULES) {
    const s = playingState(1, rules);
    s.players[0].belly = 95;
    s.players[1].belly = 95;
    armOut(s, 0, 1, rules.outTicks(1) - 1, rules);
    armOut(s, 1, 1, rules.outTicks(1) - 1, rules);
    return run(s, 1, undefined, rules);
  }

  it('both full on the same tick: no winner, round is replayed with the same number', () => {
    const r = bothArriveBothFull(noClash);
    expect(of(r.events, 'hit')).toHaveLength(2);
    expect(of(r.events, 'roundReplay')).toHaveLength(1);
    expect(of(r.events, 'roundWon')).toHaveLength(0);
    expect(r.state.phase).toBe('roundOver');
    expect(r.state.roundWinner).toBeNull();
    expect(r.state.wins).toEqual([0, 0]);

    const after = run(r.state, noClash.roundOverTicks, undefined, noClash).state;
    expect(after.phase).toBe('countdown');
    expect(after.round).toBe(1);
    expect(after.players[0].belly).toBe(0);
    expect(after.players[1].belly).toBe(0);
    expect(after.players[0].y).toBe(after.players[1].y);
  });

  it('with the default rules the same situation is a clash, so a double win cannot happen in play', () => {
    const r = bothArriveBothFull(RULES);
    expect(of(r.events, 'clash')).toHaveLength(1);
    expect(r.state.phase).toBe('playing');
  });
});

describe('match flow', () => {
  function winRound(s: ReturnType<typeof playingState>, who: 0 | 1) {
    s.players[1 - who].belly = 95;
    armOut(s, who, 1, RULES.outTicks(1) - 1);
    return run(s, 1);
  }

  it('best of 3: first to two rounds wins; rounds and countdowns advance on their own', () => {
    let s = playingState();
    let r = winRound(s, 0);
    expect(of(r.events, 'roundWon')[0]).toMatchObject({ winner: 0, wins: [1, 0], matchWon: false });
    r = run(r.state, RULES.roundOverTicks);
    expect(r.state.phase).toBe('countdown');
    expect(r.state.round).toBe(2);
    r = run(r.state, RULES.countdownTicks);
    expect(r.state.phase).toBe('playing');
    expect(of(r.events, 'go')).toHaveLength(1);
    expect(of(r.events, 'countdown').map((e) => e.n)).toEqual([3, 2, 1]);

    r = winRound(r.state, 1);
    expect(r.state.wins).toEqual([1, 1]);
    r = run(r.state, RULES.roundOverTicks + RULES.countdownTicks);
    r = winRound(r.state, 1);
    expect(of(r.events, 'roundWon')[0]).toMatchObject({ winner: 1, matchWon: true });
    expect(r.state.matchWinner).toBe(1);
    r = run(r.state, RULES.roundOverTicks);
    expect(r.state.phase).toBe('matchOver');
    expect(of(r.events, 'matchOver')).toHaveLength(1);
    // Terminal.
    const frozen = run(r.state, 100, () => [HOLD, HOLD]).state;
    expect(frozen.players).toEqual(r.state.players);
  });

  it('input is ignored during the countdown', () => {
    let s = createInitialState(1);
    for (let n = 0; n < RULES.countdownTicks - 1; n++) s = step(s, [{ move: 1, hold: true }, { move: -1, hold: true }]).state;
    expect(s.phase).toBe('countdown');
    expect(s.players[0].y).toBe(275);
    expect(s.players[0].charge).toBe(0);
    expect(s.players[1].charge).toBe(0);
  });
});
