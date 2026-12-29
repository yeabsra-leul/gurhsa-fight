import { RULES } from '@gursha/core';
import { foodRadius, handXAt, playerX } from '../art/port';

/** The scene is 600 logical units tall and at least 560 wide (so nobody is cut off on a 360 px phone). */
export const MIN_W = 560;
export const SCENE_H = 600;

export interface Layout {
  /** Screen pixels per logical unit. */
  K: number;
  /** Logical width (>= MIN_W) and extra logical height above the 600-high scene. */
  W: number;
  top: number;
}

export function layout(cssW: number, cssH: number): Layout {
  const K = Math.min(cssW / MIN_W, cssH / SCENE_H);
  return { K, W: cssW / K, top: cssH / K - SCENE_H };
}

/** Gursha size the arm exponent is tuned for (mid-size: the clash can happen at any size). */
export const CLASH_REF_SIZE = 0.5;
export const K_MIN = 1;
export const K_MAX = 2.2;

/** Distance from the hand to the front tip of the wot: hand-to-food offset + radius + wot lumps (art/port.ts). */
export const foodFront = (size: number) => {
  const r = foodRadius(size);
  return r + 17 + 1.32 * r + 3;
};

/** Arm extension (0..1) at which two equal gurshas of this size touch front to front. */
export function meetingExtension(W: number, size = CLASH_REF_SIZE): number {
  const D = playerX(W, 1) - playerX(W, 0);
  const near = 84;
  const far = 42 + 24 + 17 * size;
  return (D - 2 * near - 2 * foodFront(size)) / (2 * (D - near - far));
}

/**
 * Exponent k for drawing the arm at travel^k. The core clashes when two arms' travels add up to
 * clashCombinedTravel (equal arms: half each). This picks k so that, at that moment, the two gurshas
 * visibly meet on screen in this layout. Clamped to 1..2.2. Drawing only: the rules never see it.
 */
export function armExponent(W: number, size = CLASH_REF_SIZE): number {
  const half = RULES.clashCombinedTravel / 2;
  const e = meetingExtension(W, size);
  if (!(e > 0)) return K_MAX;
  const k = Math.log(e) / Math.log(half);
  return Math.min(K_MAX, Math.max(K_MIN, k));
}

/** Gap (px, negative = overlap) between the two gurshas' front tips when equal arms reach the clash distance. */
export function clashGap(W: number, k: number, size = CLASH_REF_SIZE): number {
  const e = Math.pow(RULES.clashCombinedTravel / 2, k);
  const h0 = handXAt(W, 0, e, size);
  const h1 = handXAt(W, 1, e, size);
  return h1 - foodFront(size) - (h0 + foodFront(size));
}
