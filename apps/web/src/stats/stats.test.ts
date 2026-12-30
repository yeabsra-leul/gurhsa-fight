import { createInitialState, rulesForVariant, step, type PlayerInput } from '@gursha/core';
import { Bot } from '@gursha/ai';
import { describe, expect, it } from 'vitest';
import { MatchRecorder, loadRecords, saveRecord, totals, type MatchRecord } from './record';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('match stats', () => {
  it('records a whole match, each side separately, and saves it once', () => {
    const store = memory();
    const rec = new MatchRecorder({ variant: 'quick', difficulty: 'hard' }, (r) => saveRecord(r, store));
    const rules = rulesForVariant('quick');
    const bots = [new Bot('easy', 1, 0, rules), new Bot('hard', 2, 1, rules)] as const;
    let s = createInitialState(5, rules);
    const throws = [0, 0];
    for (let t = 0; t < 36000 && s.phase !== 'matchOver'; t++) {
      const r = step(s, [bots[0].act(s), bots[1].act(s)] as [PlayerInput, PlayerInput], rules);
      s = r.state;
      for (const e of r.events) if (e.type === 'throw') throws[e.player]!++;
      rec.handle(r.events);
    }
    rec.flush();
    const all = loadRecords(store);
    expect(all).toHaveLength(1);
    const m = all[0]!;
    expect(m).toMatchObject({ variant: 'quick', difficulty: 'hard', winner: s.matchWinner === 0 ? 'human' : 'computer' });
    expect(m.rounds).toHaveLength(s.wins[0] + s.wins[1]);
    expect(m.rounds.every((x) => x > 0 && x < 300)).toBe(true);
    expect([m.human.sizes.length, m.computer.sizes.length]).toEqual(throws);
    expect(m.human.clash).toBe(m.computer.clash);
    for (const side of [m.human, m.computer]) expect(side.hit + side.messy + side.miss + side.clash).toBeLessThanOrEqual(side.sizes.length);
  });

  it('a left match has no winner; a match where nothing happened is not saved', () => {
    const saved: MatchRecord[] = [];
    const rec = new MatchRecorder({ variant: 'classic', difficulty: 'easy' }, (r) => saved.push(r));
    rec.flush();
    expect(saved).toHaveLength(0);
    rec.handle([{ type: 'throw', player: 0, size: 0.5, tick: 200 }]);
    rec.flush();
    expect(saved[0]!.winner).toBeNull();
    expect(totals(saved)).toMatchObject({ matches: 1, unfinished: 1, humanWins: 0 });
  });

  it('survives junk or missing storage', () => {
    expect(loadRecords({ getItem: () => 'nope', setItem: () => {} })).toEqual([]);
    expect(loadRecords(undefined)).toEqual([]);
  });
});

describe('online match stats', () => {
  it("records from this player's side, with a forfeit and the delay", () => {
    const saved: MatchRecord[] = [];
    const rec = new MatchRecorder({ variant: 'classic', difficulty: null, me: 1, online: true }, (r) => saved.push(structuredClone(r)));
    rec.handle([
      { type: 'go', tick: 180 },
      { type: 'throw', player: 1, size: 0.5, tick: 200 },
      { type: 'throw', player: 0, size: 0.9, tick: 201 },
    ]);
    rec.record.online = { pingMs: 84 };
    rec.finish(1);
    const m = saved.at(-1)!;
    expect(m).toMatchObject({ winner: 'human', online: { pingMs: 84 } });
    expect([m.human.sizes, m.computer.sizes]).toEqual([[0.5], [0.9]]);
  });
});
