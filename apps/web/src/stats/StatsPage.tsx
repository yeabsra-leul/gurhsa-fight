// Dev-only page at /stats. Deliberately plain, and does not load the game's stylesheet (it locks scrolling).
import { useState, type CSSProperties } from 'react';
import { LEVELS, LEVEL_INFO, VARIANT_IDS, VARIANT_INFO } from '../game/prefs';
import { loadRecords, totals, type MatchRecord, type Totals } from './record';

const cell: CSSProperties = { border: '1px solid #999', padding: '4px 10px', textAlign: 'right' };
const head: CSSProperties = { ...cell, textAlign: 'left' };

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '–');
const mean = (a: number[], digits: number) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(digits) : '–');

function Table({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return (
    <table style={{ borderCollapse: 'collapse', margin: '8px 0 16px' }}>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c} style={head}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, ...values]) => (
          <tr key={label}>
            <th style={head}>{label}</th>
            {values.map((v, i) => (
              <td key={i} style={cell}>{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Section({ title, t }: { title: string; t: Totals }) {
  const sides = [t.human, t.computer];
  const row = (label: string, f: (s: Totals['human']) => string | number) => [label, ...sides.map(f)];
  return (
    <section>
      <h2>{title}</h2>
      <p>
        {t.matches} matches: you {t.humanWins}, computer {t.computerWins}, unfinished {t.unfinished}. {t.rounds.length} rounds
        {t.rounds.length ? `, mean ${mean(t.rounds, 1)} s (shortest ${Math.min(...t.rounds)} s, longest ${Math.max(...t.rounds)} s)` : ''}.
      </p>
      <Table
        columns={['Per throw', 'You', 'Computer']}
        rows={[
          row('Throws', (s) => s.sizes.length),
          row('Hit', (s) => pct(s.hit, s.sizes.length)),
          row('Messy', (s) => pct(s.messy, s.sizes.length)),
          row('Miss', (s) => pct(s.miss, s.sizes.length)),
          row('Clash', (s) => pct(s.clash, s.sizes.length)),
          row('Mean size', (s) => mean(s.sizes, 2)),
          row('Small (<0.4)', (s) => pct(s.sizes.filter((x) => x < 0.4).length, s.sizes.length)),
          row('Medium', (s) => pct(s.sizes.filter((x) => x >= 0.4 && x <= 0.7).length, s.sizes.length)),
          row('Large (>0.7)', (s) => pct(s.sizes.filter((x) => x > 0.7).length, s.sizes.length)),
        ]}
      />
    </section>
  );
}

/** Puts text on the clipboard. The async API needs https or localhost, so a phone on the LAN uses the old way. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function StatsPage() {
  const [records] = useState<MatchRecord[]>(() => loadRecords());
  const [status, setStatus] = useState('');
  const groups = VARIANT_IDS.flatMap((v) =>
    LEVELS.map((l) => ({ label: `${VARIANT_INFO[v].name} · ${LEVEL_INFO[l]}`, t: totals(records.filter((r) => r.variant === v && r.difficulty === l)) })),
  ).filter((g) => g.t.matches > 0);
  return (
    <main style={{ font: '15px/1.4 system-ui, sans-serif', padding: 16, maxWidth: 720 }}>
      <h1>Gursha Fight stats (this browser)</h1>
      <button
        style={{ font: 'inherit', padding: '8px 20px' }}
        onClick={async () => setStatus((await copy(JSON.stringify({ totals: totals(records), matches: records }))) ? 'Copied' : 'Copy failed')}
      >
        Copy
      </button>{' '}
      <span aria-live="polite">{status}</span>
      {records.length === 0 ? (
        <p>No matches recorded yet.</p>
      ) : (
        <>
          <Table columns={['Game', 'Matches', 'You won', 'Computer won', 'Unfinished']} rows={groups.map((g) => [g.label, g.t.matches, g.t.humanWins, g.t.computerWins, g.t.unfinished])} />
          <Section title="All matches" t={totals(records)} />
          {LEVELS.filter((l) => records.some((r) => r.difficulty === l)).map((l) => (
            <Section key={l} title={`Against ${LEVEL_INFO[l]}`} t={totals(records.filter((r) => r.difficulty === l))} />
          ))}
        </>
      )}
    </main>
  );
}
