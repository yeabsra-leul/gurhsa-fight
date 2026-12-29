import { clamp, lerp } from './draw';

/**
 * Body length / height in logical units for a gursha of size 0..1. About 1.5 : 1, longer than tall.
 * These numbers are chosen so the food's vertical reach plus the mouth's lines up with the hit rule
 * (28 + 20 * size core units, scaled by the visual mapping): see scene.ts and art.test.ts.
 */
export function gurshaDims(size: number) {
  const e = Math.pow(clamp(size, 0, 1), 0.85);
  const L = lerp(31.5, 78, e);
  return { L, H: L / 1.5, e };
}
