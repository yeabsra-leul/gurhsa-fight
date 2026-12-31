import { RULES, type Rules } from './config';
import { sanitizeInput, sanitizeInputs } from './input';
import { nextRandom } from './rng';
import type {
  GameEvent,
  GameEventBody,
  GameState,
  PlayerIndex,
  PlayerInput,
  PlayerState,
  StepResult,
} from './types';

const PLAYERS: readonly PlayerIndex[] = [0, 1];
const other = (i: PlayerIndex): PlayerIndex => (i === 0 ? 1 : 0);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

type Emit = (e: GameEventBody) => void;

export function freshPlayer(rules: Rules): PlayerState {
  return {
    y: rules.startY,
    charge: 0,
    needRelease: false,
    arm: 'idle',
    armT: 0,
    armDur: 0,
    travel: 0,
    retractFrom: 1,
    size: 0,
    outcome: null,
    belly: 0,
    chew: 0,
    mess: 0,
    spill: 0,
    burn: 0,
    golden: false,
  };
}

export function createInitialState(seed: number, rules: Rules = RULES): GameState {
  return {
    tick: 0,
    phase: 'countdown',
    phaseTick: 0,
    round: 1,
    wins: [0, 0],
    roundWinner: null,
    matchWinner: null,
    rng: seed >>> 0,
    players: [freshPlayer(rules), freshPlayer(rules)],
  };
}

/**
 * Advance the game by exactly one tick (1/60 s). Pure: `prev` is never modified.
 *
 * Fairness: every player is updated from their own previous state and own input only.
 * Cross-player rules (clash, hit, win) then run on a snapshot of the whole tick, so
 * player 0 and player 1 are interchangeable. `rawInputs` is untrusted and sanitised.
 */
export function step(prev: GameState, rawInputs: unknown, rules: Rules = RULES): StepResult {
  const s = structuredClone(prev);
  const events: GameEvent[] = [];
  s.tick += 1;
  const emit: Emit = (e) => events.push({ tick: s.tick, ...e } as GameEvent);

  switch (s.phase) {
    case 'countdown':
      countdownTick(s, rules, emit);
      break;
    case 'playing':
      playTick(s, sanitizeInputs(rawInputs, rules), rules, emit);
      break;
    case 'roundOver':
      roundOverTick(s, rules, emit);
      break;
    case 'matchOver':
      break;
  }
  return { state: s, events };
}

// ---------------------------------------------------------------- mode scenery: a function of the round's clock

/** How far along the arm's path the egg hangs: where two gurshas would meet. */
const EGG_AT = 0.45;

/** The egg's height, `tick` ticks into a round's play. */
export function eggY(tick: number, rules: Rules): number {
  const f = (tick % rules.eggPeriodTicks) / rules.eggPeriodTicks;
  return rules.minY + (rules.maxY - rules.minY) * (f < 0.5 ? f * 2 : 2 - f * 2);
}

export type Grandma = 'away' | 'warn' | 'watch';

/** What Grandma is doing. She always warns first, and is not quite regular about it. */
export function grandmaAt(tick: number, rules: Rules): Grandma {
  const period = rules.watchPeriodTicks;
  if (!period) return 'away';
  const t = tick % period;
  const start = period - rules.watchTicks - ((Math.floor(tick / period) * 37) % 60);
  if (t >= start && t < start + rules.watchTicks) return 'watch';
  return t >= start - rules.watchWarnTicks && t < start ? 'warn' : 'away';
}

// ---------------------------------------------------------------- for clients (drawing only, never a result)

/** One player's next tick from their own input alone: what `step` would do to them if nothing touched them. */
export function predictPlayer(prev: PlayerState, input: PlayerInput, rules: Rules = RULES): PlayerState {
  const p = { ...prev };
  const arrived = updatePlayer(p, sanitizeInput(input, rules), p.chew > 0, rules, () => {});
  // how it ends is not ours to know, but the arm comes back in the same time unless there was a clash
  if (arrived) beginRetract(p, rules, 'miss', 1);
  return p;
}

