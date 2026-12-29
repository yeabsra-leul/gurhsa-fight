/**
 * Holds a button's state for the fixed-rate simulation without losing quick presses.
 * Works both ways: a press and release between two ticks still counts as a one-tick hold, and a
 * release and press between two ticks still counts as a one-tick release (so a player who was just
 * hit and tapped again cannot stay locked out).
 */
export class Latch {
  private live = false;
  private out = false;
  private pressed = false;
  private released = false;

  set(down: boolean): void {
    if (down === this.live) return;
    this.live = down;
    if (down) this.pressed = true;
    else this.released = true;
  }

  /** The value for the next tick. */
  sample(): boolean {
    let v = this.live;
    if (!this.out && this.pressed) v = true;
    else if (this.out && this.released) v = false;
    this.pressed = this.released = false;
    this.out = v;
    return v;
  }

  /** Let go of everything, without leaving a pending edge. */
  clear(): void {
    this.live = this.out = this.pressed = this.released = false;
  }
}
