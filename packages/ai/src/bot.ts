import { RULES, grandmaAt, type GameState, type PlayerInput, type PlayerState, type Rules } from '@gursha/core';
import { Rng } from './rng';

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: Level[] = ['easy', 'medium', 'hard'];

/** What makes a level: how late it sees, how well it dodges and aims, how long it charges. */
export interface BotParams {
  /** It sees the opponent this many ticks late (60 ticks = 1 s). */
  delayTicks: number;
  /** Chance of reacting to an incoming gursha at all. */
  dodgeChance: number;
  /** How far from the thrower's height it steps to get out of the way (core units; a hit needs under 28..48). */
  dodgeDistance: number;
  /** Standard deviation of its aiming error (core units). */
  aimError: number;
  /** How often it re-aims (seconds, min..max). */
  thinkSeconds: [number, number];
  /** Chance per re-aim that it wanders off to a random height. */
  distraction: number;
  /** How long it charges, as a fraction of a full charge (min..max). */
  greed: [number, number];
  /** It throws when its height is within this fraction of the hit tolerance. */
  alignFrac: number;
  /** Chance per gursha that it holds too long and spills. */
  blunder: number;
  /** Chance per gursha that it is a quick small one (a quarter charge or so) instead of a `greed` one. */
  jab: number;
  /** Chance per gursha that it throws at once when it sees an opening: the opponent chewing or pulling its arm back. */
  punish: number;
  /** Chance each time Grandma looks in that it stops charging for her. */
  minds: number;
}

export const PARAMS: Record<Level, BotParams> = {
  easy: { delayTicks: 30, dodgeChance: 0.1, dodgeDistance: 45, aimError: 50, thinkSeconds: [0.6, 1.3], distraction: 0.3, greed: [0.15, 0.8], alignFrac: 1.8, blunder: 0.12, jab: 0, punish: 0, minds: 0.5 },
  medium: { delayTicks: 20, dodgeChance: 0.45, dodgeDistance: 62, aimError: 24, thinkSeconds: [0.3, 0.8], distraction: 0.15, greed: [0.4, 1.0], alignFrac: 1.0, blunder: 0.04, jab: 0, punish: 0, minds: 0.8 },
  hard: { delayTicks: 14, dodgeChance: 0.65, dodgeDistance: 68, aimError: 20, thinkSeconds: [0.15, 0.4], distraction: 0.05, greed: [0.5, 1.0], alignFrac: 1.0, blunder: 0, jab: 0.25, punish: 0.85, minds: 0.97 },
};

const NEUTRAL: PlayerInput = { move: 0, targetY: null, hold: false };
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * A computer player. It only ever returns normal inputs (steer to a height, hold or not), one per tick,
 * exactly like a human. It sees its own state at once but the opponent's state `delayTicks` late.
 * Everything random comes from its own seeded generator: same seed and same game, same moves.
 */
export class Bot {
  private readonly rng: Rng;
  private readonly p: BotParams;
  private history: GameState[] = [];
  private think = 0;
  private goal: number | null = null;
  private dodge: 0 | 1 | 2 = 0;
  private holding = false;
  private want = 0;
  private wantSpill = false;
  private punishing = false;
  private watchCycle = -1;
  private obeys = true;

  constructor(
    level: Level | BotParams,
    seed: number,
    private readonly me: 0 | 1,
    private readonly rules: Rules = RULES,
  ) {
    this.p = typeof level === 'string' ? PARAMS[level] : level;
    this.rng = new Rng(seed);
  }

  private opponent(): PlayerState | null {
    const seen = this.history[0];
    return seen ? seen.players[this.me === 0 ? 1 : 0] : null;
  }

