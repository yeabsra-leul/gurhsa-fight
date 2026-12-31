// The part of a running game that solo and online share: drawing to the canvas, the belly bars and HUD,
// and the input listeners.
import type { GameEvent, GameState, Rules } from '@gursha/core';
import { drawFrame } from './frame';
import type { Effects } from './fx';
import { deriveHud, type Hud, type Names, type Screen } from './hud';
import { InputHub, USED_KEYS } from './inputhub';
import { armExponent, layout } from './layout';

export interface StageElements {
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
  bars: [HTMLElement, HTMLElement];
}

export class StageView {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private lastKey = '';
  private barW: [number, number] = [-1, -1];

  constructor(
    private readonly el: StageElements,
    private readonly rules: Rules,
    private readonly onHud: (h: Hud) => void,
    private readonly names?: Names,
  ) {
    this.ctx = el.canvas.getContext('2d')!;
  }

  /** Crumbs, shake and bubbles for the events of one or more ticks. */
  effects(fx: Effects, events: readonly GameEvent[], state: GameState): void {
    const L = layout(this.el.canvas.clientWidth || 1, this.el.canvas.clientHeight || 1);
    fx.handle(events, state, L.W, armExponent(L.W));
  }

  paint(prev: GameState, s: GameState, alpha: number, screen: Screen, fx: Effects, time: number): void {
    const { canvas, bars } = this.el;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    drawFrame(this.ctx, w, h, dpr, prev, s, alpha, fx, time, this.reduced, this.rules);
    // belly bars: straight to the DOM, as a share of this variant's bellyMax, only when the number changes
    for (const i of [0, 1] as const) {
      const v = Math.round(((s.players[i].belly * 100) / this.rules.bellyMax) * 10) / 10;
      if (v !== this.barW[i]) {
        this.barW[i] = v;
        bars[i].style.width = v + '%';
      }
    }
    const hud = deriveHud(s, screen, this.rules, this.names);
    const key = JSON.stringify(hud);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.onHud(hud);
    }
  }
}

export interface ControlHooks {
  /** Is the game taking input right now? */
  live(): boolean;
  /** Blur, hidden tab, pointercancel, Esc: the player has to let go of everything. */
  interrupt(): void;
  /** The player's own mouth height, where a slide starts from. */
  ownY(): number;
}

/** Keyboard and whole-screen touch for the one human. Returns the function that removes the listeners. */
export function bindControls(stage: HTMLElement, hub: InputHub, hooks: ControlHooks): () => void {
  const cleanup: (() => void)[] = [];
  const on = <T extends EventTarget>(t: T, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn, opts);
    cleanup.push(() => t.removeEventListener(type, fn, opts));
  };
  on(window, 'keydown', (e: KeyboardEvent) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (hooks.live()) hooks.interrupt();
      return;
    }
    if (!USED_KEYS.includes(e.code)) return;
    if (!hooks.live()) return; // let Space/Enter work on the buttons of the paused and match-over cards
    e.preventDefault();
    hub.keyDown(e.code);
  });
  on(window, 'keyup', (e: KeyboardEvent) => hub.keyUp(e.code));
  on(window, 'blur', () => hooks.interrupt());
  on(document, 'visibilitychange', () => {
    if (document.hidden) hooks.interrupt();
  });

  const at = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    const L = layout(r.width, r.height);
    return (e.clientY - r.top) / L.K - L.top;
  };
  const onButton = (e: Event) => (e.target as Element | null)?.closest?.('button, .overlay') != null;
  on(stage, 'pointerdown', (e: PointerEvent) => {
    if (!hooks.live() || onButton(e)) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    hub.pointerDown(e.pointerId, at(e), hooks.ownY());
  });
  on(stage, 'pointermove', (e: PointerEvent) => {
    if (hooks.live()) hub.pointerMove(e.pointerId, at(e));
  });
  on(stage, 'pointerup', (e: PointerEvent) => hub.pointerUp(e.pointerId));
  on(stage, 'pointercancel', () => hooks.interrupt());
  // no scrolling, zooming, selecting or long-press menu while playing
  on(stage, 'contextmenu', (e: Event) => e.preventDefault());
  on(document, 'selectstart', (e: Event) => e.preventDefault());
  on(document, 'dragstart', (e: Event) => e.preventDefault());
  on(document, 'gesturestart', (e: Event) => e.preventDefault());
  on(document, 'gesturechange', (e: Event) => e.preventDefault());
  on(document, 'touchmove', (e: Event) => e.preventDefault(), { passive: false });
  on(document, 'wheel', (e: Event) => e.preventDefault(), { passive: false });
  return () => {
    for (const f of cleanup) f();
  };
}
