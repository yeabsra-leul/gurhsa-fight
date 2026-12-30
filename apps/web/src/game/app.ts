import { type GameEvent, type GameState, type PlayerInput, type Rules, type VariantId, rulesForVariant } from '@gursha/core';
import { Bot, type Level } from '@gursha/ai';
import { Engine } from './engine';
import { Effects } from './fx';
import { drawFrame } from './frame';
import { InputHub, USED_KEYS } from './inputhub';
import { armExponent, layout } from './layout';
import { MatchRecorder } from '../stats/record';

export type Screen = 'play' | 'paused' | 'over' | 'debug';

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
/** The human is always Selam (left); the computer is Dawit. */
export const HUMAN = 0 as const;
const seed = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 0;
const hudKey = (h: Hud) => JSON.stringify(h);

export function deriveHud(s: GameState, screen: Screen, rules: Rules): Hud {
  let big = '';
  if (s.phase === 'countdown') big = String(Math.ceil((rules.countdownTicks - s.phaseTick) / rules.tickRate));
  else if (s.phase === 'playing' && s.phaseTick < 40) big = 'GO!';
  let banner = '';
  if (s.phase === 'roundOver') banner = s.roundWinner === null ? 'Both full! Replay the round' : `${NAMES[s.roundWinner]} wins the round`;
  return { screen, round: s.round, wins: [s.wins[0], s.wins[1]], big, banner, matchWinner: s.matchWinner };
}

export interface AppHooks {
  onHud(h: Hud): void;
}

export interface AppOptions {
  difficulty: Level;
  variant: VariantId;
}

/**
 * Owns the loop, the engine, the computer player, effects and input listeners. Plain TypeScript, not
 * React: it draws straight to the canvas and the belly bars every frame and only tells React when the
 * HUD text changes.
 */
export class GameApp {
  readonly rules: Rules;
  readonly engine: Engine;
  readonly fx = new Effects();
  readonly hub = new InputHub();
  private bot: Bot;
  /** Dev only: this match's stats for /stats. */
  private recorder: MatchRecorder | null = null;
  private screen: Screen = 'play';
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
    private readonly opts: AppOptions,
  ) {
    this.rules = rulesForVariant(opts.variant);
    this.engine = new Engine(seed(), this.rules);
    this.bot = new Bot(opts.difficulty, seed(), 1, this.rules);
    this.ctx = canvas.getContext('2d')!;
    this.newRecord();
    this.bindInput();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ----------------------------------------------------------- control

  /** A fresh match: new seed, countdown starts now. */
  start(): void {
    this.recorder?.flush();
    this.newRecord();
    this.engine.reset(seed());
    this.bot = new Bot(this.opts.difficulty, seed(), 1, this.rules);
    this.fx.reset();
    this.hub.releaseAll();
    this.last = 0;
    this.screen = 'play';
  }

  pause(): void {
    this.interrupt();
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
    this.recorder?.flush();
    cancelAnimationFrame(this.raf);
    for (const f of this.cleanup) f();
  }

  private newRecord(): void {
    if (import.meta.env.DEV) this.recorder = new MatchRecorder(this.opts);
  }

  // ----------------------------------------------------------- loop

  private readonly loop = (t: number): void => {
    const dt = this.last ? Math.min(t - this.last, 1000) : 0;
    this.last = t;
    if (this.screen === 'play') {
      const events = this.engine.advance(dt, () => [this.hub.sample(), this.bot.act(this.engine.state)]);
      this.recorder?.handle(events); // here, not in afterTicks: scripted debugRun ticks are not a human match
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
    drawFrame(this.ctx, w, h, dpr, this.engine.prev, s, a, this.fx, time, this.reduced, this.rules);
    // belly bars: straight to the DOM, as a share of this variant's bellyMax, only when the number changes
    for (const i of [0, 1] as const) {
      const v = Math.round(((s.players[i].belly * 100) / this.rules.bellyMax) * 10) / 10;
      if (v !== this.barW[i]) {
        this.barW[i] = v;
        this.bars[i].style.width = v + '%';
      }
    }
    const hud = deriveHud(s, this.screen, this.rules);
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
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.live) this.interrupt();
        return;
      }
      if (!USED_KEYS.includes(e.code)) return;
      if (!this.live) return; // let Space/Enter work on the buttons of the paused and match-over cards
      e.preventDefault();
      this.hub.keyDown(e.code);
    });
    on(window, 'keyup', (e: KeyboardEvent) => this.hub.keyUp(e.code));
    on(window, 'blur', () => this.interrupt());
    on(window, 'pagehide', () => this.recorder?.flush()); // reload or closed tab mid-match
    on(document, 'visibilitychange', () => {
      if (document.hidden) this.interrupt();
    });

    const stage = this.stage;
    const at = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      const L = layout(r.width, r.height);
      return (e.clientY - r.top) / L.K - L.top;
    };
    const onButton = (e: Event) => (e.target as Element | null)?.closest?.('button, .overlay') != null;
    on(stage, 'pointerdown', (e: PointerEvent) => {
      if (!this.live || onButton(e)) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      this.hub.pointerDown(e.pointerId, at(e), this.engine.state.players[HUMAN].y);
    });
    on(stage, 'pointermove', (e: PointerEvent) => {
      if (this.live) this.hub.pointerMove(e.pointerId, at(e));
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

  /** Runs `n` ticks with scripted inputs (both seats), spending effects time as it goes, then redraws. */
  debugRun(n: number, inputs: (tick: number) => [Partial<PlayerInput>, Partial<PlayerInput>]): GameEvent[] {
    const all: GameEvent[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = inputs(i);
      const ev = this.engine.tick([
        { move: 0, targetY: null, hold: false, ...a },
        { move: 0, targetY: null, hold: false, ...b },
      ]);
      this.afterTicks(ev);
      this.fx.update(1 / this.rules.tickRate);
      all.push(...ev);
    }
    this.render(performance.now() / 1000);
    return all;
  }
}
