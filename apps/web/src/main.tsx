import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtSheet } from './art/ArtSheet';

// The game's stylesheet locks scrolling; keep it out of the /art page by loading the game on demand.
const App = lazy(() => import('./game/App').then((m) => ({ default: m.App })));
const path = location.pathname.replace(/\/$/, '');
const isArt = path === '/art';
// /stats exists in development only; a production build drops the page.
const Stats = import.meta.env.DEV && path === '/stats' ? lazy(() => import('./stats/StatsPage').then((m) => ({ default: m.StatsPage }))) : null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isArt ? <ArtSheet /> : <Suspense fallback={null}>{Stats ? <Stats /> : <App />}</Suspense>}</StrictMode>,
);
