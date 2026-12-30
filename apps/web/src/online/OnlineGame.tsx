import { useEffect, useRef, useState } from 'react';
import { GameView, HELP } from '../game/GameView';
import { INITIAL_HUD, NAMES, type Hud } from '../game/hud';
import { VARIANT_INFO } from '../game/prefs';
import { OnlineApp } from './app';
import type { OnlineSession, View } from './session';

export function OnlineGame({ session, view, onHome }: { session: OnlineSession; view: View; onHome: () => void }) {
  const refs = { canvas: useRef<HTMLCanvasElement>(null), stage: useRef<HTMLDivElement>(null), bar0: useRef<HTMLElement>(null), bar1: useRef<HTMLElement>(null) };
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);

  useEffect(() => {
    const a = new OnlineApp({ canvas: refs.canvas.current!, stage: refs.stage.current!, bars: [refs.bar0.current!, refs.bar1.current!] }, session, setHud);
    return () => a.destroy();
  }, [session]);

  const me = view.seat;
  const them = NAMES[1 - me];
  const room = view.room!;
  const over = room.phase === 'over' && hud.matchWinner !== null;

  let overlay = null;
  if (!view.online)
    overlay = (
      <div className="card">
        <h2>Connection lost</h2>
        <p>Reconnecting… You have 10 seconds before {them} wins.</p>
        <button className="alt" onClick={onHome}>
          Home
        </button>
      </div>
    );
  else if (room.phase === 'paused')
    overlay = (
      <div className="card">
        <h2>{them} disconnected</h2>
        <p>Paused. Waiting {Math.ceil(room.pauseLeftMs / 1000)} s…</p>
        <button className="alt" onClick={onHome}>
          Leave
        </button>
      </div>
    );
  else if (over) {
    const won = hud.matchWinner === me;
    const voted = room.rematch[me];
    const here = room.present[1 - me] && !view.closed;
    overlay = (
      <div className="card">
        <h2>{won ? 'You win the match!' : `${them} wins the match`}</h2>
        <p>{room.forfeit ? (won ? `${them} did not come back.` : 'You were away too long.') : `${NAMES[1 - hud.matchWinner!]} can’t eat another bite. ${hud.wins[0]}–${hud.wins[1]}`}</p>
        {here && !voted && room.rematch[1 - me] ? <p>{them} wants a rematch!</p> : null}
        <button disabled={voted || !here} onClick={() => session.rematch()}>
          {view.closed ? `${them} left` : !here ? `${them} is away` : voted ? `Waiting for ${them}…` : 'Rematch'}
        </button>
        <button className="alt" onClick={onHome}>
          Home
        </button>
      </div>
    );
  }

  const first = hud.round === 1 && hud.big !== '' && hud.big !== 'GO!';
  return (
    <GameView
      refs={refs}
      hud={hud}
      me={me}
      subtitle={`Online · ${VARIANT_INFO[view.variant].name}`}
      help={HELP}
      banner={first ? (me === 0 ? 'Your friend joined!' : 'You are Dawit, on the right') : undefined}
      overlay={overlay}
      button={
        overlay ? null : (
          <button className="pausebtn" onClick={onHome}>
            Leave
          </button>
        )
      }
    />
  );
}
