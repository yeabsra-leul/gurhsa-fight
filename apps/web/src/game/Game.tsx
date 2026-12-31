import type { Level } from '@gursha/ai';
import type { VariantId } from '@gursha/core';
import { DEFAULT_NAMES } from '@gursha/protocol';
import { useEffect, useRef, useState } from 'react';
import { GameApp } from './app';
import { GameView, HELP } from './GameView';
import { INITIAL_HUD, type Hud, type Names } from './hud';
import { LEVEL_INFO, VARIANT_INFO } from './prefs';

const SOLO_HELP = matchMedia('(pointer: coarse)').matches ? HELP : `${HELP}  Esc pauses.`;

declare global {
  interface Window {
    __gf?: GameApp;
  }
}

export function Game({ name, difficulty, variant, onHome, homeLabel = 'Home' }: { name: string; difficulty: Level; variant: VariantId; onHome: () => void; homeLabel?: string }) {
  const refs = { canvas: useRef<HTMLCanvasElement>(null), stage: useRef<HTMLDivElement>(null), bar0: useRef<HTMLElement>(null), bar1: useRef<HTMLElement>(null) };
  const app = useRef<GameApp | null>(null);
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const names: Names = [name, DEFAULT_NAMES[1]];

  // One GameApp per mount; App re-mounts this component (key) when the choices change.
  useEffect(() => {
    const a = new GameApp({ canvas: refs.canvas.current!, stage: refs.stage.current!, bars: [refs.bar0.current!, refs.bar1.current!] }, { onHud: setHud }, { difficulty, variant, names });
    app.current = a;
    if (import.meta.env.DEV) window.__gf = a;
    return () => a.destroy();
  }, [name, difficulty, variant]);

  const overlay =
    hud.screen === 'paused' ? (
      <div className="card">
        <h2>Paused</h2>
        <p className="help">{SOLO_HELP}</p>
        <button onClick={() => app.current?.resume()}>Resume</button>
        <button className="alt" onClick={onHome}>
          {homeLabel}
        </button>
      </div>
    ) : hud.screen === 'over' && hud.matchWinner !== null ? (
      <div className="card">
        <h2>{hud.matchWinner === 0 ? 'You win the match!' : `${names[1]} wins the match`}</h2>
        <p>
          {names[1 - hud.matchWinner]} can’t eat another bite. {hud.wins[0]}–{hud.wins[1]}
        </p>
        <button onClick={() => app.current?.start()}>Rematch</button>
        <button className="alt" onClick={onHome}>
          {homeLabel}
        </button>
      </div>
    ) : null;

  return (
    <GameView
      refs={refs}
      hud={hud}
      me={0}
      names={names}
      variant={variant}
      banner={hud.round === 1 && hud.big !== '' && hud.big !== 'GO!' ? VARIANT_INFO[variant].hint : undefined}
      subtitle={`${LEVEL_INFO[difficulty]} · ${VARIANT_INFO[variant].name}`}
      help={SOLO_HELP}
      overlay={overlay}
      button={
        hud.screen === 'play' ? (
          <button className="pausebtn" aria-label="Pause" onClick={() => app.current?.pause()}>
            ❚❚
          </button>
        ) : null
      }
    />
  );
}
