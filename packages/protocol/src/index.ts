// The messages between apps/web and apps/server. Types and constants only: the server validates everything.
import type { GameEvent, GameState, PlayerInput, VariantId } from '@gursha/core';

/** No 0/O, 1/I/L, 2/Z, 5/S, 8/B or U/V: nothing that is easy to confuse when read out or retyped. */
export const CODE_ALPHABET = 'ACDEFGHJKMNPQRTWXY34679';
export const CODE_LENGTH = 6;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
export const isCode = (v: unknown): v is string => typeof v === 'string' && CODE_RE.test(v);

/** The longest one disconnection may last in a match. */
export const GRACE_MS = 10_000;
/** All the time one player may spend disconnected in one match. */
export const BUDGET_MS = 20_000;
/** Countdown before play goes on after a disconnection. */
export const RESUME_MS = 3_000;
/** Disconnections a player may have in one match. The next one is a forfeit. */
export const MAX_PAUSES = 3;
/** Ping above this is shown as a slow connection. */
export const SLOW_MS = 250;

/**
 * Lag fairness: a slower connection sees a throw later, so the wind-up gets longer by the slower player's
 * round trip beyond 100 ms, up to 200 ms more. The same for both players, fixed for a round.
 */
export const extraWindupMs = (rttMs: number): number => Math.min(200, Math.max(0, rttMs - 100));

/** A snapshot every 2 ticks: 30 a second. */
export const SNAPSHOT_EVERY = 2;

/** 0 is the host (on the left), 1 is the guest (on the right). */
export type Seat = 0 | 1;

/** For a player who sent no name. */
export const DEFAULT_NAMES = ['Selam', 'Dawit'] as const;

export interface InputMsg extends PlayerInput {
  /** Counts up by one per input. The server ignores anything that does not go up. */
  seq: number;
}

export interface RoomInfo {
  /** lobby: waiting to start. paused: someone is disconnected mid-match. resuming: all back, counting down. */
  phase: 'lobby' | 'match' | 'paused' | 'resuming' | 'over';
  variant: VariantId;
  /** By seat; an empty seat has the default. */
  names: [string, string];
  /** Someone holds this seat. */
  seated: [boolean, boolean];
  /** They are connected and looking. */
  present: [boolean, boolean];
  /** While paused: how long the missing player has left. */
  pauseLeftMs: number;
  /** While resuming: until play goes on. */
  resumeLeftMs: number;
  rematch: [boolean, boolean];
  /** The match was decided because a player did not come back. */
  forfeit: boolean;
  /** Their ping is above SLOW_MS. */
  slow: [boolean, boolean];
}

export interface Snapshot {
  s: GameState;
  /** Core events since the previous snapshot. */
  events: GameEvent[];
  /** The last input of yours that the server has used. */
  ack: number;
  /** This round's wind-up in ticks. */
  windup: number;
}

export type Fail = 'notFound' | 'full' | 'badRequest' | 'busy';
export type Reply<T = object> = ({ ok: true } & T) | { ok: false; error: Fail };

export interface Joined {
  code: string;
  seat: Seat;
  /** Secret: what lets this player, and only this player, back into the seat. */
  token: string;
  room: RoomInfo;
}

export interface Peek {
  variant: VariantId;
  /** The name of who invited you. */
  host: string;
}

/** left: the other player left or did not come back. expired: the room is gone. */
export type CloseReason = 'left' | 'expired';

export interface ClientToServer {
  create(msg: { variant: VariantId; name?: string }, ack: (r: Reply<Joined>) => void): void;
  peek(msg: { code: string }, ack: (r: Reply<Peek>) => void): void;
  join(msg: { code: string; name?: string }, ack: (r: Reply<Joined>) => void): void;
  rejoin(msg: { code: string; token: string }, ack: (r: Reply<Joined>) => void): void;
  input(msg: InputMsg): void;
  /** Before the match only: the page is hidden, so do not start yet. */
  away(msg: { away: boolean }): void;
  rematch(): void;
  leave(): void;
  /** Answered at once: how the client measures its delay. */
  ping(ack: () => void): void;
}

export interface ServerToClient {
  room(info: RoomInfo): void;
  snap(snap: Snapshot): void;
  closed(msg: { reason: CloseReason }): void;
  /** Answer at once: how the server measures each player's ping. */
  probe(ack: () => void): void;
}

export { DelayLine } from './delay';
export { NAME_MAX, cleanName, randomName } from './names';
