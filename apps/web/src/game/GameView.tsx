// The screen of a running game: header with the belly bars, the canvas, and whatever lies on top of it.
import type { VariantId } from '@gursha/core';
import type { ReactNode, RefObject } from 'react';
import './game.css';
import type { Hud, Names } from './hud';

const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const HELP = touch
  ? 'Hold anywhere and slide to aim and build a gursha. Lift to feed.'
  : 'Move: W / S or ↑ / ↓.  Hold D or ← to build a gursha, release to feed.';

const winsText = (n: number, you: boolean) => `${you ? 'You · ' : ''}${n} ${n === 1 ? 'win' : 'wins'}`;

/** Signal bars with only the first one lit. */
function SlowIcon() {
  return (
    <svg className="slow" viewBox="0 0 16 14" width="16" height="14" role="img" aria-label="Slow connection">
      <title>Slow connection</title>
      <rect x="1" y="9" width="3.5" height="5" fill="#ffc72e" />
      <rect x="6.25" y="5" width="3.5" height="9" fill="#fff6df" opacity=".3" />
      <rect x="11.5" y="0" width="3.5" height="14" fill="#fff6df" opacity=".3" />
    </svg>
  );
}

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
  names: Names;
  /** Text after the round number. */
  subtitle: string;
  variant: VariantId;
  help: string;
  /** Replaces the HUD's banner when set. */
  banner?: string;
  /** Replaces the HUD's big countdown when set. */
  big?: string;
  footerExtra?: ReactNode;
  /** Whose connection is slow. */
  slow?: [boolean, boolean];
  button?: ReactNode;
  overlay?: ReactNode;
}

export function GameView({ refs, hud, me, names, variant, subtitle, help, banner, big, button, overlay, footerExtra, slow }: Props) {
  const playing = hud.screen === 'play' || hud.screen === 'debug';
  const name = (i: 0 | 1) => (
    <span>
      {slow?.[i] ? <SlowIcon /> : null}
      {names[i]}
    </span>
  );
  const text = banner || hud.banner;
  const count = big || hud.big;
  return (
    <div className={`game mode-${variant}`}>
      <header>
        <div className="l">
          <div className="who">
            {name(0)}
            <span>{winsText(hud.wins[0], me === 0)}</span>
          </div>
          <div className="bar" role="img" aria-label={`How full ${names[0]} is`}>
            <i ref={refs.bar0} />
          </div>
        </div>
        <h1>Gursha Fight</h1>
        <div className="r">
          <div className="who">
            {name(1)}
            <span>{winsText(hud.wins[1], me === 1)}</span>
          </div>
          <div className="bar" role="img" aria-label={`How full ${names[1]} is`}>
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