/**
 * The arm `ticks` (may be fractional) further along its fixed path. An outgoing arm waits at the target:
 * how it ends is the server's decision. Nothing but the arm changes.
 */
export function advanceArmBy(prev: PlayerState, ticks: number, rules: Rules = RULES): PlayerState {
  const p = { ...prev };
  let left = Math.max(0, ticks);
  while (left >= 1 && p.arm !== 'idle' && !(p.arm === 'out' && p.armT >= p.armDur)) {
    advanceArm(p, rules);
    left -= 1;
  }
  if (left < 1 && p.arm === 'out') p.travel = Math.min(1, (p.armT + left) / p.armDur);
  else if (left < 1 && p.arm === 'back') p.travel = p.retractFrom * Math.max(0, 1 - (p.armT + left) / p.armDur);
  return p;
}

// ---------------------------------------------------------------- phases

function startRound(s: GameState, rules: Rules, replay: boolean): void {
  s.players = [freshPlayer(rules), freshPlayer(rules)];
  s.phase = 'countdown';
  s.phaseTick = 0;
  s.roundWinner = null;
  if (!replay) s.round += 1;
}

function countdownTick(s: GameState, rules: Rules, emit: Emit): void {
  if (s.phaseTick % rules.tickRate === 0) {
    emit({ type: 'countdown', n: Math.ceil((rules.countdownTicks - s.phaseTick) / rules.tickRate) });
  }
  s.phaseTick += 1;
  if (s.phaseTick >= rules.countdownTicks) {
    s.phase = 'playing';
    s.phaseTick = 0;
    emit({ type: 'go' });
  }
}

function roundOverTick(s: GameState, rules: Rules, emit: Emit): void {
  // Let arms finish retracting and faces settle. Nothing can score now.
  for (const p of s.players) {
    tickTimers(p);
    if (p.arm !== 'idle' && advanceArm(p, rules)) beginRetract(p, rules, p.outcome ?? 'miss', 1);
  }
  s.phaseTick += 1;
  if (s.phaseTick < rules.roundOverTicks) return;
  if (s.matchWinner !== null) {
    s.phase = 'matchOver';
    s.phaseTick = 0;
    emit({ type: 'matchOver', winner: s.matchWinner });
  } else {
    startRound(s, rules, s.roundWinner === null);
  }
}

