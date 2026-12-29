import type { Level } from '@gursha/ai';
import type { VariantId } from '@gursha/core';
import { useEffect, useRef, useState } from 'react';
import './game.css';
import { GameApp, NAMES, type Hud } from './app';
import { LEVEL_INFO, VARIANT_INFO } from './prefs';

const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const HELP = touch
  ? 'Hold anywhere and slide to aim and build a gursha. Lift to feed.'
  : 'Move: W / S or ↑ / ↓.  Hold D or ← to build a gursha, release to feed.  Esc pauses.';

const INITIAL: Hud = { screen: 'play', round: 1, wins: [0, 0], big: '', banner: '', matchWinner: null };
const winsText = (n: number) => `${n} ${n === 1 ? 'win' : 'wins'}`;

declare global {
  interface Window {
    __gf?: GameApp;
  }
}

export function Game({ difficulty, variant, onHome }: { difficulty: Level; variant: VariantId; onHome: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bar0 = useRef<HTMLElement>(null);
  const bar1 = useRef<HTMLElement>(null);
  const app = useRef<GameApp | null>(null);
  const [hud, setHud] = useState<Hud>(INITIAL);

  // One GameApp per mount; App re-mounts this component (key) when the choices change.
  useEffect(() => {
    const a = new GameApp(canvas.current!, stage.current!, [bar0.current!, bar1.current!], { onHud: setHud }, { difficulty, variant });
    a.start();
    app.current = a;
    if (import.meta.env.DEV) window.__gf = a;
    return () => a.destroy();
  }, [difficulty, variant]);

  const overlay =
    hud.screen === 'paused' ? (
      <div className="card">
        <h2>Paused</h2>
        <p className="help">{HELP}</p>
        <button onClick={() => app.current?.resume()}>Resume</button>
        <button className="alt" onClick={onHome}>
          Home
        </button>
      </div>
    ) : hud.screen === 'over' && hud.matchWinner !== null ? (
      <div className="card">
        <h2>{hud.matchWinner === 0 ? 'You win the match!' : `${NAMES[1]} wins the match`}</h2>
        <p>
          {NAMES[1 - hud.matchWinner]} can’t eat another bite. {hud.wins[0]}–{hud.wins[1]}
        </p>
        <button onClick={() => app.current?.start()}>Rematch</button>
        <button className="alt" onClick={onHome}>
          Home
        </button>
      </div>
    ) : null;

  const playing = hud.screen === 'play' || hud.screen === 'debug';
  return (
    <div className="game">
      <header>
        <div className="l">
          <div className="who">
            <span>{NAMES[0]} (you)</span>
            <span>{winsText(hud.wins[0])}</span>
          </div>
          <div className="bar" role="img" aria-label="How full Selam is">
            <i ref={bar0} />
          </div>
        </div>
        <h1>Gursha Fight</h1>
        <div className="r">
          <div className="who">
            <span>{NAMES[1]}</span>
            <span>{winsText(hud.wins[1])}</span>
          </div>
          <div className="bar" role="img" aria-label="How full Dawit is">
            <i ref={bar1} />
          </div>
        </div>
      </header>
      <div id="stage" ref={stage}>
        <canvas ref={canvas} aria-label="Game: two people at a mesob trying to feed each other" />
        <div className="round">
          Round {hud.round} · {LEVEL_INFO[difficulty]} · {VARIANT_INFO[variant].name}
        </div>
        {hud.screen === 'play' ? (
          <button className="pausebtn" aria-label="Pause" onClick={() => app.current?.pause()}>
            ❚❚
          </button>
        ) : null}
        {playing && hud.big ? (
          <div className="big" key={hud.big}>
            {hud.big}
          </div>
        ) : null}
        {playing && hud.banner ? <div className="banner">{hud.banner}</div> : null}
        {overlay ? <div className="overlay">{overlay}</div> : null}
      </div>
      <footer>
        <p aria-live="polite">{HELP}</p>
      </footer>
    </div>
  );
}
