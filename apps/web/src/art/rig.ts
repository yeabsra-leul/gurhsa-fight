import { clamp, deg, lerp, pt, smoothstep, type Pt } from './draw';

/** Floor is this far below the hip, in character space. */
export const FLOOR_Y = 100;

export interface RigDims {
  spine: number; // hip to the shoulder line
  neck: number;
  headR: number;
}

export interface Posture {
  th: number; // spine lean, radians from vertical towards the opponent
  S: number; // spine length after stretch/crouch
  /** Squash and stretch: a stretched torso gets slimmer, a folded one rounder. Multiply torso widths by this. */
  wScale: number;
  U: Pt; // unit "up the spine"
  F: Pt; // unit "forward of the spine"
  neckBase: Pt;
  headC: Pt;
  headAngle: number;
  /** Point in spine space: u along the spine from the hip, v across it (+ = front). */
  at(u: number, v: number): Pt;
}

/**
 * Moving up/down is not a sliding head: the whole spine pivots at the hip. crouch 0 = sitting up and
 * cartoon-stretched (long spine, long neck, mouth high); 1 = folded right over (short spine, head
 * down by the knees, mouth low). Squash and stretch keeps the volume believable.
 */
export function posture(crouch: number, d: RigDims): Posture {
  const t = clamp(crouch, 0, 1);
  const th = deg(lerp(-8, 80, t));
  const S = d.spine * lerp(1.34, 0.7, t);
  const U = pt(Math.sin(th), -Math.cos(th));
  const F = pt(Math.cos(th), Math.sin(th));
  const at = (u: number, v: number) => pt(U.x * u + F.x * v, U.y * u + F.y * v);
  const neckBase = at(S, 0);
  const headAngle = deg(lerp(-4, 58, t));
  const nd = th * 0.45 + headAngle * 0.55;
  const reach = d.neck * lerp(1.5, 0.8, t) + d.headR * 0.8;
  const headC = pt(neckBase.x + Math.sin(nd) * reach, neckBase.y - Math.cos(nd) * reach);
  const wScale = clamp(Math.sqrt(d.spine / S), 0.86, 1.2);
  return { th, S, wScale, U, F, neckBase, headC, headAngle, at };
}

/** Belly grows in visible stages (0, 20, 45, 70, 92). Returns forward bulge in units. */
export function bellyBulge(belly: number): number {
  const steps = [0, 9, 21, 36, 52];
  const th = [0, 20, 45, 70, 92];
  let v = 0;
  for (let i = 1; i < steps.length; i++) v += (steps[i] - steps[i - 1]) * smoothstep(th[i] - 2, th[i] + 8, belly);
  return v;
}

/** Stool the character sits on. Drawn first. */
export function stoolPath(): { seat: Pt[]; legs: [Pt, Pt][] } {
  return {
    seat: [pt(-42, 24), pt(34, 24), pt(40, 36), pt(-48, 36)],
    legs: [
      [pt(-34, 36), pt(-42, FLOOR_Y)],
      [pt(24, 36), pt(34, FLOOR_Y)],
    ],
  };
}
