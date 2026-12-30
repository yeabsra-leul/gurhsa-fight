// Computer-vs-computer matches, per variant. Prints win rates, round length, hit/miss/clash rates and throw sizes.
// Usage: npm run matches -w @gursha/ai -- [matches=1000] [strong=hard] [weak=easy] [variant|all]
import { VARIANT_IDS, createInitialState, rulesForVariant, step, type GameEvent, type PlayerInput, type VariantId } from '@gursha/core';
import { Bot, type Level } from '../src';

const [nArg, strongArg, weakArg, variantArg] = process.argv.slice(2);
const N = Number(nArg ?? 1000);
const strong = (strongArg ?? 'hard') as Level;
const weak = (weakArg ?? 'easy') as Level;
const variants: VariantId[] = !variantArg || variantArg === 'all' ? VARIANT_IDS : [variantArg as VariantId];
const MAX_TICKS = 60 * 60 * 10;

interface Stats {
  strongWins: number;
  weakWins: number;
  unfinished: number;
  rounds: number;
  roundTicks: number;
  matchTicks: number;
  throws: number;
  hit: number;
  messy: number;
  miss: number;
  clash: number;
  overcharge: number;
  sizeSum: number;
  small: number;
  mid: number;
  large: number;
  replays: number;
  /** Per side: [strong, weak]. */
  side: { throws: number; hit: number; messy: number; miss: number; spill: number; size: number }[];
}

function play(variant: VariantId, n: number, st: Stats): void {
  const rules = rulesForVariant(variant);
  const strongSeat = (n % 2) as 0 | 1; // swap seats so neither side is favoured
  const bots = [new Bot(strongSeat === 0 ? strong : weak, n * 2 + 1, 0, rules), new Bot(strongSeat === 1 ? strong : weak, n * 2 + 2, 1, rules)];
  let s = createInitialState(1000 + n, rules);
  let playingTicks = 0;
  for (let t = 0; t < MAX_TICKS && s.phase !== 'matchOver'; t++) {
    const inputs: [PlayerInput, PlayerInput] = [bots[0]!.act(s), bots[1]!.act(s)];
    const r = step(s, inputs, rules);
    if (s.phase === 'playing') playingTicks++;
    s = r.state;
    for (const e of r.events as GameEvent[]) {
      switch (e.type) {
        case 'throw':
          st.side[e.player === strongSeat ? 0 : 1]!.throws++;
          st.side[e.player === strongSeat ? 0 : 1]!.size += e.size;
          st.throws++;
          st.sizeSum += e.size;
          if (e.size < 0.4) st.small++;
          else if (e.size > 0.7) st.large++;
          else st.mid++;
          break;
        case 'hit': st.hit++; st.side[e.from === strongSeat ? 0 : 1]!.hit++; break;
        case 'messy': st.messy++; st.side[e.from === strongSeat ? 0 : 1]!.messy++; break;
        case 'miss': st.miss++; st.side[e.from === strongSeat ? 0 : 1]!.miss++; break;
        case 'clash': st.clash++; break;
        case 'overcharge': st.overcharge++; st.side[e.player === strongSeat ? 0 : 1]!.spill++; break;
        case 'roundWon': st.rounds++; st.roundTicks += playingTicks; playingTicks = 0; break;
        case 'roundReplay': st.replays++; st.rounds++; st.roundTicks += playingTicks; playingTicks = 0; break;
        default: break;
      }
    }
  }
  st.matchTicks += s.tick;
  if (s.phase !== 'matchOver') st.unfinished++;
  else if (s.matchWinner === strongSeat) st.strongWins++;
  else st.weakWins++;
}

const pct = (a: number, b: number) => ((100 * a) / Math.max(1, b)).toFixed(1) + '%';
console.log(`${N} matches per variant, ${strong} vs ${weak} (seats alternate)\n`);
let allOk = true;
for (const v of variants) {
  const st: Stats = { strongWins: 0, weakWins: 0, unfinished: 0, rounds: 0, roundTicks: 0, matchTicks: 0, throws: 0, hit: 0, messy: 0, miss: 0, clash: 0, overcharge: 0, sizeSum: 0, small: 0, mid: 0, large: 0, replays: 0, side: [0, 1].map(() => ({ throws: 0, hit: 0, messy: 0, miss: 0, spill: 0, size: 0 })) };
  const t0 = Date.now();
  for (let n = 0; n < N; n++) play(v, n, st);
  const rules = rulesForVariant(v);
  const win = (100 * st.strongWins) / N;
  // Targets: hard beats easy at least 85%. Hard beats medium 65-80% in classic, more than half elsewhere.
  const [ok, target] =
    strong === 'hard' && weak === 'medium'
      ? v === 'classic'
        ? [win >= 65 && win <= 80, '65-80%']
        : [win > 50, 'over 50%']
      : [win >= 85, 'at least 85%'];
  if (!ok) allOk = false;
  console.log(`== ${v} (bellyMax ${rules.bellyMax}) — ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`  ${strong} wins ${win.toFixed(1)}%  ${weak} wins ${((100 * st.weakWins) / N).toFixed(1)}%  unfinished ${st.unfinished}  ${ok ? 'OK' : 'MISSES'} (target ${target})`);
  console.log(`  round length ${(st.roundTicks / Math.max(1, st.rounds) / 60).toFixed(1)} s over ${st.rounds} rounds (${st.replays} replays); match ${(st.matchTicks / N / 60).toFixed(0)} s incl. countdowns`);
  console.log(`  per throw (${st.throws}): hit ${pct(st.hit, st.throws)}  messy ${pct(st.messy, st.throws)}  miss ${pct(st.miss, st.throws)}  clash ${pct(st.clash * 2, st.throws)}  spills ${st.overcharge}`);
  for (const [k, name] of [[0, strong], [1, weak]] as const) {
    const q = st.side[k]!;
    console.log(`    ${name.padEnd(6)} throws ${String(q.throws).padStart(6)}  hit ${pct(q.hit, q.throws)}  messy ${pct(q.messy, q.throws)}  miss ${pct(q.miss, q.throws)}  spills ${q.spill}  mean size ${(q.size / Math.max(1, q.throws)).toFixed(2)}`);
  }
  console.log(`  throw size: mean ${(st.sizeSum / Math.max(1, st.throws)).toFixed(2)}  small(<.4) ${pct(st.small, st.throws)}  medium ${pct(st.mid, st.throws)}  large(>.7) ${pct(st.large, st.throws)}\n`);
}
if (!allOk) process.exitCode = 1;
