// Dev-only: what happened in each human match, kept in localStorage and read by /stats.
import type { GameEvent, VariantId } from '@gursha/core';
import type { Level } from '@gursha/ai';

export const STATS_KEY = 'gursha.stats.v1';

export interface SideStats {
  /** Size (0..1) of every gursha thrown, in order. */
  sizes: number[];
  hit: number;
  messy: number;
  miss: number;
  /** A clash counts once for each side. A throw still in the air when the round ends has no outcome. */
  clash: number;
}

export interface MatchRecord {
  id: string;
  at: string;
  variant: VariantId;
  /** null online: there is no computer. */
  difficulty: Level | null;
  /** Set for online matches: `human` is this browser's player, `computer` the friend. */
  online?: { pingMs: number | null };
  /** null: left before anyone won. */
  winner: 'human' | 'computer' | null;
  /** Playing time of each finished round, seconds (countdowns not included). */
  rounds: number[];
  human: SideStats;
  computer: SideStats;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(): Store | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadRecords(storage: Store | undefined = safeStorage()): MatchRecord[] {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(STATS_KEY) ?? '[]');
    return Array.isArray(raw) ? (raw as MatchRecord[]) : [];
  } catch {
    return [];
  }
}

/** Adds the record, or replaces the one with the same id (a match is saved after every round). */
export function saveRecord(record: MatchRecord, storage: Store | undefined = safeStorage()): void {
  try {
    const all = loadRecords(storage);
    const i = all.findIndex((r) => r.id === record.id);
    if (i < 0) all.push(record);
    else all[i] = record;
    storage?.setItem(STATS_KEY, JSON.stringify(all));
  } catch {
    // private mode or full: stats are not worth failing for
  }
}

const emptySide = (): SideStats => ({ sizes: [], hit: 0, messy: 0, miss: 0, clash: 0 });

/** Builds one match's record from core events. The human is player 0. */
export class MatchRecorder {
  readonly record: MatchRecord;
  private goTick: number | null = null;
  private readonly me: 0 | 1;

  constructor(
    { me = 0, online = false, ...meta }: { variant: VariantId; difficulty: Level | null; me?: 0 | 1; online?: boolean },
    private readonly save: (r: MatchRecord) => void = saveRecord,
  ) {
    const at = new Date().toISOString();
    this.me = me;
    this.record = { id: `${at}-${Math.random().toString(36).slice(2, 8)}`, at, ...meta, winner: null, rounds: [], human: emptySide(), computer: emptySide() };
    if (online) this.record.online = { pingMs: null };
  }

  /** The match was decided (`winner` is a seat). */
  finish(winner: 0 | 1): void {
    this.record.winner = winner === this.me ? 'human' : 'computer';
    this.flush();
  }

  handle(events: readonly GameEvent[]): void {
    const rec = this.record;
    const side = (i: 0 | 1) => (i === this.me ? rec.human : rec.computer);
    for (const e of events) {
      switch (e.type) {
        case 'go':
          this.goTick = e.tick;
          break;
        case 'throw':
          side(e.player).sizes.push(Math.round(e.size * 100) / 100);
          break;
        case 'hit':
        case 'messy':
        case 'miss':
          side(e.from)[e.type]++;
          break;
        case 'clash':
          rec.human.clash++;
          rec.computer.clash++;
          break;
        case 'roundWon':
        case 'roundReplay':
          // unknown if we joined in the middle of the round
          if (this.goTick !== null) rec.rounds.push(Math.round((e.tick - this.goTick) / 6) / 10);
          this.goTick = null;
          if (e.type === 'roundWon' && e.matchWon) this.finish(e.winner);
          else this.flush();
          break;
        default:
          break;
      }
    }
  }

  /** Saves what there is so far; a match where nothing happened is not recorded. */
  flush(): void {
    const r = this.record;
    if (r.rounds.length || r.human.sizes.length || r.computer.sizes.length) this.save(r);
  }
}

export interface Totals {
  matches: number;
  humanWins: number;
  computerWins: number;
  unfinished: number;
  rounds: number[];
  human: SideStats;
  computer: SideStats;
}

export function totals(records: readonly MatchRecord[]): Totals {
  const t: Totals = { matches: records.length, humanWins: 0, computerWins: 0, unfinished: 0, rounds: [], human: emptySide(), computer: emptySide() };
  for (const r of records) {
    if (r.winner === 'human') t.humanWins++;
    else if (r.winner === 'computer') t.computerWins++;
    else t.unfinished++;
    t.rounds.push(...r.rounds);
    for (const who of ['human', 'computer'] as const) {
      t[who].sizes.push(...r[who].sizes);
      for (const k of ['hit', 'messy', 'miss', 'clash'] as const) t[who][k] += r[who][k];
    }
  }
  return t;
}
