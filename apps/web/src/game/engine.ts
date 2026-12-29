import { RULES, createInitialState, step, type GameEvent, type GameState, type PlayerInput, type Rules } from '@gursha/core';

export const MAX_CATCH_UP_TICKS = 5;

/**
 * Fixed 60 tick/s simulation driven by an accumulator. The renderer draws every animation frame and
 * interpolates between `prev` and `state` by `alpha`. After a stall at most 5 ticks are run; the rest of
 * the lost time is dropped (the game slows down for a moment instead of spiralling).
 */
export class Engine {
  state: GameState;
  prev: GameState;
  private acc = 0;
  get tickMs(): number {
    return 1000 / this.rules.tickRate;
  }

  constructor(
    seed: number,
    readonly rules: Rules = RULES,
  ) {
    this.state = this.prev = createInitialState(seed, rules);
  }

  reset(seed: number): void {
    this.state = this.prev = createInitialState(seed, this.rules);
    this.acc = 0;
  }

  /** 0..1: how far we are between `prev` and `state`. */
  get alpha(): number {
    return this.acc / this.tickMs;
  }

  /** Forget accumulated time (after a pause). */
  resync(): void {
    this.acc = 0;
  }

  tick(inputs: [PlayerInput, PlayerInput]): GameEvent[] {
    const r = step(this.state, inputs, this.rules);
    this.prev = this.state;
    this.state = r.state;
    return r.events;
  }

  /** Runs the ticks that are due. `sample` is called once per tick that actually runs. */
  advance(dtMs: number, sample: () => [PlayerInput, PlayerInput]): GameEvent[] {
    this.acc += Math.max(0, dtMs);
    let due = Math.floor(this.acc / this.tickMs);
    this.acc -= due * this.tickMs;
    if (due > MAX_CATCH_UP_TICKS) {
      due = MAX_CATCH_UP_TICKS;
      this.acc = 0; // drop the rest of the stall
    }
    const events: GameEvent[] = [];
    for (let n = 0; n < due; n++) events.push(...this.tick(sample()));
    return events;
  }
}
