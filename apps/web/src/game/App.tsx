import { Suspense, lazy, useEffect, useState } from 'react';
import { Game } from './Game';
import { Home } from './Home';
import { loadPrefs, savePrefs, type Prefs } from './prefs';

// loaded only when needed: solo play has nothing to do with the server
const OnlineScreen = lazy(() => import('../online/OnlineScreen').then((m) => ({ default: m.OnlineScreen })));

type Route = { kind: 'home' } | { kind: 'solo' } | { kind: 'online'; code: string | null };

function readRoute(): Route {
  const m = /^\/r\/([^/]+)\/?$/.exec(location.pathname);
  return m ? { kind: 'online', code: m[1]!.toUpperCase() } : { kind: 'home' };
}

export function App() {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const [route, setRoute] = useState<Route>(readRoute);
  const change = (p: Prefs) => {
    setPrefs(p);
    savePrefs(p);
  };
  useEffect(() => {
    const back = () => setRoute(readRoute());
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const home = () => {
    if (location.pathname !== '/') history.pushState(null, '', '/');
    setRoute({ kind: 'home' });
  };
  if (route.kind === 'solo') return <Game key={`${prefs.difficulty}-${prefs.variant}`} difficulty={prefs.difficulty} variant={prefs.variant} onHome={home} />;
  if (route.kind === 'online')
    return (
      <Suspense fallback={null}>
        <OnlineScreen key={route.code ?? 'new'} code={route.code} variant={prefs.variant} difficulty={prefs.difficulty} onHome={home} />
      </Suspense>
    );
  return <Home prefs={prefs} onChange={change} onPlay={() => setRoute({ kind: 'solo' })} onFriend={() => setRoute({ kind: 'online', code: null })} />;
}
