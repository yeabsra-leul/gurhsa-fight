export type PlayerIndex = 0 | 1;

/** What a client (human, computer or network peer) may send each tick. */
export interface PlayerInput {
  /** -1 (up) .. 1 (down). */
  move: number;
  /** Absolute mouth height to steer toward. Wins over `move` when present. */
  targetY: number | null;
  hold: boolean;
}

export type ArmPhase = 'idle' | 'windup' | 'out' | 'back';
export type ThrowOutcome = 'hit' | 'messy' | 'miss' | 'clash';

export interface PlayerState {
  /** Mouth height. */
  y: number;
  /** Ticks held while charging. */
  charge: number;
  /** After overcharge or being hit, hold must be released before charging again. */
  needRelease: boolean;
  arm: ArmPhase;
  /** Ticks spent in the current arm phase. */
  armT: number;
  /** Length of the current arm phase in ticks. */
  armDur: number;
  /** Arm extension 0..1 (derived from the fields above, stored for renderers). */
  travel: number;
  /** Travel at the moment a retract started (1 normally, less after a clash). */
  retractFrom: number;
  /** Size of the gursha being thrown, 0 when none. */
  size: number;
  /** How the last throw ended; null while it is still flying. */
  outcome: ThrowOutcome | null;
  belly: number;
  /** Ticks of chewing left (immune, cannot charge). */
  chew: number;
  /** Visual only: ticks of messy face left. */
  mess: number;
  /** Visual only: ticks of "food falling apart" left after an overcharge. */
  spill: number;
  /** Ticks left of a burning mouth. */
  burn: number;
  /** The gursha in the air went through the egg. */
  golden: boolean;
}

export type Phase = 'countdown' | 'playing' | 'roundOver' | 'matchOver';

export interface GameState {
  tick: number;
  phase: Phase;
  /** Ticks elapsed in the current phase. */
  phaseTick: number;
  /** 1-based round number. A replayed round keeps its number. */
  round: number;
  wins: [number, number];
  /** Result of the round that just ended; null for a double-full replay. */
  roundWinner: PlayerIndex | null;
  matchWinner: PlayerIndex | null;
  /** Seeded RNG state (uint32). Only used for cosmetic effect seeds in events. */
  rng: number;
  players: [PlayerState, PlayerState];
}

/** Events are returned next to the state, never stored in it. `fx` is a cosmetic seed 0..1. */
export type GameEventBody =
  | { type: 'countdown'; n: number }
  | { type: 'go' }
  | { type: 'golden'; player: PlayerIndex }
  | { type: 'scold'; player: PlayerIndex; belly: number }
  | { type: 'throw'; player: PlayerIndex; size: number }
  | { type: 'overcharge'; player: PlayerIndex }
  | { type: 'hit'; from: PlayerIndex; to: PlayerIndex; size: number; belly: number; fx: number }
  | { type: 'messy'; from: PlayerIndex; to: PlayerIndex; size: number; fx: number }
  | { type: 'miss'; from: PlayerIndex; to: PlayerIndex; size: number; fx: number }
  | { type: 'clash'; y: number; fx: number }
  | { type: 'roundWon'; winner: PlayerIndex; wins: [number, number]; matchWon: boolean }
  | { type: 'roundReplay' }
  | { type: 'matchOver'; winner: PlayerIndex };

export type GameEvent = GameEventBody & { tick: number };

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}
