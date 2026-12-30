import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';

// The game's stylesheet locks scrolling; keep it out of the /art page by loading the game on demand.
const App = lazy(() => import('./game/App').then((m) => ({ default: m.App })));
const path = location.pathname.replace(/\/$/, '');
// /art is for development only, /stats too unless the build asks for it
const Art = import.meta.env.DEV && path === '/art' ? lazy(() => import('./art/ArtSheet').then((m) => ({ default: m.ArtSheet }))) : null;
const Stats = __TOOLS__ && path === '/stats' ? lazy(() => import('./stats/StatsPage').then((m) => ({ default: m.StatsPage }))) : null;

createRoot(document.getElementById('root')!).render(
  <StrictMode><Suspense fallback={null}>{Art ? <Art /> : Stats ? <Stats /> : <App />}</Suspense></StrictMode>,
);