function playTick(s: GameState, inputs: [PlayerInput, PlayerInput], rules: Rules, emit: Emit): void {
  const [p0, p1] = s.players;
  s.phaseTick += 1;

  // Chewing is judged from the start of the tick for everything below.
  const chewing: [boolean, boolean] = [p0.chew > 0, p1.chew > 0];

  // 1. Independent per-player update (own state + own input only).
  const arrived: [boolean, boolean] = [false, false];
  for (const i of PLAYERS) {
    arrived[i] = updatePlayer(s.players[i], inputs[i], chewing[i], rules, (e) => emit({ ...e, player: i } as GameEventBody));
  }

  // Mode rules, again each from the player's own state and the shared clock.
  const watching = grandmaAt(s.phaseTick, rules) === 'watch';
  for (const i of PLAYERS) {
    const p = s.players[i];
    if (watching && p.arm === 'idle' && p.charge > 0) {
      p.charge = 0;
      p.needRelease = true;
      p.chew = rules.chewTicks;
      p.belly = Math.min(rules.bellyMax, p.belly + rules.scoldBelly);
      emit({ type: 'scold', player: i, belly: p.belly });
    }
    if (rules.eggPeriodTicks && p.arm === 'out' && !p.golden && p.travel >= EGG_AT && (p.armT - 1) / p.armDur < EGG_AT && Math.abs(p.y - eggY(s.phaseTick, rules)) < rules.eggTolerance) {
      p.golden = true;
      emit({ type: 'golden', player: i });
    }
  }

  // 2. Clash, checked before any hit on the same tick.
  if (isClash(p0, p1, rules)) {
    const [fx, rng] = nextRandom(s.rng);
    s.rng = rng;
    emit({ type: 'clash', y: (p0.y + p1.y) / 2, fx });
    for (const p of s.players) beginRetract(p, rules, 'clash', p.travel);
    arrived[0] = arrived[1] = false;
  }

  // 3. Arrivals, resolved against a snapshot so order cannot matter.
  const snapshotY: [number, number] = [p0.y, p1.y];
  const hits: { from: PlayerIndex; to: PlayerIndex; size: number; worth: number }[] = [];
  const messes: PlayerIndex[] = [];
  for (const i of PLAYERS) {
    if (!arrived[i]) continue;
    const o = other(i);
    const p = s.players[i];
    const dy = Math.abs(snapshotY[i] - snapshotY[o]);
    const [fx, rng] = nextRandom(s.rng);
    s.rng = rng;
    if (dy < rules.hitBaseTolerance + rules.hitSizeTolerance * p.size && !chewing[o]) {
      hits.push({ from: i, to: o, size: p.size, worth: p.golden ? rules.eggBonus : 1 });
      beginRetract(p, rules, 'hit', 1);
    } else if (dy < rules.messyTolerance) {
      messes.push(o);
      beginRetract(p, rules, 'messy', 1);
      emit({ type: 'messy', from: i, to: o, size: p.size, fx });
    } else {
      beginRetract(p, rules, 'miss', 1);
      emit({ type: 'miss', from: i, to: o, size: p.size, fx });
    }
  }
  for (const o of messes) s.players[o].mess = rules.messTicks;
  for (const h of hits) {
    const t = s.players[h.to];
    t.belly = Math.min(rules.bellyMax, t.belly + (rules.bellyBase + rules.bellySize * h.size) * h.worth);
    t.chew = rules.chewTicks;
    t.burn = rules.burnTicks;
    t.charge = 0;
    t.needRelease = true; // does NOT touch t.arm: an arm already out keeps flying
    const [fx, rng] = nextRandom(s.rng);
    s.rng = rng;
    emit({ type: 'hit', from: h.from, to: h.to, size: h.size, belly: t.belly, fx });
  }

  // 4. Round end. Both full on the same tick means the round is replayed.
  const full: [boolean, boolean] = [p0.belly >= rules.bellyMax, p1.belly >= rules.bellyMax];
  if (!full[0] && !full[1]) return;
  s.phase = 'roundOver';
  s.phaseTick = 0;
  for (const p of s.players) p.charge = 0;
  if (full[0] && full[1]) {
    s.roundWinner = null;
    emit({ type: 'roundReplay' });
  } else {
    const winner: PlayerIndex = full[0] ? 1 : 0;
    s.roundWinner = winner;
    s.wins[winner] += 1;
    const matchWon = s.wins[winner] >= rules.winsNeeded;
    if (matchWon) s.matchWinner = winner;
    emit({ type: 'roundWon', winner, wins: [s.wins[0], s.wins[1]], matchWon });
  }
}

// ---------------------------------------------------------------- per player

function tickTimers(p: PlayerState): void {
  if (p.chew > 0) p.chew -= 1;
  if (p.mess > 0) p.mess -= 1;
  if (p.spill > 0) p.spill -= 1;
  if (p.burn > 0) p.burn -= 1;
}

