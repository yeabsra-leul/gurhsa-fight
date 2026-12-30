// The ping; in dev also buttons that pretend the network is slow, to see how the game feels.
import { useEffect, useState } from 'react';
import type { Net, OnlineSession } from './session';

export function NetControls({ session }: { session: OnlineSession }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const t = setInterval(() => redraw((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);
  const set = (patch: Partial<Net>) => {
    session.setNet({ ...session.net, ...patch });
    redraw((n) => n + 1);
  };
  const row = (label: string, key: keyof Net, values: number[]) => (
    <span>
      {label}{' '}
      {values.map((v) => (
        <button key={v} className={session.net[key] === v ? 'on' : ''} onClick={() => set({ [key]: v })}>
          {v}
        </button>
      ))}
    </span>
  );
  return (
    <div className="net">
      {import.meta.env.DEV ? row('delay', 'rtt', [0, 80, 150, 250]) : null}
      {import.meta.env.DEV ? row('jitter', 'jitter', [0, 20, 50]) : null}
      <span>ping {session.ping === null ? '–' : Math.round(session.ping)} ms</span>
    </div>
  );
}
