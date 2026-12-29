import type { Rules } from './config';
import type { PlayerInput } from './types';

export const NEUTRAL_INPUT: PlayerInput = Object.freeze({ move: 0, targetY: null, hold: false });

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Inputs come from strangers in Phase 2: never trust shape or range. */
export function sanitizeInput(raw: unknown, rules: Rules): PlayerInput {
  if (raw === null || typeof raw !== 'object') return { ...NEUTRAL_INPUT };
  const r = raw as Record<string, unknown>;
  return {
    move: finite(r.move) ? clamp(r.move, -1, 1) : 0,
    targetY: finite(r.targetY) ? clamp(r.targetY, rules.minY, rules.maxY) : null,
    hold: r.hold === true,
  };
}

export function sanitizeInputs(raw: unknown, rules: Rules): [PlayerInput, PlayerInput] {
  const a = Array.isArray(raw) ? raw : [];
  return [sanitizeInput(a[0], rules), sanitizeInput(a[1], rules)];
}
