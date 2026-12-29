import { useState } from 'react';
import { Game } from './Game';
import { Home } from './Home';
import { loadPrefs, savePrefs, type Prefs } from './prefs';

export function App() {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const [playing, setPlaying] = useState(false);
  const change = (p: Prefs) => {
    setPrefs(p);
    savePrefs(p);
  };
  return playing ? <Game key={`${prefs.difficulty}-${prefs.variant}`} difficulty={prefs.difficulty} variant={prefs.variant} onHome={() => setPlaying(false)} /> : <Home prefs={prefs} onChange={change} onPlay={() => setPlaying(true)} />;
}
