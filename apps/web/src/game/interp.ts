import type { GameState, PlayerState } from '@gursha/core';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A new round (or a new match) swaps the players for fresh ones: nothing may glide from the old state. */
export function isReset(prev: GameState, cur: GameState): boolean {
  return cur.tick < prev.tick || cur.round !== prev.round || (prev.phase !== 'countdown' && cur.phase === 'countdown');
}

/**
 * The players as they should be drawn `a` (0..1) of the way from the previous core state to the current one.
 * Numbers glide; anything discrete (arm phase, size, timers) is the current state's. Never across a reset.
 */
export function blend(prev: GameState, cur: GameState, a: number): [PlayerState, PlayerState] {
  if (a >= 1 || isReset(prev, cur)) return cur.players;
  const mix = (i: 0 | 1): PlayerState => {
    const p = prev.players[i];
    const c = cur.players[i];
    return {
      ...c,
      y: lerp(p.y, c.y, a),
      travel: lerp(p.travel, c.travel, a),
      belly: lerp(p.belly, c.belly, a),
      // a charge that was just thrown, spilled or wiped must not glide down through the hold pose
      charge: p.charge > 0 && c.charge > 0 ? lerp(p.charge, c.charge, a) : c.charge,
    };
  };
  return [mix(0), mix(1)];
}
