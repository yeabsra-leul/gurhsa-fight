// Dev-only page at /stats. Deliberately plain, and does not load the game's stylesheet (it locks scrolling).
import { useRef, useState, type CSSProperties } from 'react';
import { copyText } from '../shared/copy';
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

function Section({ title, t, them = 'Computer' }: { title: string; t: Totals; them?: string }) {
  const sides = [t.human, t.computer];
  const row = (label: string, f: (s: Totals['human']) => string | number) => [label, ...sides.map(f)];
  return (
    <section>
      <h2>{title}</h2>
      <p>
        {t.matches} matches: you {t.humanWins}, {them.toLowerCase()} {t.computerWins}, unfinished {t.unfinished}. {t.rounds.length} rounds
        {t.rounds.length ? `, mean ${mean(t.rounds, 1)} s (shortest ${Math.min(...t.rounds)} s, longest ${Math.max(...t.rounds)} s)` : ''}.
      </p>
      <Table
        columns={['Per throw', 'You', them]}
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

export function StatsPage() {
  const [records] = useState<MatchRecord[]>(() => loadRecords());
  const [status, setStatus] = useState('');
  const copyBox = useRef<HTMLDivElement>(null);
  const solo = records.filter((r) => !r.online);
  const online = records.filter((r) => r.online);
  const pings = online.flatMap((r) => (r.online?.pingMs == null ? [] : [r.online.pingMs]));
  const groups = VARIANT_IDS.flatMap((v) =>
    LEVELS.map((l) => ({ label: `${VARIANT_INFO[v].name} · ${LEVEL_INFO[l]}`, t: totals(solo.filter((r) => r.variant === v && r.difficulty === l)) })),
  ).filter((g) => g.t.matches > 0);
  return (
    <main style={{ font: '15px/1.4 system-ui, sans-serif', padding: 16, maxWidth: 720 }}>
      <h1>Gursha Fight stats (this browser)</h1>
      <button
        style={{ font: 'inherit', padding: '8px 20px' }}
        onClick={async () => {
          const ok = await copyText(JSON.stringify({ totals: totals(solo), onlineTotals: totals(online), matches: records }), copyBox.current!);
          setStatus(ok ? 'Copied' : 'Could not copy: select the text below and copy it');
        }}
      >
        Copy
      </button>{' '}
      <span aria-live="polite">{status}</span>
      <div ref={copyBox} />
      {records.length === 0 ? (
        <p>No matches recorded yet.</p>
      ) : (
        <>
          {solo.length ? (
            <>
              <Table columns={['Game', 'Matches', 'You won', 'Computer won', 'Unfinished']} rows={groups.map((g) => [g.label, g.t.matches, g.t.humanWins, g.t.computerWins, g.t.unfinished])} />
              <Section title="Against the computer" t={totals(solo)} />
              {LEVELS.filter((l) => solo.some((r) => r.difficulty === l)).map((l) => (
                <Section key={l} title={`Against ${LEVEL_INFO[l]}`} t={totals(solo.filter((r) => r.difficulty === l))} />
              ))}
            </>
          ) : null}
          {online.length ? (
            <>
              <Section title="Online" t={totals(online)} them="Friend" />
              <Table
                columns={['Online match', 'Game', 'Winner', 'Average delay']}
                rows={online.map((r) => [new Date(r.at).toLocaleString(), VARIANT_INFO[r.variant]?.name ?? r.variant, r.winner === 'human' ? 'You' : r.winner ? 'Friend' : 'Unfinished', r.online?.pingMs == null ? '–' : `${r.online.pingMs} ms`])}
              />
              <p>Average delay over all online matches: {pings.length ? `${mean(pings, 0)} ms round trip` : '–'}.</p>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
