// The loop of an online game: send this player's inputs at 60 a second, draw what the server says.
import { rulesForVariant, type Rules } from '@gursha/core';
import { Effects } from '../game/fx';
import type { Hud } from '../game/hud';
import { InputHub } from '../game/inputhub';
import { StageView, bindControls, type StageElements } from '../game/stage';
import { SNAPSHOT_EVERY } from '@gursha/protocol';
import type { OnlineSession } from './session';

const MAX_CATCH_UP = 5;

export class OnlineApp {
  private readonly rules: Rules;
  private readonly view: StageView;
  private readonly fx = new Effects();
  private readonly hub = new InputHub();
  private readonly unbind: () => void;
  private raf = 0;
  private last = 0;
  private acc = 0;

  constructor(
    el: StageElements,
    private readonly session: OnlineSession,
    onHud: (h: Hud) => void,
  ) {
    this.rules = rulesForVariant(session.view.variant);
    this.view = new StageView(el, this.rules, onHud);
    session.onEvents = (events, state) => this.view.effects(this.fx, events, state);
    this.unbind = bindControls(el.stage, this.hub, {
      live: () => this.live,
      interrupt: () => this.hub.releaseAll(),
      ownY: () => session.cur?.players[session.view.seat].y ?? this.rules.startY,
    });
    this.raf = requestAnimationFrame(this.loop);
  }

  private get live(): boolean {
    return this.session.view.online && this.session.view.room?.phase === 'match';
  }

  private readonly loop = (t: number): void => {
    const dt = this.last ? Math.min(t - this.last, 1000) : 0;
    this.last = t;
    const tickMs = 1000 / this.rules.tickRate;
    if (this.live) {
      this.acc += dt;
      let due = Math.floor(this.acc / tickMs);
      this.acc -= due * tickMs;
      if (due > MAX_CATCH_UP) {
        due = MAX_CATCH_UP;
        this.acc = 0;
      }
      for (; due > 0; due--) this.session.sendInput(this.hub.sample());
    } else this.hub.releaseAll();
    this.fx.update(Math.min(dt, 100) / 1000);
    const { prev, cur, arrived } = this.session;
    if (cur) {
      // drawn simply for now: glide from the last snapshot to this one over one snapshot's time
      const alpha = Math.min(1, (performance.now() - arrived) / (SNAPSHOT_EVERY * tickMs));
      this.view.paint(prev ?? cur, cur, alpha, 'play', this.fx, t / 1000);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.unbind();
    this.session.onEvents = null;
  }
}
