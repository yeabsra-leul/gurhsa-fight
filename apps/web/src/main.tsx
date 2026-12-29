import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtSheet } from './art/ArtSheet';

// The game's stylesheet locks scrolling; keep it out of the /art page by loading the game on demand.
const Game = lazy(() => import('./game/Game').then((m) => ({ default: m.Game })));
const isArt = location.pathname.replace(/\/$/, '') === '/art';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isArt ? <ArtSheet /> : <Suspense fallback={null}><Game /></Suspense>}</StrictMode>,
);
