import { RULES, type GameEvent, type GameState, type PlayerInput } from '@gursha/core';
import { Engine } from './engine';
import { Effects } from './fx';
import { drawFrame } from './frame';
import { InputHub, USED_KEYS } from './inputhub';
import { armExponent, layout } from './layout';

export type Screen = 'start' | 'play' | 'paused' | 'over' | 'debug';

/** What the React HUD shows. Only changes a few times a round, so React re-renders rarely. */
export interface Hud {
  screen: Screen;
  round: number;
  wins: [number, number];
  /** '3' '2' '1' 'GO!' or ''. */
  big: string;
  /** Text for the banner between rounds, or ''. */
  banner: string;
  matchWinner: 0 | 1 | null;
}

export const NAMES = ['Selam', 'Dawit'] as const;
const seed = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 0;
const hudKey = (h: Hud) => JSON.stringify(h);

export function deriveHud(s: GameState, screen: Screen): Hud {
  let big = '';
  if (s.phase === 'countdown') big = String(Math.ceil((RULES.countdownTicks - s.phaseTick) / RULES.tickRate));
  else if (s.phase === 'playing' && s.phaseTick < 40) big = 'GO!';
  let banner = '';
  if (s.phase === 'roundOver') banner = s.roundWinner === null ? 'Both full! Replay the round' : `${NAMES[s.roundWinner]} wins the round`;
  return { screen, round: s.round, wins: [s.wins[0], s.wins[1]], big, banner, matchWinner: s.matchWinner };
}

export interface AppHooks {
  onHud(h: Hud): void;
}

/**
 * Owns the loop, the engine, effects and input listeners. Plain TypeScript, not React: it draws
 * straight to the canvas and the belly bars every frame and only tells React when the HUD text changes.
 */
export class GameApp {
  readonly engine = new Engine(seed());
  readonly fx = new Effects();
  readonly hub = new InputHub();
  private screen: Screen = 'start';
  private raf = 0;
  private last = 0;
  private lastKey = '';
  private barW: [number, number] = [-1, -1];
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly stage: HTMLElement,
    private readonly bars: [HTMLElement, HTMLElement],
    private readonly hooks: AppHooks,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.bindInput();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ----------------------------------------------------------- control

  start(): void {
    this.engine.reset(seed());
    this.fx.reset();
    this.hub.releaseAll();
    this.last = 0;
    this.screen = 'play';
  }

  resume(): void {
    if (this.screen !== 'paused') return;
    this.engine.resync();
    this.last = 0;
    this.screen = 'play';
  }

  /** Blur, hidden tab, pointercancel: let go of everything and stop the clock. */
  private interrupt(): void {
    this.hub.releaseAll();
    if (this.screen === 'play') this.screen = 'paused';
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    for (const f of this.cleanup) f();
  }

  // ----------------------------------------------------------- loop

  private readonly loop = (t: number): void => {
    const dt = this.last ? Math.min(t - this.last, 1000) : 0;
    this.last = t;
    if (this.screen === 'play') {
      const events = this.engine.advance(dt, () => this.hub.sample());
      if (events.length) this.afterTicks(events);
      this.fx.update(Math.min(dt, 100) / 1000);
      if (this.engine.state.phase === 'matchOver') this.screen = 'over';
    }
    this.render(t / 1000);
    this.raf = requestAnimationFrame(this.loop);
  };

  private afterTicks(events: GameEvent[]): void {
    const L = this.geometry();
    this.fx.handle(events, this.engine.state, L.W, armExponent(L.W));
  }

  private geometry() {
    return layout(this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
  }

  private render(time: number): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const s = this.engine.state;
    const a = this.screen === 'play' ? this.engine.alpha : 1;
    drawFrame(this.ctx, w, h, dpr, this.engine.prev, s, a, this.fx, time, this.reduced);
    // belly bars: straight to the DOM, only when the number changes
    for (const i of [0, 1] as const) {
      const v = Math.round(s.players[i].belly * 10) / 10;
      if (v !== this.barW[i]) {
        this.barW[i] = v;
        this.bars[i].style.width = v + '%';
      }
    }
    const hud = deriveHud(s, this.screen);
    const key = hudKey(hud);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.hooks.onHud(hud);
    }
  }

  // ----------------------------------------------------------- input wiring

  private get live(): boolean {
    return this.screen === 'play';
  }

  private bindInput(): void {
    const on = <T extends EventTarget>(t: T, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn, opts);
      this.cleanup.push(() => t.removeEventListener(type, fn, opts));
    };
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (!USED_KEYS.includes(e.code)) return;
      e.preventDefault();
      if (this.live) this.hub.keyDown(e.code);
    });
    on(window, 'keyup', (e: KeyboardEvent) => this.hub.keyUp(e.code));
    on(window, 'blur', () => this.interrupt());
    on(document, 'visibilitychange', () => {
      if (document.hidden) this.interrupt();
    });

    const stage = this.stage;
    const at = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      const L = layout(r.width, r.height);
      return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / L.K - L.top };
    };
    on(stage, 'pointerdown', (e: PointerEvent) => {
      if (!this.live) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      const p = at(e);
      const [a, b] = this.engine.state.players;
      this.hub.pointerDown(e.pointerId, p.x, p.y, [a.y, b.y]);
    });
    on(stage, 'pointermove', (e: PointerEvent) => {
      if (this.live) this.hub.pointerMove(e.pointerId, at(e).y);
    });
    on(stage, 'pointerup', (e: PointerEvent) => this.hub.pointerUp(e.pointerId));
    on(stage, 'pointercancel', () => this.interrupt());
    // no scrolling, zooming, selecting or long-press menu while playing
    on(stage, 'contextmenu', (e: Event) => e.preventDefault());
    on(document, 'selectstart', (e: Event) => e.preventDefault());
    on(document, 'dragstart', (e: Event) => e.preventDefault());
    on(document, 'gesturestart', (e: Event) => e.preventDefault());
    on(document, 'gesturechange', (e: Event) => e.preventDefault());
    on(document, 'touchmove', (e: Event) => e.preventDefault(), { passive: false });
    on(document, 'wheel', (e: Event) => e.preventDefault(), { passive: false });
  }

  // ----------------------------------------------------------- dev only (screenshots, scripted play)

  /** Dev only: stop the clock so scripted ticks are the only ones that run. */
  debugFreeze(): void {
    this.screen = 'debug';
  }

  /** Runs `n` ticks with scripted inputs, spending effects time as it goes, then redraws. */
  debugRun(n: number, inputs: (tick: number) => [Partial<PlayerInput>, Partial<PlayerInput>]): GameEvent[] {
    const all: GameEvent[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = inputs(i);
      const ev = this.engine.tick([
        { move: 0, targetY: null, hold: false, ...a },
        { move: 0, targetY: null, hold: false, ...b },
      ]);
      this.afterTicks(ev);
      this.fx.update(1 / RULES.tickRate);
      all.push(...ev);
    }
    this.render(performance.now() / 1000);
    return all;
  }
}
