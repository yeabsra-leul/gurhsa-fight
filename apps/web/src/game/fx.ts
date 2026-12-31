import { RULES, type GameEvent, type GameState } from '@gursha/core';
import type { Bit, Stain } from '../art/port';
import { foodRadius, handXAt, playerX } from '../art/port';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** A gursha arriving this far below the other's mouth lands on their robe. */
const ON_ROBE = 15;
const MAX_STAINS = 8;

interface Crumb extends Bit {
  vx: number;
  vy: number;
  t: number;
}

/** Cosmetic reactions to core events, ported from the prototype: crumbs, screen shake, speech bubbles. */
export class Effects {
  private crumbs: Crumb[] = [];
  shake = 0;
  say: [string, string] = ['', ''];
  private sayT: [number, number] = [0, 0];
  stains: [Stain[], Stain[]] = [[], []];

  get bits(): Bit[] {
    return this.crumbs;
  }

  /** The bubble text to draw for player i, or '' when none is showing. */
  bubble(i: 0 | 1): string {
    return this.sayT[i] > 0 ? this.say[i] : '';
  }

  reset(): void {
    this.crumbs = [];
    this.shake = 0;
    this.say = ['', ''];
    this.sayT = [0, 0];
    this.stains = [[], []];
  }

  /**
   * What a gursha that was not eaten leaves on the robe. Low throws land square on it; a near miss at the face
   * only drips. `drop` is how far below the mouth it arrived, `fx` the event's seed.
   */
  private stain(to: 0 | 1, drop: number, size: number, near: boolean, fx: number): void {
    const low = drop > ON_ROBE;
    if (!low && !near) return;
    const list = this.stains[to];
    // under the resting arm, where it can be seen
    list.push({ dx: -20 + ((fx * 97) % 1) * 46, dy: low ? Math.min(165, 95 + drop * 0.5) : 100, r: low ? 16 + 16 * size : 8 + 5 * size, seed: fx, age: 0 });
    if (list.length > MAX_STAINS) list.shift();
  }

  private speak(i: number, text: string, seconds = 1): void {
    this.say[i] = text;
    this.sayT[i] = seconds;
  }

  private spray(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++)
      this.crumbs.push({ x, y, vx: rnd(-240, 240), vy: rnd(-330, 40), r: rnd(4, 10), t: rnd(0.5, 1), k: ['#b98a5e', '#d2381f', '#f0b429', '#4d8b31'][i % 4]! });
  }

  /** Reacts to the events of one or more ticks. `st` is the state after them; `k` the arm exponent; `W` the logical width. */
  handle(events: readonly GameEvent[], st: GameState, W: number, k: number): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'countdown':
          if (ev.n === Math.ceil(RULES.countdownTicks / RULES.tickRate)) this.reset();
          break;
        case 'throw':
          if (ev.size > 0.7) this.speak(ev.player, 'በሞቴ!', 0.9);
          break;
        case 'overcharge':
          this.speak(ev.player, 'Oops!', 1);
          this.spray(playerX(W, ev.player) + (ev.player ? -92 : 92), st.players[ev.player].y, 12);
          break;
        case 'hit':
        case 'messy':
        case 'miss': {
          const x = handXAt(W, ev.from, 1, ev.size) + (ev.from ? -1 : 1) * foodRadius(ev.size) * 1.4;
          this.spray(x, st.players[ev.from].y, ev.type === 'hit' ? 8 : ev.type === 'messy' ? 12 : 8);
          if (ev.type === 'hit') this.shake = 4 + ev.size * 8;
          else this.stain(ev.to, st.players[ev.from].y - st.players[ev.to].y, ev.size, ev.type === 'messy', ev.fx);
          break;
        }
        case 'clash': {
          const [a, b] = st.players;
          const x = (handXAt(W, 0, Math.pow(a.travel, k), a.size) + handXAt(W, 1, Math.pow(b.travel, k), b.size)) / 2;
          this.spray(x, a.y, 22);
          this.shake = 8;
          break;
        }
        case 'golden':
          this.speak(ev.player, '★ x2 ★', 0.9);
          this.spray(W / 2, st.players[ev.player].y, 14);
          break;
        case 'scold':
          this.speak(ev.player, 'እማማ!', 1.2);
          this.spray(playerX(W, ev.player), st.players[ev.player].y, 16);
          this.shake = 7;
          break;
        case 'roundWon':
          this.speak(1 - ev.winner, 'ጠገብኩ!', 99);
          break;
        case 'roundReplay':
          this.speak(0, 'ጠገብኩ!', 99);
          this.speak(1, 'ጠገብኩ!', 99);
          break;
        default:
          break;
      }
    }
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 30);
    this.sayT = [this.sayT[0] - dt, this.sayT[1] - dt];
    for (const list of this.stains) for (const s of list) s.age += dt;
    this.crumbs = this.crumbs.filter((q) => (q.t -= dt) > 0);
    for (const q of this.crumbs) {
      q.vy += 900 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
  }
}