  /** Call once per tick with the current game state; returns this tick's input. */
  act(state: GameState): PlayerInput {
    this.history.push(state);
    if (this.history.length > this.p.delayTicks + 1) this.history.shift();
    if (state.phase !== 'playing') {
      this.holding = false;
      this.goal = null;
      this.dodge = 0;
      this.think = 0;
      return { ...NEUTRAL };
    }
    const mine = state.players[this.me];
    const opp = this.opponent()!;
    const r = this.rules;

    // ---- an opening, judged only from what it has seen. A chew has a known length, so it can count down from the
    // late picture and throw so the gursha lands just as the chewing (which makes them immune) ends.
    const size = clamp(mine.charge / r.chargeFullTicks, r.minSize, 1);
    const chewLeft = opp.chew - this.p.delayTicks;
    const opening = opp.arm === 'back' || (opp.chew > 0 && chewLeft <= r.windupTicks + r.outTicks(size));

    // ---- where to be
    this.think -= 1;
    const incoming = opp.arm === 'out' || opp.arm === 'windup';
    if (incoming && this.dodge === 0) {
      this.dodge = this.rng.chance(this.p.dodgeChance) ? 1 : 2;
      if (this.dodge === 1) {
        // The thrower is frozen while its arm is out, so step to the side that is `dodgeDistance` from its
        // height: the nearer one that is inside the room. Decided once, not every tick.
        const d = this.p.dodgeDistance;
        const up = opp.y - d;
        const down = opp.y + d;
        const ok = (y: number) => y >= r.minY && y <= r.maxY;
        if (Math.abs(mine.y - opp.y) >= d) this.goal = mine.y;
        else if (ok(up) && (!ok(down) || Math.abs(up - mine.y) <= Math.abs(down - mine.y))) this.goal = up;
        else this.goal = clamp(down, r.minY, r.maxY);
      }
    }
    if (!incoming && this.dodge !== 0) {
      this.dodge = 0;
      this.think = 0;
    }
    if (this.dodge === 1) {
      // dodging: stay at the chosen spot until the gursha has landed (do not walk back into it)
    } else if (opening && this.punishing) {
      this.goal = opp.y; // it cannot dodge or answer right now: line up on it
    } else if (this.think <= 0) {
      this.think = Math.round(this.rng.range(...this.p.thinkSeconds) * r.tickRate);
      this.goal = this.rng.chance(this.p.distraction) ? this.rng.range(r.minY, r.maxY) : opp.y + this.rng.gauss() * this.p.aimError;
    }
    const targetY = this.goal === null ? null : clamp(this.goal, r.minY, r.maxY);

    // ---- when to charge and throw
    let hold = false;
    if (mine.arm !== 'idle') {
      this.holding = false;
    } else if (mine.chew > 0 || mine.needRelease) {
      this.holding = false; // cannot charge now; letting go is what frees a spilled or hit player
    } else if (!this.holding) {
      this.holding = true;
      this.wantSpill = this.rng.chance(this.p.blunder);
      const frac = this.rng.range(...this.p.greed);
      const jab = this.p.jab > 0 && this.rng.chance(this.p.jab);
      const share = jab ? this.rng.range(r.minSize, 0.4) : frac;
      this.want = this.wantSpill ? r.overchargeTicks + 5 : Math.max(r.minChargeTicks, Math.round(share * r.chargeFullTicks));
      this.punishing = this.p.punish > 0 && this.rng.chance(this.p.punish);
      hold = true;
    } else {
      hold = true;
      const tol = r.hitBaseTolerance + r.hitSizeTolerance * size;
      const aligned = Math.abs(mine.y - opp.y) < tol * this.p.alignFrac;
      const limit = r.overchargeTicks - 6;
      const ready = mine.charge >= this.want;
      const pounce = this.punishing && opening && mine.charge >= r.minChargeTicks;
      if (!this.wantSpill && (((ready || pounce) && aligned) || mine.charge >= limit)) {
        hold = false;
        this.holding = false;
      }
    }
    // Grandma is in plain sight: throw what is in hand before she looks, and do not start another
    if (grandmaAt(state.phaseTick, r) !== 'away') {
      const k = Math.floor(state.phaseTick / r.watchPeriodTicks);
      if (k !== this.watchCycle) {
        this.watchCycle = k;
        this.obeys = this.rng.chance(this.p.minds);
      }
      if (this.obeys) {
        hold = false;
        this.holding = false;
      }
    }
    return { move: 0, targetY, hold };
  }
}
