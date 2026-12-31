// One room: two seats and at most one match. No sockets in here, only who is connected and what they sent.
import { createInitialState, sanitizeInput, step, type GameEvent, type GameState, type PlayerInput, type Rules, type VariantId } from '@gursha/core';
import { DEFAULT_NAMES, MAX_PAUSES, SLOW_MS, extraWindupMs, type CloseReason, type InputMsg, type RoomInfo, type Seat } from '@gursha/protocol';

export interface Timing {
  /** The longest one disconnection may last. In a finished match, how long to wait for a player. */
  graceMs: number;
  /** All the disconnected time a player has in one match. */
  budgetMs: number;
  /** Countdown before play goes on after a disconnection. */
  resumeMs: number;
  /** How long a room waits for a host who is not connected (they are off sending the link). */
  lobbyGraceMs: number;
  /** Longest a room waits for a friend. */
  lobbyMaxMs: number;
  /** Longest a finished match stays open for a rematch. */
  overMaxMs: number;
}

const NEUTRAL: PlayerInput = { move: 0, targetY: null, hold: false };
/** Inputs wait in line, one used per tick. Beyond this many, repeats are thrown away to catch up. */
const QUEUE_TARGET = 4;
const QUEUE_MAX = 30;
/** Ping samples kept per player: about five seconds' worth. */
const PING_SAMPLES = 10;

export interface Player {
  token: string;
  name: string;
  /** null while disconnected. */
  conn: string | null;
  goneAt: number;
  /** Disconnected time used up in this match, not counting the current outage. */
  outMs: number;
  /** Disconnections in this match. */
  drops: number;
  /** Recent round trips, ms. */
  rtts: number[];
  away: boolean;
  queue: InputMsg[];
  input: PlayerInput;
  lastSeq: number;
  usedSeq: number;
  rematch: boolean;
}

