import type { GameState, Rules } from '@gursha/core';
import { DEFAULT_NAMES } from '@gursha/protocol';

export type Screen = 'play' | 'paused' | 'over' | 'debug';

/** What the React HUD shows. Only changes a few times a round, so React re-renders rarely. */
export interface Hud {
  screen: Screen;
  round: number;
  wins: [number, number];
  /** '3' '2' '1' 'GO!' or ''. */
  big: string;
  /** Text for the banner between rounds, or ''. */
  banner: string;
  matchWinner: 0 | 1 | null;
}

export type Names = readonly [string, string];
export const INITIAL_HUD: Hud = { screen: 'play', round: 1, wins: [0, 0], big: '', banner: '', matchWinner: null };

export function deriveHud(s: GameState, screen: Screen, rules: Rules, names: Names = DEFAULT_NAMES): Hud {
  let big = '';
  if (s.phase === 'countdown') big = String(Math.ceil((rules.countdownTicks - s.phaseTick) / rules.tickRate));
  else if (s.phase === 'playing' && s.phaseTick < 40) big = 'GO!';
  let banner = '';
  if (s.phase === 'roundOver') banner = s.roundWinner === null ? 'Both full! Replay the round' : `${names[s.roundWinner]} wins the round`;
  return { screen, round: s.round, wins: [s.wins[0], s.wins[1]], big, banner, matchWinner: s.matchWinner };
}