/** Moves the arm one tick. Returns true when an outgoing arm reaches the target this tick. */
function advanceArm(p: PlayerState, rules: Rules): boolean {
  p.armT += 1;
  if (p.arm === 'windup') {
    if (p.armT >= p.armDur) {
      p.arm = 'out';
      p.armT = 0;
      p.armDur = rules.outTicks(p.size);
      p.travel = 0;
    }
    return false;
  }
  if (p.arm === 'out') {
    p.travel = Math.min(1, p.armT / p.armDur);
    return p.armT >= p.armDur;
  }
  // back
  p.travel = p.retractFrom * Math.max(0, 1 - p.armT / p.armDur);
  if (p.armT >= p.armDur) {
    p.arm = 'idle';
    p.armT = 0;
    p.armDur = 0;
    p.travel = 0;
    p.retractFrom = 1;
    p.size = 0;
    p.outcome = null;
    p.golden = false;
  }
  return false;
}

function beginRetract(p: PlayerState, rules: Rules, outcome: PlayerState['outcome'], from: number): void {
  p.arm = 'back';
  p.armT = 0;
  p.armDur = Math.max(1, Math.round(rules.retractTicks * from));
  p.retractFrom = from;
  p.travel = from;
  p.outcome = outcome;
}

function isClash(a: PlayerState, b: PlayerState, rules: Rules): boolean {
  return (
    a.arm === 'out' &&
    b.arm === 'out' &&
    a.travel >= rules.clashMinTravel &&
    b.travel >= rules.clashMinTravel &&
    a.travel + b.travel >= rules.clashCombinedTravel &&
    Math.abs(a.y - b.y) < rules.clashTolerance
  );
}

/** Returns true if this player's arm arrived at the target this tick. */
function updatePlayer(
  p: PlayerState,
  input: PlayerInput,
  wasChewing: boolean,
  rules: Rules,
  emit: (e: GameEventBody extends infer E ? (E extends unknown ? Omit<E, 'player'> : never) : never) => void,
): boolean {
  tickTimers(p);
  if (!input.hold) p.needRelease = false;

  if (p.arm !== 'idle') return advanceArm(p, rules); // no movement while the arm is out

  // Movement: targetY wins over move.
  const chargeFrac = clamp(p.charge / rules.chargeFullTicks, 0, 1);
  const burning = p.burn > 0;
  const speed =
    rules.speedPerTick * (1 - rules.chargeSlowdown * chargeFrac) * (wasChewing ? 1 - rules.chewSlowdown : 1) * (burning ? rules.burnSpeed : 1);
  // a burning mouth will not stay still, wherever it is steered
  const sway = (t: number) => (burning ? rules.burnSway * Math.sin(t * 0.3) : 0);
  if (input.targetY !== null) {
    p.y += clamp(input.targetY + sway(p.burn) - p.y, -speed, speed);
  } else {
    p.y += input.move * speed + sway(p.burn) - sway(p.burn + 1);
  }
  p.y = clamp(p.y, rules.minY, rules.maxY);

  // Charging. A chewing player, or one who has not let go since a spill/hit, cannot charge.
  if (input.hold) {
    if (!p.needRelease && !wasChewing) {
      p.charge += burning ? 2 : 1;
      if (p.charge > rules.overchargeTicks) {
        p.charge = 0;
        p.needRelease = true;
        p.spill = rules.spillTicks;
        emit({ type: 'overcharge' });
      }
    }
    return false;
  }

  // Release: throw whatever was charged. A tap shorter than minChargeTicks keeps charging
  // by itself and throws the moment it reaches it (pressing again just continues the charge).
  if (p.charge > 0) {
    if (p.charge < rules.minChargeTicks) {
      p.charge += 1;
      if (p.charge < rules.minChargeTicks) return false;
    }
    p.size = clamp(p.charge / rules.chargeFullTicks, rules.minSize, 1);
    p.charge = 0;
    p.outcome = null;
    p.golden = false;
    p.armT = 0;
    p.travel = 0;
    p.retractFrom = 1;
    if (rules.windupTicks > 0) {
      p.arm = 'windup';
      p.armDur = rules.windupTicks;
    } else {
      p.arm = 'out';
      p.armDur = rules.outTicks(p.size);
    }
    emit({ type: 'throw', size: p.size });
  }
  return false;
}
