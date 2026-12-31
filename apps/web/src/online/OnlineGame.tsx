import { useEffect, useRef, useState } from 'react';
import { GameView, HELP } from '../game/GameView';
import { INITIAL_HUD, type Hud } from '../game/hud';
import { VARIANT_INFO } from '../game/prefs';
import { OnlineApp } from './app';
import { NetControls } from './NetControls';
import type { OnlineSession, View } from './session';

export function OnlineGame({ session, view, onHome }: { session: OnlineSession; view: View; onHome: () => void }) {
  const refs = { canvas: useRef<HTMLCanvasElement>(null), stage: useRef<HTMLDivElement>(null), bar0: useRef<HTMLElement>(null), bar1: useRef<HTMLElement>(null) };
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const a = new OnlineApp({ canvas: refs.canvas.current!, stage: refs.stage.current!, bars: [refs.bar0.current!, refs.bar1.current!] }, session, setHud);
    if (import.meta.env.DEV) Object.assign(window, { __gfo: { app: a, session } });
    return () => a.destroy();
  }, [session]);

  const me = view.seat;
  const room = view.room!;
  const names = room.names;
  const them = names[1 - me]!;
  const over = room.phase === 'over' && hud.matchWinner !== null;

  // leaving a match in progress gives it away, so it takes two taps
  const leave = () => (room.phase === 'over' ? onHome() : setAsking(true));

  let overlay = null;
  if (asking && room.phase !== 'over')
    overlay = (
      <div className="card">
        <h2>Leave the match?</h2>
        <p>{them} wins if you go.</p>
        <button onClick={() => setAsking(false)}>Stay</button>
        <button className="alt" onClick={onHome}>
          Leave
        </button>
      </div>
    );
  else if (!view.online)
    overlay = (
      <div className="card">
        <h2>Connection lost</h2>
        <p>Reconnecting… {them} wins if you are away 10 seconds at once or 20 in one match, or drop a fourth time.</p>
        <button className="alt" onClick={leave}>
          Leave
        </button>
      </div>
    );
  else if (room.phase === 'paused')
    overlay = (
      <div className="card">
        <h2>{them} disconnected</h2>
        <p>Paused. Waiting {Math.ceil(room.pauseLeftMs / 1000)} s…</p>
        <button className="alt" onClick={leave}>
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
        <p>{room.forfeit ? (won ? `${them} did not come back.` : 'You were away too long.') : `${names[1 - hud.matchWinner!]} can’t eat another bite. ${hud.wins[0]}–${hud.wins[1]}`}</p>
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

  const resuming = room.phase === 'resuming';
  const first = hud.round === 1 && hud.big !== '' && hud.big !== 'GO!';
  return (
    <GameView
      refs={refs}
      hud={hud}
      me={me}
      names={names}
      variant={view.variant}
      subtitle={`Online · ${VARIANT_INFO[view.variant].name}`}
      help={HELP}
      footerExtra={__TOOLS__ ? <NetControls session={session} /> : null}
      slow={room.slow}
      big={resuming ? String(Math.max(1, Math.ceil(room.resumeLeftMs / 1000))) : undefined}
      banner={resuming ? 'Get ready' : first ? VARIANT_INFO[view.variant].hint || (me === 0 ? 'Your friend joined!' : 'You are on the right') : undefined}
      overlay={overlay}
      button={
        overlay ? null : (
          <button className="pausebtn" onClick={leave}>
            Leave
          </button>
        )
      }
    />
  );
}
