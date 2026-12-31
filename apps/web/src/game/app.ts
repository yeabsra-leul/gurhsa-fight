import { type GameEvent, type PlayerInput, type Rules, type VariantId, rulesForVariant } from '@gursha/core';
import { Bot, type Level } from '@gursha/ai';
import { Engine } from './engine';
import { Effects } from './fx';
import type { Hud, Names, Screen } from './hud';
import { InputHub } from './inputhub';
import { StageView, bindControls, type StageElements } from './stage';
import { MatchRecorder } from '../stats/record';

/** The human is always on the left; the computer is on the right. */
export const HUMAN = 0 as const;
const seed = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 0;

export interface AppHooks {
  onHud(h: Hud): void;
}

export interface AppOptions {
  difficulty: Level;
  variant: VariantId;
  names: Names;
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
  /** This match's stats for /stats, where that exists. */
  private recorder: MatchRecorder | null = null;
  private screen: Screen = 'play';
  private raf = 0;
  private last = 0;
  private readonly view: StageView;
  private readonly unbind: () => void;

  constructor(
    el: StageElements,
    hooks: AppHooks,
    private readonly opts: AppOptions,
  ) {
    this.rules = rulesForVariant(opts.variant);
    this.engine = new Engine(seed(), this.rules);
    this.bot = new Bot(opts.difficulty, seed(), 1, this.rules);
    this.view = new StageView(el, this.rules, (h) => hooks.onHud(h), opts.names);
    this.newRecord();
    this.unbind = bindControls(el.stage, this.hub, {
      live: () => this.screen === 'play',
      interrupt: () => this.interrupt(),
      ownY: () => this.engine.state.players[HUMAN].y,
    });
    window.addEventListener('pagehide', this.onPageHide);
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
    this.unbind();
    window.removeEventListener('pagehide', this.onPageHide);
  }

  private readonly onPageHide = () => this.recorder?.flush(); // reload or closed tab mid-match

  private newRecord(): void {
    if (__TOOLS__) this.recorder = new MatchRecorder(this.opts);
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
    this.view.effects(this.fx, events, this.engine.state);
  }

  private render(time: number): void {
    const a = this.screen === 'play' ? this.engine.alpha : 1;
    this.view.paint(this.engine.prev, this.engine.state, a, this.screen, this.fx, time);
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
