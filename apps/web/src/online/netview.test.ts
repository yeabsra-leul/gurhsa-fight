import { RULES, createInitialState, step, type GameState, type PlayerInput } from '@gursha/core';
import { describe, expect, it } from 'vitest';
import { ServerClock, compose } from './netview';
import { Predictor } from './predict';

const IDLE: PlayerInput = { move: 0, targetY: null, hold: false };
const playing = (): GameState => {
  const s = createInitialState(1);
  s.phase = 'playing';
  return s;
};

describe('prediction', () => {
  it('moves at once, stays put when the late server agrees, and ends where the server does', () => {
    const lag = 9; // ticks each way
    let server = playing();
    const p = new Predictor(RULES);
    p.server(server.players[0], -1, true);
    const up: { seq: number; input: PlayerInput }[] = [];
    const down: { s: GameState; ack: number }[] = [];
    let ack = -1;
    let used = IDLE;
    for (let t = 0; t < 120; t++) {
      const input = { move: t < 20 ? 1 : 0, targetY: null, hold: t >= 30 && t < 60 };
      p.input(t, input);
      if (t === 0) expect(p.view(1)!.y).toBeGreaterThan(RULES.startY);
      up.push({ seq: t, input });
      if (up.length > lag) {
        const next = up.shift()!;
        used = next.input;
        ack = next.seq;
      }
      server = step(server, [used, IDLE]).state;
      down.push({ s: server, ack });
      if (down.length > lag) {
        const d = down.shift()!;
        p.server(d.s.players[0], d.ack, true);
        expect(Math.abs(p.offset)).toBeLessThan(0.001);
      }
    }
    expect(p.view(1)!.y).toBeCloseTo(server.players[0].y);
  });

  it('smooths a small correction and takes a big one at once', () => {
    const p = new Predictor(RULES);
    const s = playing().players[0];
    p.server(s, -1, true);
    p.server({ ...s, y: s.y + 20 }, -1, true);
    expect(p.view(1)!.y).toBeCloseTo(s.y);
    p.update(400);
    expect(p.view(1)!.y).toBeCloseTo(s.y + 20, 0);
    p.server({ ...s, y: s.y - 90 }, -1, true);
    expect(p.view(1)!.y).toBeCloseTo(s.y - 90);
  });
});

describe('what is drawn', () => {
  const flying = (tick: number, armT: number): GameState => {
    const s = playing();
    s.tick = tick;
    Object.assign(s.players[1], { arm: 'out', size: 0.15, armT, armDur: 23, travel: armT / 23 });
    return s;
  };

  it('the clock takes the least delayed snapshot and adds half the round trip', () => {
    const c = new ServerClock(10);
    c.add(100, 1000);
    c.add(102, 1080); // 60 ms late
    expect(c.arrival(1100)).toBeCloseTo(110);
    expect(c.server(1100, 80)).toBeCloseTo(114);
  });

  it("the opponent's arm is drawn at the server's time, not the snapshot's; belly stays the server's", () => {
    const s = flying(50, 5);
    s.players[0].belly = 12;
    const shown = compose({ history: [s], seat: 0, own: null, serverTick: 58, arrivalTick: 50, rules: RULES });
    expect(shown.players[1].travel).toBeCloseTo(13 / 23);
    expect(shown.players[0].belly).toBe(12);
    const late = compose({ history: [s], seat: 0, own: null, serverTick: 500, arrivalTick: 50, rules: RULES });
    expect([late.players[1].arm, late.players[1].travel]).toEqual(['out', 1]);
  });

  it("the opponent's movement is interpolated a little behind", () => {
    const a = playing();
    const b = playing();
    a.tick = 10;
    b.tick = 12;
    a.players[1].y = 200;
    b.players[1].y = 214;
    expect(compose({ history: [a, b], seat: 0, own: null, serverTick: 14, arrivalTick: 14, rules: RULES }).players[1].y).toBeCloseTo(207);
  });

  it('a throw not yet heard of by the server shows as held at the hand', () => {
    const s = playing();
    const own = { ...s.players[0], arm: 'out' as const, armT: 9, travel: 0.4, size: 0.5 };
    const me = compose({ history: [s], seat: 0, own, serverTick: 1, arrivalTick: 1, rules: RULES }).players[0];
    expect([me.arm, me.travel, me.size]).toEqual(['windup', 0, 0.5]);
  });
});
