import { RULES } from '@gursha/core';
import { pt, type Ctx } from './draw';
import { MOUTH_HALF } from './face';
import { gurshaDims } from './metrics';
import type { FaceName, GurshaProps } from './parts';
import { PARTS, drawPlayer } from './registry';

/**
 * Maps the core's mouth height (minY..maxY) to what is drawn, so that what you SEE matches the rules:
 * the visible mouths move linearly with core y (same factor K for both players), so "the food overlaps
 * the mouth" on screen exactly when |dy| is inside the hit tolerance. Nothing here feeds back into core.
 */
export type Id = 'selam' | 'dawit';
export const IDS: Id[] = ['selam', 'dawit'];

const mouthRel = (id: Id, crouch: number) => PARTS.characters[id].anchors({ crouch, belly: 0, face: 'idle', time: 0 }).mouth;

/** Mouth height (relative to the hip) both characters can reach: the visible travel for minY..maxY. */
export const MOUTH_RANGE = (() => {
  const top = Math.max(...IDS.map((id) => mouthRel(id, 0).y));
  const bottom = Math.min(...IDS.map((id) => mouthRel(id, 1).y));
  return { top, bottom, travel: bottom - top };
})();

/** Logical px of mouth travel per core y unit. */
export const K = MOUTH_RANGE.travel / (RULES.maxY - RULES.minY);

/** Mouth height relative to the hip for a core y. */
export const mouthRelY = (y: number) => MOUTH_RANGE.top + (Math.min(RULES.maxY, Math.max(RULES.minY, y)) - RULES.minY) * K;

/** Crouch (0..1) that puts this character's mouth at core height y. Monotonic, solved by bisection. */
export function crouchForY(id: Id, y: number): number {
  const target = mouthRelY(y);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (mouthRel(id, mid).y < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Hit tolerance in core units and in drawn px. */
export const toleranceCore = (size: number) => RULES.hitBaseTolerance + RULES.hitSizeTolerance * size;
export const tolerancePx = (size: number) => K * toleranceCore(size);

/**
 * How far the gursha's body overlaps the open mouth vertically for a given core height difference.
 * Positive = touching, negative = clear gap.
 */
export function visualOverlap(size: number, dyCore: number): number {
  return gurshaDims(size).H / 2 + MOUTH_HALF - Math.abs(dyCore) * K;
}

export const SCENE = { w: 520, h: 345, hipY: 238, hipX: [80, 440] as [number, number] };

export interface DuelOpts {
  /** Core mouth heights of both players. */
  y: [number, number];
  /** Who feeds (0 = Selam on the left, 1 = Dawit on the right). The other one receives. */
  thrower: 0 | 1;
  size: number;
  faces: [FaceName, FaceName];
  time: number;
  belly?: [number, number];
}

/** Both players, the thrower's arm fully extended so the food reaches the receiver's mouth column. */
export function drawDuel(c: Ctx, o: DuelOpts): void {
  const ids: [Id, Id] = ['selam', 'dawit'];
  const t = o.thrower;
  const r = (1 - t) as 0 | 1;
  const crouch = [crouchForY(ids[0], o.y[0]), crouchForY(ids[1], o.y[1])];
  const props = (k: 0 | 1) => ({ crouch: crouch[k], belly: o.belly?.[k] ?? 0, face: o.faces[k], time: o.time });
  const fac = [PARTS.characters.selam.facing, PARTS.characters.dawit.facing];
  const hx = SCENE.hipX;
  const food: GurshaProps = { size: o.size, time: o.time, wobble: 0, tear: 0, collapse: 0 };
  const ga = PARTS.gursha.anchors(food);

  // receiver's mouth on screen
  const rm = PARTS.characters[ids[r]].anchors(props(r)).mouth;
  const mouthX = hx[r] + fac[r] * rm.x;
  // the food comes in at the thrower's own height and stops against the lips
  const frontX = mouthX - fac[t] * 8;
  const centreX = frontX - fac[t] * ga.front.x;
  const centreY = SCENE.hipY + mouthRelY(o.y[t]);
  const foodCenter = pt((centreX - hx[t]) * fac[t], centreY - SCENE.hipY);

  for (const k of [0, 1] as const) {
    c.save();
    c.translate(hx[k], SCENE.hipY);
    const id = ids[k];
    const rest = PARTS.characters[id].anchors(props(k)).restWrist;
    if (k === t) drawPlayer(c, id, props(k), { wrist: rest, foodCenter, pose: { reach: 1 }, food, time: o.time });
    else drawPlayer(c, id, props(k), { wrist: rest, pose: { rest: 1 }, food: null, time: o.time });
    c.restore();
  }
}
