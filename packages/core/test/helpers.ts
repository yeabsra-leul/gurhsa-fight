import { RULES, createInitialState, step, type GameEvent, type GameState, type PlayerInput, type Rules } from '../src';

export const IDLE: PlayerInput = { move: 0, targetY: null, hold: false };
export const HOLD: PlayerInput = { move: 0, targetY: null, hold: true };
export type Pair = [Partial<PlayerInput>, Partial<PlayerInput>];

/** A state already in the 'playing' phase. */
export function playingState(seed = 1, rules: Rules = RULES): GameState {
  let s = createInitialState(seed, rules);
  for (let i = 0; i < rules.countdownTicks; i++) s = step(s, [IDLE, IDLE], rules).state;
  if (s.phase !== 'playing') throw new Error('expected playing');
  return s;
}

/** Run n ticks, giving inputs from fn(tickIndex). Returns the final state and all events. */
export function run(
  state: GameState,
  n: number,
  fn: (i: number, s: GameState) => Pair = () => [IDLE, IDLE],
  rules: Rules = RULES,
): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  let s = state;
  for (let i = 0; i < n; i++) {
    const r = step(s, fn(i, s), rules);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

/** Put player i's arm mid-flight (plain JSON edit of a cloned state). */
export function armOut(s: GameState, i: 0 | 1, size: number, armT: number, rules: Rules = RULES): void {
  const p = s.players[i];
  p.arm = 'out';
  p.size = size;
  p.armDur = rules.outTicks(size);
  p.armT = armT;
  p.travel = armT / p.armDur;
  p.outcome = null;
}

export const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

/**
 * Test-only seeded generator for scripted inputs (core itself never uses Math.random).
 * Each player plays in short segments of different styles, and a shared wandering height is
 * used so both players often aim at the same place: that is what produces hits, clashes and
 * finished matches (not just misses).
 */
export function scriptedInputs(seed: number, n: number): Pair[] {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  type Style = 'tap' | 'half' | 'full' | 'over' | 'wander' | 'idle';
  const styles: Style[] = ['tap', 'half', 'full', 'full', 'over', 'wander', 'idle'];
  const seg = [
    { style: 'idle' as Style, left: 0, t: 0, follow: false, aim: 275 },
    { style: 'idle' as Style, left: 0, t: 0, follow: false, aim: 275 },
  ];
  let shared = 275;
  const out: Pair[] = [];
  for (let i = 0; i < n; i++) {
    if (i % 20 === 0) shared = Math.min(380, Math.max(170, shared + (rnd() - 0.5) * 120));
    const pair = seg.map((g) => {
      if (g.left <= 0) {
        g.style = styles[Math.floor(rnd() * styles.length)];
        g.left = 40 + Math.floor(rnd() * 200);
        g.t = 0;
        g.follow = rnd() < 0.7;
        g.aim = 170 + rnd() * 210;
      }
      g.left--;
      g.t++;
      const len = { tap: 1, half: 48, full: 96, over: 150, wander: 0, idle: 0 }[g.style];
      // Repeat the gesture: hold for `len` ticks, then rest for 70 ticks.
      const hold = len > 0 && g.t % (len + 70) <= len;
      return { move: 0, targetY: g.follow ? shared : g.aim, hold } as PlayerInput;
    });
    out.push(pair as Pair);
  }
  return out;
}

/** Counts what a run exercised, so tests can prove they are not passing vacuously. */
export function coverage(events: GameEvent[]) {
  const c = { throw: 0, hit: 0, miss: 0, messy: 0, clash: 0, overcharge: 0, roundWon: 0, roundReplay: 0, matchOver: 0 };
  for (const e of events) if (e.type in c) c[e.type as keyof typeof c]++;
  return c;
}
