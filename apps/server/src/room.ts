// One room: two seats and at most one match. No sockets in here, only who is connected and what they sent.
import { createInitialState, sanitizeInput, step, type GameEvent, type GameState, type PlayerInput, type Rules, type VariantId } from '@gursha/core';
import type { CloseReason, InputMsg, RoomInfo, Seat } from '@gursha/protocol';

export interface Timing {
  /** To come back to a match. */
  graceMs: number;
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

export interface Player {
  token: string;
  /** null while disconnected. */
  conn: string | null;
  goneAt: number;
  away: boolean;
  queue: InputMsg[];
  input: PlayerInput;
  lastSeq: number;
  usedSeq: number;
  rematch: boolean;
}

export class Room {
  players: [Player | null, Player | null] = [null, null];
  phase: 'lobby' | 'match' | 'over' = 'lobby';
  state: GameState | null = null;
  forfeit = false;
  /** Set when the room should be deleted. */
  closed: CloseReason | null = null;
  private since: number;

  constructor(
    readonly code: string,
    readonly variant: VariantId,
    readonly rules: Rules,
    private readonly timing: Timing,
    private readonly seed: () => number,
    now: number,
  ) {
    this.since = now;
  }

  seat(i: Seat, token: string, conn: string, now: number): Player {
    const p: Player = { token, conn, goneAt: now, away: false, queue: [], input: NEUTRAL, lastSeq: -1, usedSeq: -1, rematch: false };
    this.players[i] = p;
    return p;
  }

  seatOf(token: string): Seat | null {
    const i = this.players.findIndex((p) => p?.token === token);
    return i < 0 ? null : (i as Seat);
  }

  attach(i: Seat, conn: string): void {
    const p = this.players[i]!;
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
    if (this.phase !== 'match' || this.paused) return;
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
    this.state = createInitialState(this.seed(), this.rules);
    for (const p of this.players) {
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

    const gone = this.players.map((p) => expired(p, this.timing.graceMs));
    if (gone[0] && gone[1]) {
      this.closed = 'expired';
      return null;
    }

    if (this.phase === 'over') {
      // counted from the end of the match too, so a result (a forfeit above all) is not closed the moment it is made
      const left = this.players.some((p) => expired(p, this.timing.graceMs) && now - this.since >= this.timing.graceMs);
      if (left) this.closed = 'left';
      else if (now - this.since >= this.timing.overMaxMs) this.closed = 'expired';
      return null;
    }

    if (this.paused) {
      // the one who stayed wins; if neither is here, wait for one of them to come back or both to time out
      const winner = gone[0] && guest!.conn ? 1 : gone[1] && host!.conn ? 0 : null;
      if (winner === null) return null;
      this.state = { ...this.state!, phase: 'matchOver', matchWinner: winner };
      this.forfeit = true;
      this.finish(now);
      return [];
    }

    const inputs = this.players.map((p) => {
      const next = p!.queue.shift();
      if (next) {
        p!.usedSeq = next.seq;
        p!.input = sanitizeInput(next, this.rules);
      }
      return p!.input;
    });
    const r = step(this.state!, inputs, this.rules);
    this.state = r.state;
    if (r.state.phase === 'matchOver') this.finish(now);
    return r.events;
  }

  info(now: number): RoomInfo {
    const [a, b] = this.players;
    const missing = this.players.filter((p) => p && p.conn === null) as Player[];
    return {
      phase: this.paused ? 'paused' : this.phase,
      variant: this.variant,
      seated: [!!a, !!b],
      present: [!!a?.conn && !a.away, !!b?.conn && !b.away],
      pauseLeftMs: this.paused ? Math.max(0, this.timing.graceMs - (now - Math.min(...missing.map((p) => p.goneAt)))) : 0,
      rematch: [!!a?.rematch, !!b?.rematch],
      forfeit: this.forfeit,
    };
  }
}
