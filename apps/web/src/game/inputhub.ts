import { RULES, type PlayerInput } from '@gursha/core';
import { Latch } from './latch';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  hold: ['KeyD', 'ArrowLeft'],
} as const;
/** Every key the game uses (so the page can stop them scrolling). */
export const USED_KEYS: readonly string[] = [...KEYS.up, ...KEYS.down, ...KEYS.hold];

interface Finger {
  /** The player this finger belongs to: decided where it first touched, never changed. */
  player: 0 | 1;
  fromY: number;
  baseY: number;
  y: number;
}

/** Slide distance to mouth-height ratio (the prototype's 1.3). */
export const SLIDE_GAIN = 1.3;

/**
 * All player input in one place, independent of the DOM so it can be tested.
 * W/S/D steers player 0 (Selam), Up/Down/Left steers player 1 (Dawit); each touch belongs to the side
 * of the screen it first landed on. `sample()` is called once per core tick.
 */
export class InputHub {
  private keys = new Set<string>();
  private fingers = new Map<number, Finger>();
  private latches: [Latch, Latch] = [new Latch(), new Latch()];

  private sync(): void {
    for (const i of [0, 1] as const) {
      const keyHold = KEYS.hold[i] !== undefined && this.keys.has(KEYS.hold[i]);
      let touch = false;
      for (const f of this.fingers.values()) if (f.player === i) touch = true;
      this.latches[i].set(keyHold || touch);
    }
  }

  keyDown(code: string): void {
    if (!USED_KEYS.includes(code)) return;
    this.keys.add(code);
    this.sync();
  }

  keyUp(code: string): void {
    this.keys.delete(code);
    this.sync();
  }

  /** `xFrac` 0..1 across the stage, `y` in logical units, `baseY` the mouth height of the player on that side. */
  pointerDown(id: number, xFrac: number, y: number, baseY: [number, number]): 0 | 1 {
    const player: 0 | 1 = xFrac > 0.5 ? 1 : 0;
    this.fingers.set(id, { player, fromY: y, baseY: baseY[player], y: baseY[player] });
    this.sync();
    return player;
  }

  /** Moves a finger. It keeps its original player however far it slides. */
  pointerMove(id: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    f.y = clamp(f.baseY + (y - f.fromY) * SLIDE_GAIN, RULES.minY, RULES.maxY);
  }

  pointerUp(id: number): void {
    this.fingers.delete(id);
    this.sync();
  }

  playerOf(id: number): 0 | 1 | undefined {
    return this.fingers.get(id)?.player;
  }

  /** Blur, hidden tab, pointercancel of everything: let go of every key and finger. */
  releaseAll(): void {
    this.keys.clear();
    this.fingers.clear();
    this.latches[0].clear();
    this.latches[1].clear();
  }

  /** The two players' inputs for the next tick. */
  sample(): [PlayerInput, PlayerInput] {
    const one = (i: 0 | 1): PlayerInput => {
      let target: number | null = null;
      for (const f of this.fingers.values()) {
        if (f.player === i) {
          target = f.y;
          break;
        }
      }
      const up = this.keys.has(KEYS.up[i]) ? 1 : 0;
      const down = this.keys.has(KEYS.down[i]) ? 1 : 0;
      return { move: down - up, targetY: target, hold: this.latches[i].sample() };
    };
    return [one(0), one(1)];
  }
}