function median(a: readonly number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export class Room {
  players: [Player | null, Player | null] = [null, null];
  phase: 'lobby' | 'match' | 'over' = 'lobby';
  state: GameState | null = null;
  forfeit = false;
  /** Set when the room should be deleted. */
  closed: CloseReason | null = null;
  private since: number;
  /** The match is stopped by a disconnection, until the countdown after it has run out. */
  private held = false;
  private resumeAt: number | null = null;
  /** The rules of the round being played: `rules` with this round's wind-up. */
  private roundRules: Rules;

  constructor(
    readonly code: string,
    readonly variant: VariantId,
    readonly rules: Rules,
    private readonly timing: Timing,
    private readonly seed: () => number,
    now: number,
  ) {
    this.since = now;
    this.roundRules = rules;
  }

  /** This round's wind-up in ticks. */
  get windupTicks(): number {
    return this.roundRules.windupTicks;
  }

  ping(i: Seat, ms: number): void {
    const p = this.players[i];
    if (!p) return;
    p.rtts.push(ms);
    if (p.rtts.length > PING_SAMPLES) p.rtts.shift();
  }

  /** Set as each round starts, after the countdown has given time to measure. */
  private setWindup(): void {
    const slower = Math.max(...this.players.map((p) => median(p?.rtts ?? [])));
    this.roundRules = { ...this.rules, windupTicks: this.rules.windupTicks + Math.round((extraWindupMs(slower) * this.rules.tickRate) / 1000) };
  }

  seat(i: Seat, token: string, conn: string, now: number, name: string = DEFAULT_NAMES[i]): Player {
    const p: Player = { token, name, conn, goneAt: now, outMs: 0, drops: 0, rtts: [], away: false, queue: [], input: NEUTRAL, lastSeq: -1, usedSeq: -1, rematch: false };
    this.players[i] = p;
    return p;
  }

  seatOf(token: string): Seat | null {
    const i = this.players.findIndex((p) => p?.token === token);
    return i < 0 ? null : (i as Seat);
  }

  attach(i: Seat, conn: string, now: number): void {
    const p = this.players[i]!;
    if (this.phase === 'match' && p.conn === null) p.outMs += now - p.goneAt;
    p.conn = conn;
    p.away = false;
    // a reloaded page counts its inputs from zero again
    p.lastSeq = p.usedSeq = -1;
    p.queue = [];
    p.input = NEUTRAL;
  }

  disconnect(i: Seat, now: number): void {
    const p = this.players[i];
    if (!p) return;
    p.conn = null;
    p.goneAt = now;
    p.queue = [];
    p.rematch = false;
    if (this.phase === 'match') {
      p.drops += 1;
      this.held = true;
      this.resumeAt = null;
    }
  }

  /** How long this outage may last: ten seconds, less if the match's allowance is nearly spent, none after too many. */
  private allowance(p: Player): number {
    if (p.drops > MAX_PAUSES) return 0;
    return Math.max(0, Math.min(this.timing.graceMs, this.timing.budgetMs - p.outMs));
  }

  /** The player chose to go. A guest leaving before the start only frees the seat; otherwise the room ends. */
  leave(i: Seat): void {
    if (this.phase === 'lobby' && i === 1) this.players[1] = null;
    else this.closed = 'left';
  }

  get paused(): boolean {
    return this.phase === 'match' && this.players.some((p) => p!.conn === null);
  }

  input(i: Seat, msg: InputMsg): void {
    const p = this.players[i]!;
    if (msg.seq <= p.lastSeq) return;
    p.lastSeq = msg.seq;
    if (this.phase !== 'match' || this.held) return;
    p.queue.push(msg);
    // only drop an input when the next one holds the same way, so a press or a release is never lost
    while (p.queue.length > QUEUE_TARGET && p.queue[0]!.hold === p.queue[1]!.hold) p.queue.shift();
    if (p.queue.length > QUEUE_MAX) p.queue.shift();
  }

  rematch(i: Seat, now: number): void {
    if (this.phase !== 'over') return;
    this.players[i]!.rematch = true;
    if (this.players.every((p) => p?.rematch && p.conn)) this.start(now);
  }

  private start(now: number): void {
    this.phase = 'match';
    this.since = now;
    this.forfeit = false;
    this.held = false;
    this.resumeAt = null;
    this.roundRules = this.rules;
    this.state = createInitialState(this.seed(), this.rules);
    for (const p of this.players) {
      p!.outMs = 0;
      p!.drops = 0;
      p!.queue = [];
      p!.input = NEUTRAL;
      p!.rematch = false;
    }
  }

  private finish(now: number): void {
    this.phase = 'over';
    this.since = now;
  }

  /** Advance one tick. Returns the core events of that tick, or null if the game did not move. */
  tick(now: number): GameEvent[] | null {
    if (this.closed) return null;
    const [host, guest] = this.players;
    const expired = (p: Player | null, ms: number) => !!p && p.conn === null && now - p.goneAt >= ms;

    if (this.phase === 'lobby') {
      if (expired(guest, this.timing.graceMs)) this.players[1] = null;
      if (!host || expired(host, this.timing.lobbyGraceMs) || now - this.since >= this.timing.lobbyMaxMs) this.closed = 'expired';
      else if (host.conn && !host.away && this.players[1]?.conn && !this.players[1].away) this.start(now);
      return null;
    }

    if (this.phase === 'over') {
      const gone = this.players.map((p) => expired(p, this.timing.graceMs));
      // counted from the end of the match too, so a result (a forfeit above all) is not closed the moment it is made
      const left = gone.some(Boolean) && now - this.since >= this.timing.graceMs;
      if (gone[0] && gone[1]) this.closed = 'expired';
      else if (left) this.closed = 'left';
      else if (now - this.since >= this.timing.overMaxMs) this.closed = 'expired';
      return null;
    }

    // whoever's time runs out first forfeits, whether or not the other is connected just then
    const deadline = this.players.map((p) => (p!.conn === null ? p!.goneAt + this.allowance(p!) : Infinity));
    if (Math.min(deadline[0]!, deadline[1]!) <= now) {
      const winner = deadline[0]! <= deadline[1]! ? 1 : 0;
      this.state = { ...this.state!, phase: 'matchOver', matchWinner: winner };
      this.forfeit = true;
      this.held = false;
      this.finish(now);
      return [];
    }
    if (this.paused) return null;
    if (this.held) {
      this.resumeAt ??= now + this.timing.resumeMs;
      if (now < this.resumeAt) return null;
      this.held = false;
      this.resumeAt = null;
    }

    const inputs = this.players.map((p) => {
      const next = p!.queue.shift();
      if (next) {
        p!.usedSeq = next.seq;
        p!.input = sanitizeInput(next, this.rules);
      }
      return p!.input;
    });
    const r = step(this.state!, inputs, this.roundRules);
    if (r.events.some((e) => e.type === 'go')) this.setWindup();
    this.state = r.state;
    if (r.state.phase === 'matchOver') this.finish(now);
    return r.events;
  }

  private slow(p: Player | null): boolean {
    return !!p?.conn && median(p.rtts) > SLOW_MS;
  }

  info(now: number): RoomInfo {
    const [a, b] = this.players;
    const missing = this.players.filter((p) => p && p.conn === null) as Player[];
    const resuming = this.phase === 'match' && this.held && !this.paused;
    return {
      phase: this.paused ? 'paused' : resuming ? 'resuming' : this.phase,
      variant: this.variant,
      names: [a?.name ?? DEFAULT_NAMES[0], b?.name ?? DEFAULT_NAMES[1]],
      seated: [!!a, !!b],
      present: [!!a?.conn && !a.away, !!b?.conn && !b.away],
      pauseLeftMs: this.paused ? Math.max(0, Math.min(...missing.map((p) => p.goneAt + this.allowance(p) - now))) : 0,
      resumeLeftMs: resuming ? Math.max(0, (this.resumeAt ?? now + this.timing.resumeMs) - now) : 0,
      rematch: [!!a?.rematch, !!b?.rematch],
      forfeit: this.forfeit,
      slow: [this.slow(a), this.slow(b)],
    };
  }
}
