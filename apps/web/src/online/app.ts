// The loop of an online game: send this player's inputs at 60 a second, predict our own player, and draw
// the rest from what the server says.
import { rulesForVariant, type GameEvent, type GameState, type Rules } from '@gursha/core';
import { Effects } from '../game/fx';
import type { Hud } from '../game/hud';
import { InputHub } from '../game/inputhub';
import { StageView, bindControls, type StageElements } from '../game/stage';
import { MatchRecorder } from '../stats/record';
import { compose } from './netview';
import { Predictor } from './predict';
import type { OnlineSession } from './session';

const MAX_CATCH_UP = 5;

export class OnlineApp {
  private readonly rules: Rules;
  private readonly view: StageView;
  private readonly fx = new Effects();
  private readonly hub = new InputHub();
  private readonly predictor: Predictor;
  private readonly unbind: () => void;
  /** This match's stats for /stats, where that exists. */
  private recorder: MatchRecorder | null = null;
  private lastTick = -1;
  private pingSum = 0;
  private pingCount = 0;
  private raf = 0;
  private last = 0;
  private acc = 0;

  constructor(
    el: StageElements,
    private readonly session: OnlineSession,
    onHud: (h: Hud) => void,
  ) {
    this.rules = rulesForVariant(session.view.variant);
    this.view = new StageView(el, this.rules, onHud, session.view.room?.names);
    this.predictor = new Predictor(this.rules);
    const latest = session.history[session.history.length - 1];
    if (latest) this.onSnapshot(latest, [], session.ack);
    session.onSnapshot = (s, events, ack) => this.onSnapshot(s, events, ack);
    this.unbind = bindControls(el.stage, this.hub, {
      live: () => this.takingInput,
      interrupt: () => this.hub.releaseAll(),
      ownY: () => this.predictor.view(1)?.y ?? this.rules.startY,
    });
    window.addEventListener('pagehide', this.flush);
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Controls work during the countdown after a pause too, so a hand can be in place when play resumes. */
  private get takingInput(): boolean {
    const phase = this.session.view.room?.phase;
    return this.session.view.online && (phase === 'match' || phase === 'resuming');
  }

  private onSnapshot(s: GameState, events: GameEvent[], ack: number): void {
    const seat = this.session.view.seat;
    const playing = s.phase === 'playing' && this.session.view.room?.phase === 'match';
    this.predictor.rules = { ...this.rules, windupTicks: this.session.windup };
    this.predictor.server(s.players[seat], ack, playing);
    if (events.length) this.view.effects(this.fx, events, s);
    if (__TOOLS__) this.recordStats(s, events);
  }

  private recordStats(s: GameState, events: GameEvent[]): void {
    const newMatch = s.tick < this.lastTick;
    this.lastTick = s.tick;
    if (newMatch || (!this.recorder && s.phase !== 'matchOver')) {
      this.flush();
      this.recorder = new MatchRecorder({ variant: this.session.view.variant, difficulty: null, me: this.session.view.seat, online: true });
      this.pingSum = this.pingCount = 0;
    }
    const rec = this.recorder;
    if (!rec) return;
    if (this.session.ping !== null) {
      this.pingSum += this.session.ping;
      this.pingCount++;
      rec.record.online = { pingMs: Math.round(this.pingSum / this.pingCount) };
    }
    rec.handle(events);
    // a forfeit has no events, only the final state
    if (s.phase === 'matchOver' && s.matchWinner !== null && rec.record.winner === null) rec.finish(s.matchWinner);
  }

  private readonly flush = (): void => this.recorder?.flush();

  private readonly loop = (t: number): void => {
    const dt = this.last ? Math.min(t - this.last, 1000) : 0;
    this.last = t;
    const tickMs = 1000 / this.rules.tickRate;
    const { session } = this;
    const latest = session.history[session.history.length - 1];
    if (session.view.online && session.view.room?.phase === 'match') {
      this.acc += dt;
      let due = Math.floor(this.acc / tickMs);
      this.acc -= due * tickMs;
      if (due > MAX_CATCH_UP) {
        due = MAX_CATCH_UP;
        this.acc = 0;
      }
      for (; due > 0; due--) {
        const input = this.hub.sample();
        const seq = session.sendInput(input);
        if (seq !== null && latest?.phase === 'playing') this.predictor.input(seq, input);
      }
    } else {
      this.acc = 0;
      if (!this.takingInput) this.hub.releaseAll();
    }
    this.predictor.update(dt);
    this.fx.update(Math.min(dt, 100) / 1000);
    if (latest) {
      const now = performance.now();
      const moving = session.view.online && session.view.room?.phase === 'match';
      const shown = moving
        ? compose({
            history: session.history,
            seat: session.view.seat,
            own: this.predictor.view(this.acc / tickMs),
            serverTick: session.clock.server(now, session.ping ?? 0),
            arrivalTick: session.clock.arrival(now),
            rules: this.rules,
          })
        : latest;
      this.view.paint(shown, shown, 1, 'play', this.fx, t / 1000);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  destroy(): void {
    this.flush();
    cancelAnimationFrame(this.raf);
    this.unbind();
    window.removeEventListener('pagehide', this.flush);
    this.session.onSnapshot = null;
  }
}
