import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtSheet } from './art/ArtSheet';

const isArt = location.pathname.replace(/\/$/, '') === '/art';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isArt ? <ArtSheet /> : <p style={{ color: '#fff6df', padding: 24 }}>Game coming in step 4. Art sheet: /art</p>}</StrictMode>,
);
