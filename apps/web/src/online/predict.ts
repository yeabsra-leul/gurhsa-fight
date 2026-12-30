// Your own movement and charge, ahead of the server. Never belly, hits or wins.
import { predictPlayer, type PlayerInput, type PlayerState, type Rules } from '@gursha/core';

/** A correction fades with this time constant, ms. */
const SMOOTH_MS = 80;
/** A bigger one than this (mouth-height units) is not smoothed: something real happened. */
const SNAP = 60;
const MAX_PENDING = 120;

export class Predictor {
  private pending: { seq: number; input: PlayerInput }[] = [];
  private prev: PlayerState | null = null;
  private cur: PlayerState | null = null;
  /** What is left of the last correction: drawn height minus predicted height. */
  offset = 0;

  /** `rules` changes between rounds: the wind-up does. */
  constructor(public rules: Rules) {}

  /** One input was sent: apply it at once. */
  input(seq: number, input: PlayerInput): void {
    if (!this.cur) return;
    this.pending.push({ seq, input });
    this.prev = this.cur;
    this.cur = predictPlayer(this.cur, input, this.rules);
  }

  /**
   * The server says where we were after input `ack`. Start from there and apply again everything it has not
   * used yet. When nothing is being played, just take the server's word.
   */
  server(self: PlayerState, ack: number, playing: boolean): void {
    this.pending = playing ? this.pending.filter((p) => p.seq > ack).slice(-MAX_PENDING) : [];
    let prev = self;
    let cur = self;
    for (const p of this.pending) {
      prev = cur;
      cur = predictPlayer(cur, p.input, this.rules);
    }
    const offset = playing && this.cur ? this.cur.y + this.offset - cur.y : 0;
    this.offset = Math.abs(offset) > SNAP ? 0 : offset;
    this.prev = prev;
    this.cur = cur;
  }

  update(dtMs: number): void {
    this.offset *= Math.exp(-dtMs / SMOOTH_MS);
  }

  /** The predicted player, `alpha` (0..1) of the way through the current tick. */
  view(alpha: number): PlayerState | null {
    if (!this.cur || !this.prev) return null;
    return { ...this.cur, y: this.prev.y + (this.cur.y - this.prev.y) * alpha + this.offset };
  }
}
