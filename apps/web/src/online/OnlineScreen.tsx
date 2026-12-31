// Everything behind /r/CODE: inviting, accepting, waiting, and handing over to the game.
import type { VariantId } from '@gursha/core';
import type { Level } from '@gursha/ai';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Game } from '../game/Game';
import '../game/game.css';
import { NameField } from '../game/NameField';
import { VARIANT_INFO } from '../game/prefs';
import { copyText } from '../shared/copy';
import { roomLink } from './link';
import { OnlineGame } from './OnlineGame';
import { OnlineSession, type View } from './session';

interface Props {
  name: string;
  onName(name: string): void;
  /** null: host a new room. */
  code: string | null;
  variant: VariantId;
  difficulty: Level;
  onHome: () => void;
}

export function OnlineScreen({ name, onName, code, variant, difficulty, onHome }: Props) {
  const [session, setSession] = useState<OnlineSession | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [practising, setPractising] = useState(false);
  // only the code this screen was opened with: creating a room must not start a second session
  const opened = useRef({ code, variant, name });

  useEffect(() => {
    const s = new OnlineSession(opened.current.code, opened.current.variant, opened.current.name);
    setSession(s);
    setView(s.view);
    const off = s.subscribe(() => setView(s.view));
    return () => {
      off();
      s.dispose();
    };
  }, []);

  useEffect(() => {
    if (view?.code) history.replaceState(null, '', `/r/${view.code}`);
  }, [view?.code]);

  if (!session || !view) return null;
  const home = () => {
    session.leave();
    onHome();
  };
  const room = view.room;

  if (view.status === 'seated' && room && room.phase !== 'lobby') return <OnlineGame session={session} view={view} onHome={home} />;
  if (view.status === 'seated' && practising) return <Game name={name} difficulty={difficulty} variant={view.variant} onHome={() => setPractising(false)} homeLabel="Back to invite" />;

  const page = (title: string, children?: ReactNode) => (
    <div className="home">
      <h1 className="logo">Gursha Fight</h1>
      <h2 className="heading">{title}</h2>
      {view.online ? null : (
        <p className="warn" role="alert">
          Can’t reach the server. Trying again…
        </p>
      )}
      {children}
      <button className="alt" onClick={home}>
        Home
      </button>
    </div>
  );

  switch (view.status) {
    case 'connecting':
      return page(view.online ? 'Connecting…' : 'Server unreachable', view.online ? null : <p className="tag">You can still play the computer from Home.</p>);
    case 'invite':
      return page(
        `${view.host} invited you`,
        <>
          <p className="tag">
            A game of Gursha Fight: <b>{VARIANT_INFO[view.variant].name}</b>. {VARIANT_INFO[view.variant].blurb}
            <br />
            You’ll be on the right.
          </p>
          <NameField name={name} onChange={onName} />
          <button className="play" disabled={!view.online} onClick={() => session.join(name)}>
            Join
          </button>
        </>,
      );
    case 'full':
      return page('This room is full', <p className="tag">Two people are already at this mesob.</p>);
    case 'gone':
      return page('This link has expired', <p className="tag">Ask your friend for a new one, or start your own.</p>);
    case 'left':
      return page('Your friend left', <p className="tag">The room is closed.</p>);
    case 'elsewhere':
      return page('Opened somewhere else', <p className="tag">This seat is now being played in another tab.</p>);
    case 'busy':
      return page('The server is busy', <p className="tag">Try again in a minute.</p>);
    case 'seated':
      return view.seat === 0 ? (
        page('Invite a friend', <Invite code={view.code!} variant={view.variant} joined={!!room?.seated[1]} onPractise={() => setPractising(true)} />)
      ) : (
        page('Waiting for your friend to come back', <p className="tag">The game starts as soon as {room?.names[0]} is here.</p>)
      );
  }
}

function Invite({ code, variant, joined, onPractise }: { code: string; variant: VariantId; joined: boolean; onPractise: () => void }) {
  const [status, setStatus] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const link = roomLink(code);
  const text = `Play Gursha Fight with me (${VARIANT_INFO[variant].name})`;
  return (
    <>
      <p className="tag">{VARIANT_INFO[variant].name} game. Send this link:</p>
      <p className="link">{link}</p>
      <div className="seg">
        {typeof navigator.share === 'function' ? (
          // a cancelled share sheet rejects: nothing to do
          <button onClick={() => void navigator.share({ title: 'Gursha Fight', text, url: link }).catch(() => {})}>Share</button>
        ) : null}
        <button onClick={async () => setStatus((await copyText(link, box.current!)) ? 'Link copied' : 'Copy it from the box below')}>Copy link</button>
      </div>
      <div ref={box} className="copybox" />
      <p className="blurb" aria-live="polite">
        {status || (joined ? 'Your friend joined, getting ready…' : 'Waiting for your friend…')}
      </p>
      <button onClick={onPractise}>Play the computer while you wait</button>
    </>
  );
}
