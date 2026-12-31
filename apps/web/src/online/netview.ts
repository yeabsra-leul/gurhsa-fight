// What to draw, given what the server has said and how old it is.
import { advanceArmBy, type GameState, type PlayerState, type Rules } from '@gursha/core';
import type { Seat } from '@gursha/protocol';

/** The opponent's movement is shown this many ticks behind the freshest news, so there are two points to glide between. */
export const INTERP_TICKS = 3;
/** Never draw an arm further ahead of its snapshot than this. */
const MAX_AHEAD = 30;
const WINDOW = 40;

/** Estimates which tick the server is on. The least delayed of the recent snapshots is the best witness. */
export class ServerClock {
  private offsets: number[] = [];

  constructor(private readonly tickMs: number) {}

  add(tick: number, atMs: number): void {
    this.offsets.push(tick - atMs / this.tickMs);
    if (this.offsets.length > WINDOW) this.offsets.shift();
  }

  reset(): void {
    this.offsets = [];
  }

  /** The tick of a snapshot that would arrive now. */
  arrival(now: number): number {
    return this.offsets.length ? now / this.tickMs + Math.max(...this.offsets) : 0;
  }

  /** The tick the server is on now: snapshots are half a round trip old when they arrive. */
  server(now: number, rttMs: number): number {
    return this.arrival(now) + rttMs / 2 / this.tickMs;
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The opponent between two snapshots of the same round. */
function between(history: readonly GameState[], i: Seat, tick: number): PlayerState {
  const latest = history[history.length - 1]!;
  let next = latest;
  for (let k = history.length - 1; k >= 0; k--) {
    const s = history[k]!;
    if (s.round !== latest.round || s.phase !== latest.phase) break;
    if (s.tick <= tick) {
      const a = s.players[i];
      const b = next.players[i];
      const t = next.tick > s.tick ? Math.min(1, (tick - s.tick) / (next.tick - s.tick)) : 1;
      return { ...b, y: lerp(a.y, b.y, t), charge: a.charge > 0 && b.charge > 0 ? lerp(a.charge, b.charge, t) : b.charge };
    }
    next = s;
  }
  return next.players[i];
}

/** A player whose arm is busy: its path is fixed, so it can be drawn where it is now. */
function armNow(p: PlayerState, ahead: number, rules: Rules): PlayerState {
  return { ...advanceArmBy(p, ahead, rules), charge: 0 };
}

export interface Sources {
  /** Recent snapshots, oldest first; the last one is the truth about belly, phase and wins. */
  history: readonly GameState[];
  seat: Seat;
  /** Our own predicted player, or null. */
  own: PlayerState | null;
  serverTick: number;
  arrivalTick: number;
  rules: Rules;
}

export function compose({ history, seat, own, serverTick, arrivalTick, rules }: Sources): GameState {
  const latest = history[history.length - 1]!;
  if (latest.phase !== 'playing') return latest;
  const ahead = Math.min(MAX_AHEAD, Math.max(0, serverTick - latest.tick));
  const other: Seat = seat === 0 ? 1 : 0;

  const them = latest.players[other];
  const theirs = them.arm === 'idle' ? between(history, other, arrivalTick - INTERP_TICKS) : armNow(them, ahead, rules);

  const truth = latest.players[seat];
  let mine = truth;
  const flying = truth.arm === 'idle' ? null : armNow(truth, ahead, rules);
  if (flying && flying.arm !== 'idle') mine = flying;
  else if (own) {
    // thrown here but not yet heard of there: show it held at the hand, which is what the wind-up looks like
    const arm = own.arm === 'windup' || own.arm === 'out' ? { arm: 'windup' as const, armT: 0, travel: 0, size: own.size } : { arm: 'idle' as const, armT: 0, travel: 0, size: 0 };
    mine = { ...truth, y: own.y, charge: own.charge, spill: own.spill, ...arm };
  }

  const players: [PlayerState, PlayerState] = seat === 0 ? [mine, theirs] : [theirs, mine];
  // two arms drawn ahead must not pass through each other while the server's clash is still on its way
  const [a, b] = players;
  const reach = a.travel + b.travel;
  if (a.arm === 'out' && b.arm === 'out' && reach > rules.clashCombinedTravel && Math.min(a.travel, b.travel) >= rules.clashMinTravel && Math.abs(a.y - b.y) < rules.clashTolerance) {
    const k = rules.clashCombinedTravel / reach;
    players[0] = { ...a, travel: a.travel * k };
    players[1] = { ...b, travel: b.travel * k };
  }
  // the egg and Grandma run on this clock: show them where the server has them now
  return { ...latest, phaseTick: latest.phaseTick + Math.round(ahead), players };
}
