// The screen of a running game: header with the belly bars, the canvas, and whatever lies on top of it.
import type { ReactNode, RefObject } from 'react';
import './game.css';
import { NAMES, type Hud } from './hud';

const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const HELP = touch
  ? 'Hold anywhere and slide to aim and build a gursha. Lift to feed.'
  : 'Move: W / S or ↑ / ↓.  Hold D or ← to build a gursha, release to feed.';

const winsText = (n: number) => `${n} ${n === 1 ? 'win' : 'wins'}`;

export interface GameRefs {
  canvas: RefObject<HTMLCanvasElement>;
  stage: RefObject<HTMLDivElement>;
  bar0: RefObject<HTMLElement>;
  bar1: RefObject<HTMLElement>;
}

interface Props {
  refs: GameRefs;
  hud: Hud;
  /** Which of the two is the person looking. */
  me: 0 | 1;
  /** Text after the round number. */
  subtitle: string;
  help: string;
  /** Replaces the HUD's banner when set. */
  banner?: string;
  /** Replaces the HUD's big countdown when set. */
  big?: string;
  footerExtra?: ReactNode;
  button?: ReactNode;
  overlay?: ReactNode;
}

export function GameView({ refs, hud, me, subtitle, help, banner, big, button, overlay, footerExtra }: Props) {
  const playing = hud.screen === 'play' || hud.screen === 'debug';
  const name = (i: 0 | 1) => (i === me ? `${NAMES[i]} (you)` : NAMES[i]);
  const text = banner || hud.banner;
  const count = big || hud.big;
  return (
    <div className="game">
      <header>
        <div className="l">
          <div className="who">
            <span>{name(0)}</span>
            <span>{winsText(hud.wins[0])}</span>
          </div>
          <div className="bar" role="img" aria-label="How full Selam is">
            <i ref={refs.bar0} />
          </div>
        </div>
        <h1>Gursha Fight</h1>
        <div className="r">
          <div className="who">
            <span>{name(1)}</span>
            <span>{winsText(hud.wins[1])}</span>
          </div>
          <div className="bar" role="img" aria-label="How full Dawit is">
            <i ref={refs.bar1} />
          </div>
        </div>
      </header>
      <div id="stage" ref={refs.stage}>
        <canvas ref={refs.canvas} aria-label="Game: two people at a mesob trying to feed each other" />
        <div className="round">
          Round {hud.round} · {subtitle}
        </div>
        {button}
        {playing && count ? (
          <div className="big" key={count}>
            {count}
          </div>
        ) : null}
        {playing && text ? <div className="banner">{text}</div> : null}
        {overlay ? <div className="overlay">{overlay}</div> : null}
      </div>
      <footer>
        <p aria-live="polite">{help}</p>
        {footerExtra}
      </footer>
    </div>
  );
}
