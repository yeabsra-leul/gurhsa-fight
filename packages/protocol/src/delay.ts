/**
 * Fake network delay for testing: runs things later, never out of order (a WebSocket does not reorder).
 * Used by the web client's dev controls and by the dodge-time script.
 */
export class DelayLine {
  private due = 0;

  constructor(
    /** One way, milliseconds. */
    public ms = 0,
    /** Up to this much more, at random, per message. */
    public jitterMs = 0,
  ) {}

  run(f: () => void): void {
    const now = performance.now();
    if (this.ms === 0 && this.jitterMs === 0 && this.due <= now) return f();
    this.due = Math.max(this.due, now + this.ms + Math.random() * this.jitterMs);
    setTimeout(f, this.due - now);
  }
}
