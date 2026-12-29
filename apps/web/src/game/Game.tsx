import { useEffect, useRef, useState } from 'react';
import './game.css';
import { GameApp, NAMES, type Hud } from './app';

const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const HELP = touch
  ? 'Each player holds their own side. Slide to aim, lift to feed.'
  : 'Selam: W, S, hold D.   Dawit: ↑, ↓, hold ←.   Release to feed.';

const INITIAL: Hud = { screen: 'start', round: 1, wins: [0, 0], big: '', banner: '', matchWinner: null };
const winsText = (n: number) => `${n} ${n === 1 ? 'win' : 'wins'}`;

declare global {
  interface Window {
    __gf?: GameApp;
  }
}

export function Game() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bar0 = useRef<HTMLElement>(null);
  const bar1 = useRef<HTMLElement>(null);
  const app = useRef<GameApp | null>(null);
  const [hud, setHud] = useState<Hud>(INITIAL);

  useEffect(() => {
    const a = new GameApp(canvas.current!, stage.current!, [bar0.current!, bar1.current!], { onHud: setHud });
    app.current = a;
    if (import.meta.env.DEV) window.__gf = a;
    return () => a.destroy();
  }, []);

  const overlay =
    hud.screen === 'start' ? (
      <div className="card">
        <h2>Two players, one screen</h2>
        <p>Fill the other person’s belly before they fill yours. Best of 3.</p>
        <p className="help">{HELP}</p>
        <button onClick={() => app.current?.start()}>Start</button>
      </div>
    ) : hud.screen === 'paused' ? (
      <div className="card">
        <h2>Paused</h2>
        <p className="help">{HELP}</p>
        <button onClick={() => app.current?.resume()}>Resume</button>
      </div>
    ) : hud.screen === 'over' && hud.matchWinner !== null ? (
      <div className="card">
        <h2>{NAMES[hud.matchWinner]} wins the match!</h2>
        <p>
          {NAMES[1 - hud.matchWinner]} can’t eat another bite. {hud.wins[0]}–{hud.wins[1]}
        </p>
        <button onClick={() => app.current?.start()}>Rematch</button>
      </div>
    ) : null;

  return (
    <div className="game">
      <header>
        <div className="l">
          <div className="who">
            <span>{NAMES[0]}</span>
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
        {hud.screen !== 'start' ? <div className="round">Round {hud.round}</div> : null}
        {(hud.screen === 'play' || hud.screen === 'debug') && hud.big ? <div className="big" key={hud.big}>{hud.big}</div> : null}
        {(hud.screen === 'play' || hud.screen === 'debug') && hud.banner ? <div className="banner">{hud.banner}</div> : null}
        {overlay ? <div className="overlay">{overlay}</div> : null}
      </div>
      <footer>
        <p aria-live="polite">{HELP}</p>
      </footer>
    </div>
  );
}
