import { RULES, type PlayerInput } from '@gursha/core';
import { Latch } from './latch';

/** Either keyboard scheme steers the human: W/S/D or Up/Down/Left (Space and Right also hold, as in the prototype). */
export const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  hold: ['KeyD', 'ArrowLeft', 'Space', 'ArrowRight'],
} as const;
/** Every key the game uses (so the page can stop them scrolling). */
export const USED_KEYS: readonly string[] = [...KEYS.up, ...KEYS.down, ...KEYS.hold];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

interface Finger {
  fromY: number;
  baseY: number;
  y: number;
}

/** Slide distance to mouth-height ratio (the prototype's 1.3). */
export const SLIDE_GAIN = 1.3;

/**
 * All input of the one human, independent of the DOM so it can be tested. The whole screen is the
 * touch area: any finger holds, the oldest finger aims (hold and slide), lifting feeds. `sample()` is
 * called once per core tick.
 */
export class InputHub {
  private keys = new Set<string>();
  private fingers = new Map<number, Finger>();
  private latch = new Latch();

  private sync(): void {
    let keyHold = false;
    for (const k of KEYS.hold) if (this.keys.has(k)) keyHold = true;
    this.latch.set(keyHold || this.fingers.size > 0);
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

  /** `y` in logical units, `baseY` the human's current mouth height. */
  pointerDown(id: number, y: number, baseY: number): void {
    this.fingers.set(id, { fromY: y, baseY, y: baseY });
    this.sync();
  }

  pointerMove(id: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    f.y = clamp(f.baseY + (y - f.fromY) * SLIDE_GAIN, RULES.minY, RULES.maxY);
  }

  pointerUp(id: number): void {
    this.fingers.delete(id);
    this.sync();
  }

  get fingerCount(): number {
    return this.fingers.size;
  }

  /** Blur, hidden tab, pointercancel: let go of every key and finger. */
  releaseAll(): void {
    this.keys.clear();
    this.fingers.clear();
    this.latch.clear();
  }

  /** The human's input for the next tick. */
  sample(): PlayerInput {
    let target: number | null = null;
    for (const f of this.fingers.values()) {
      target = f.y; // the oldest finger aims
      break;
    }
    const up = KEYS.up.some((k) => this.keys.has(k)) ? 1 : 0;
    const down = KEYS.down.some((k) => this.keys.has(k)) ? 1 : 0;
    return { move: down - up, targetY: target, hold: this.latch.sample() };
  }
}
