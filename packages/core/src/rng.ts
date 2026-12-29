/** mulberry32. The whole RNG state is one uint32, so it lives in the JSON game state. */
export function nextRandom(rng: number): [value: number, rng: number] {
  const a = (rng + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}
