import { clamp, lerp } from './draw';

/** Body length / height in logical units for a gursha of size 0..1. Small = neat bite, large = absurdly overstuffed. */
export function gurshaDims(size: number) {
  const e = Math.pow(clamp(size, 0, 1), 0.85);
  return { L: lerp(32, 90, e), H: lerp(24, 68, e), e };
}
