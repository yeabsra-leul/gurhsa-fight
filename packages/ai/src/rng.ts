/** The computer's own seeded generator (mulberry32). Never shares state with the game's RNG. */
export class Rng {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0;
  }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.a ^ (this.a >>> 15), this.a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  /** Roughly normal (sum of three uniforms), mean 0, standard deviation 1. */
  gauss(): number {
    return ((this.next() + this.next() + this.next()) / 3 - 0.5) * 6;
  }
}
