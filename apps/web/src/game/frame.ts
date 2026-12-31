import { eggY, grandmaAt, type GameState, type Rules } from '@gursha/core';
import { drawScene, viewOf } from '../art/port';
import type { Effects } from './fx';
import { blend } from './interp';
import { armExponent, layout } from './layout';

export const MAX_DPR = 2;

/** Draws one animation frame: interpolated state, effects, screen shake. `cssW`/`cssH` are the canvas's CSS size. */
export function drawFrame(
  c: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  dpr: number,
  prev: GameState,
  cur: GameState,
  alpha: number,
  fx: Effects,
  time: number,
  reducedMotion: boolean,
  rules: Rules,
): void {
  const L = layout(cssW, cssH);
  const k = armExponent(L.W);
  const d = Math.min(MAX_DPR, dpr);
  const q = reducedMotion ? 0 : fx.shake;
  const [a, b] = blend(prev, cur, alpha);
  c.setTransform(L.K * d, 0, 0, L.K * d, (Math.random() * 2 - 1) * q * d, (L.top * L.K + (Math.random() * 2 - 1) * q) * d);
  const theme = rules.burnTicks ? 'spicy' : rules.eggPeriodTicks ? 'holiday' : rules.watchPeriodTicks ? 'grandma' : 'classic';
  const playing = cur.phase === 'playing';
  const egg = playing && rules.eggPeriodTicks ? eggY(cur.phaseTick, rules) : null;
  const grandma = playing ? grandmaAt(cur.phaseTick, rules) : 'away';
  drawScene(c, [viewOf(a, 0, fx.bubble(0), k, rules), viewOf(b, 1, fx.bubble(1), k, rules)], { W: L.W, top: L.top, time, bits: fx.bits, stains: fx.stains, theme, egg, grandma });
}
