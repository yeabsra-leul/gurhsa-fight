import { RULES, freshPlayer, type PlayerState } from '@gursha/core';
import { useEffect, useRef } from 'react';
import { drawScene, viewOf, type PlayerView } from './port';

/**
 * /art: the prototype (left, its own code frozen at a state, in an iframe) and the port (right), fed the
 * SAME core state. They should be pixel-identical.
 */
const mk = (o: Partial<PlayerState>): PlayerState => ({ ...freshPlayer(RULES), ...o });
const s = (sec: number) => Math.round(sec * 60);

interface Case {
  id: string;
  title: string;
  players: [PlayerState, PlayerState];
  say?: [string, string];
  time: number;
}

const CASES: Case[] = [
  { id: 'rest', title: 'Rest', players: [mk({ y: 270 }), mk({ y: 290 })], time: 0.4 },
  { id: 'small-charge', title: 'Small charge (0.3 s)', players: [mk({ y: 250, charge: s(0.3) }), mk({ y: 300 })], time: 0.4 },
  { id: 'full-charge', title: 'Full charge (1.6 s)', players: [mk({ y: 230, charge: s(1.6) }), mk({ y: 280 })], time: 0.4 },
  { id: 'reaching', title: 'Reaching (travel 0.5, size 0.6)', players: [mk({ y: 260, arm: 'out', travel: 0.5, size: 0.6 }), mk({ y: 300 })], time: 0.4 },
  { id: 'arriving', title: 'Arriving at the mouth (travel 1, size 1)', players: [mk({ y: 280, arm: 'out', travel: 1, size: 1 }), mk({ y: 262 })], time: 0.4 },
  { id: 'open-hand', title: 'Open hand (arm coming back)', players: [mk({ y: 280, arm: 'back', travel: 0.6, size: 0.7 }), mk({ y: 270 })], time: 0.4 },
  { id: 'chewing', title: 'Chewing (0.5 s left)', players: [mk({ y: 300, arm: 'back', travel: 0.3, size: 1 }), mk({ y: 285, chew: s(0.5), belly: 30 })], time: 0.4 },
  { id: 'messy', title: 'Messy (1.5 s left)', players: [mk({ y: 240, arm: 'back', travel: 0.4, size: 0.5 }), mk({ y: 250, mess: s(1.5), belly: 20 })], time: 0.4 },
  { id: 'full-belly', title: 'Full belly (100)', players: [mk({ y: 260, belly: 70 }), mk({ y: 270, belly: 100 })], say: ['', 'ጠገብኩ!'], time: 0.4 },
];

const toViews = (c: Case): [PlayerView, PlayerView] => [viewOf(c.players[0], 0, c.say?.[0]), viewOf(c.players[1], 1, c.say?.[1])];

function Port({ c }: { c: Case }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    cv.width = 1040;
    cv.height = 1200;
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const draw = () => {
      ctx.clearRect(0, 0, 520, 600);
      drawScene(ctx, toViews(c), { time: c.time });
    };
    draw();
    void document.fonts?.load('900 30px "Noto Sans Ethiopic"').then(draw);
  }, [c]);
  return <canvas ref={ref} style={{ width: 520, height: 600, display: 'block' }} />;
}

export function ArtSheet() {
  return (
    <div id="port" style={{ background: '#2b1210', color: '#fff6df', font: '700 15px Nunito, system-ui, sans-serif', padding: 12, width: 1100 }}>
      <h1 style={{ font: '400 30px "Lilita One", sans-serif', margin: '0 0 4px' }}>Art port: prototype (left) vs port (right)</h1>
      <p style={{ margin: '0 0 12px' }}>Same core state in both. The left is reference/prototype-v2.html's own code frozen at that state; the right is src/art/port.ts.</p>
      {CASES.map((c) => (
        <section key={c.id} id={`pair-${c.id}`} style={{ marginBottom: 14 }}>
          <div style={{ margin: '0 0 4px' }}>{c.title}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <iframe
              title={`prototype ${c.id}`}
              src={`/proto-harness.html?s=${encodeURIComponent(JSON.stringify({ P: toViews(c), time: c.time }))}`}
              width={520}
              height={600}
              style={{ border: 0 }}
            />
            <Port c={c} />
          </div>
        </section>
      ))}
    </div>
  );
}
