// How long after a small gursha appears on screen can you still get out of its way, at a given delay?
// Real server, real sockets, the same DelayLine as the client's dev controls. Run: npm run dodge -w @gursha/server
import { CONFIG, RULES, deriveRules, type GameEvent } from '@gursha/core';
import { DelayLine, type ClientToServer, type ServerToClient, type Snapshot } from '@gursha/protocol';
import { io, type Socket } from 'socket.io-client';
import { createGameServer } from '../src/server';

const DELAYS = [0, 80, 150, 250];
const RUNS = 3;
const server = await createGameServer({ port: 0, host: '127.0.0.1', createsPerMinute: 1000, rulesFor: () => deriveRules({ ...CONFIG, countdownSeconds: 2 }) });
const connect = () => io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false }) as Socket<ServerToClient, ClientToServer>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The attacker taps once (the smallest gursha). The defender starts moving `wait` ms after first seeing it. */
async function trial(rtt: number, wait: number): Promise<{ dodged: boolean; seenAt: number; windup: number }> {
  const host = connect();
  const guest = connect();
  const up = new DelayLine(rtt / 2);
  const down = new DelayLine(rtt / 2);
  // the server measures pings from these, so the defender's answers are as late as everything else
  host.on('probe', (ack) => ack());
  guest.on('probe', (ack) => down.run(() => up.run(ack)));
  let windup = 0;
  const made = await host.emitWithAck('create', { variant: 'classic' });
  if (!made.ok) throw new Error(made.error);
  await guest.emitWithAck('join', { code: made.code });

  let threwAt = 0;
  let seenAt = 0;
  let moving = false;
  let playing = false;
  guest.on('snap', (snap: Snapshot) =>
    down.run(() => {
      if (snap.s.phase === 'playing') playing = true;
      windup = snap.windup;
      if (!seenAt && snap.s.players[0].arm !== 'idle') {
        seenAt = performance.now();
        setTimeout(() => (moving = true), wait);
      }
    }),
  );
  const result = new Promise<boolean>((resolve) =>
    host.on('snap', (snap) => {
      for (const e of snap.events as GameEvent[]) {
        if (e.type === 'throw') threwAt = performance.now();
        if (e.type === 'hit') resolve(false);
        if (e.type === 'miss' || e.type === 'messy') resolve(true);
      }
    }),
  );
  let seq = 0;
  const send = setInterval(() => {
    // the input is what the player is doing now; only its delivery is late
    const msg = { seq: seq++, move: moving ? 1 : 0, targetY: null, hold: false };
    up.run(() => guest.emit('input', msg));
  }, 1000 / 60);
  while (!playing) await sleep(5);
  host.emit('input', { seq: 0, move: 0, targetY: null, hold: true });
  await sleep(20);
  host.emit('input', { seq: 1, move: 0, targetY: null, hold: false });

  const dodged = await result;
  clearInterval(send);
  host.disconnect();
  guest.emit('leave');
  await sleep(30);
  guest.disconnect();
  return { dodged, seenAt: seenAt - threwAt, windup };
}

const size = Math.max(RULES.minSize, RULES.minChargeTicks / RULES.chargeFullTicks);
const flight = ((RULES.windupTicks + RULES.outTicks(size)) * 1000) / 60;
console.log(`Small gursha (size ${size.toFixed(2)}): ${Math.round(flight)} ms from throw to mouth with the basic 200 ms wind-up.\n`);
console.log('added round trip | wind-up | arm appears after | time left to start dodging');
for (const rtt of DELAYS) {
  const limits: number[] = [];
  const seen: number[] = [];
  const windups: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    let lo = -1;
    let hi = 700;
    while (hi - lo > 8) {
      const mid = Math.round((lo + hi) / 2);
      const t = await trial(rtt, mid);
      seen.push(t.seenAt);
      windups.push(t.windup);
      if (t.dodged) lo = mid;
      else hi = mid;
    }
    limits.push(Math.max(0, lo));
  }
  const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
  const windup = Math.round((median(windups) * 1000) / 60);
  console.log(`${String(rtt).padStart(13)} ms | ${String(windup).padStart(4)} ms | ${String(Math.round(median(seen))).padStart(14)} ms | ${String(median(limits)).padStart(4)} ms  (runs: ${limits.join(', ')})`);
}
await server.close();
