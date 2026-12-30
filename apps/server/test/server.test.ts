// Real Socket.IO clients against the real server. Short rules, so a match takes a second or two.
import { CONFIG, deriveRules } from '@gursha/core';
import { CODE_ALPHABET, isCode, type ClientToServer, type CloseReason, type Joined, type Reply, type RoomInfo, type ServerToClient, type Snapshot } from '@gursha/protocol';
import { io, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createGameServer, type ServerOptions } from '../src/server';

// one hit fills a belly; a round needs one gursha
const short = () => deriveRules({ ...CONFIG, countdownSeconds: 0.1, roundOverSeconds: 0.1, chargeFullSeconds: 0.2, overchargeSeconds: 1, bellyMax: 4, travelBaseSeconds: 0.1, travelSizeSeconds: 0 });

let server: Awaited<ReturnType<typeof createGameServer>>;
const clients: Client[] = [];

async function start(opts: ServerOptions = {}) {
  server = await createGameServer({ port: 0, host: '127.0.0.1', rulesFor: short, graceMs: 600, resumeMs: 100, ...opts });
}

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => unknown, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await sleep(5);
  }
}

class Client {
  readonly socket: Socket<ServerToClient, ClientToServer>;
  room: RoomInfo | null = null;
  snap: Snapshot | null = null;
  events: string[] = [];
  closed: CloseReason | null = null;
  private seq = 0;
  private loop: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.socket = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'], reconnection: false });
    this.socket.on('room', (r) => (this.room = r));
    this.socket.on('snap', (s) => {
      this.snap = s;
      this.events.push(...s.events.map((e) => e.type));
    });
    this.socket.on('closed', (c) => (this.closed = c.reason));
    clients.push(this);
  }

  ask<T = Joined>(event: 'create' | 'peek' | 'join' | 'rejoin', msg: unknown): Promise<Reply<T>> {
    return this.socket.timeout(2000).emitWithAck(event as 'join', msg as never) as Promise<Reply<T>>;
  }

  async ok(event: 'create' | 'join' | 'rejoin', msg: unknown): Promise<Joined> {
    const r = await this.ask(event, msg);
    if (!r.ok) throw new Error(`${event}: ${r.error}`);
    this.room = r.room;
    return r;
  }

  /** Sends numbered inputs at 60 a second: `feeding` charges and lets go again and again. */
  play(feeding: boolean): void {
    let t = 0;
    this.loop = setInterval(() => {
      const hold = feeding && t++ % 40 < 20;
      this.socket.emit('input', { seq: this.seq++, move: 0, targetY: null, hold });
    }, 16);
  }

  close(): void {
    if (this.loop) clearInterval(this.loop);
    this.socket.disconnect();
  }
}

async function pair() {
  const host = new Client();
  const made = await host.ok('create', { variant: 'quick' });
  const guest = new Client();
  const joined = await guest.ok('join', { code: made.code });
  return { host, guest, made, joined };
}

describe('rooms', () => {
  it('codes: 6 characters from an alphabet without look-alikes', async () => {
    await start();
    const made = await new Client().ok('create', { variant: 'classic' });
    expect(made.code).toHaveLength(6);
    expect(isCode(made.code)).toBe(true);
    expect(CODE_ALPHABET).not.toMatch(/[0O1IL2Z5S8BUV]/);
    expect(made.seat).toBe(0);
  });

  it('a whole match: the friend sees the invite, joins, both get the same result', async () => {
    await start();
    const host = new Client();
    const { code } = await host.ok('create', { variant: 'quick' });
    const guest = new Client();
    expect(await guest.ask('peek', { code })).toEqual({ ok: true, variant: 'quick' });
    expect((await guest.ok('join', { code })).seat).toBe(1);
    await until(() => host.room?.phase === 'match' && host.room.seated[1]);
    host.play(true);
    guest.play(false);
    await until(() => host.room?.phase === 'over' && guest.room?.phase === 'over' && host.snap?.s.phase === 'matchOver' && guest.snap?.s.phase === 'matchOver');
    expect(host.snap!.s.matchWinner).toBe(0);
    expect(guest.snap!.s.matchWinner).toBe(0);
    expect(host.snap!.s.wins).toEqual([2, 0]);
    expect(guest.events).toContain('hit');
    expect(guest.events.filter((e) => e === 'roundWon')).toHaveLength(2);
    expect(host.snap!.ack).toBeGreaterThan(0); // numbered inputs are acknowledged
    expect(host.room!.forfeit).toBe(false);
  }, 15_000);

  it('rematch: needs both, then plays a fresh match', async () => {
    await start();
    const { host, guest } = await pair();
    host.play(true);
    guest.play(false);
    await until(() => host.room?.phase === 'over');
    host.socket.emit('rematch');
    await until(() => guest.room?.rematch[0]);
    expect(guest.room!.phase).toBe('over');
    guest.socket.emit('rematch');
    await until(() => host.room?.phase === 'match');
    await until(() => host.snap!.s.wins[0] === 0 && host.snap!.s.phase !== 'matchOver');
    await until(() => host.room?.phase === 'over');
  }, 15_000);

  it('a third visitor is told the room is full', async () => {
    await start();
    const { made } = await pair();
    const third = new Client();
    expect(await third.ask('peek', { code: made.code })).toEqual({ ok: false, error: 'full' });
    expect(await third.ask('join', { code: made.code })).toEqual({ ok: false, error: 'full' });
    expect(await third.ask('rejoin', { code: made.code, token: 'a'.repeat(32) })).toEqual({ ok: false, error: 'notFound' });
  });

  it('a code that does not exist is an expired link', async () => {
    await start();
    const c = new Client();
    expect(await c.ask('peek', { code: 'AAAAAA' })).toEqual({ ok: false, error: 'notFound' });
    expect(await c.ask('join', { code: 'AAAAAA' })).toEqual({ ok: false, error: 'notFound' });
  });

  it('disconnect pauses the game; the token gets the seat back and it goes on', async () => {
    await start({ graceMs: 3000, rulesFor: () => deriveRules({ ...CONFIG, countdownSeconds: 0.1 }) });
    const { host, guest, made, joined } = await pair();
    await until(() => host.snap?.s.phase === 'playing');
    guest.close();
    await until(() => host.room?.phase === 'paused');
    expect(host.room!.present).toEqual([true, false]);
    expect(host.room!.pauseLeftMs).toBeGreaterThan(2000);
    await sleep(50);
    const tick = host.snap!.s.tick;
    await sleep(200);
    expect(host.snap!.s.tick).toBe(tick); // nothing moves
    const back = new Client();
    expect(await back.ask('rejoin', { code: made.code, token: 'f'.repeat(32) })).toMatchObject({ ok: false });
    expect((await back.ok('rejoin', { code: made.code, token: joined.token })).seat).toBe(1);
    await until(() => host.room?.phase === 'match' && back.snap);
    await until(() => host.snap!.s.tick > tick + 10);
  });

  it('not back in time: the one who stayed wins', async () => {
    await start({ graceMs: 200, rulesFor: () => deriveRules({ ...CONFIG, countdownSeconds: 0.1 }) });
    const { host, guest, made, joined } = await pair();
    await until(() => guest.snap?.s.phase === 'playing');
    host.close();
    await until(() => guest.room?.phase === 'over', 2000);
    expect(guest.room!.forfeit).toBe(true);
    expect(guest.snap!.s.matchWinner).toBe(1);
    // the result stays open a while: a late player can still see it, and the room is not yanked from the winner
    await sleep(50);
    expect(guest.closed).toBeNull();
    // and the room goes away soon after
    await until(() => guest.closed === 'left', 2000);
    expect(await new Client().ask('rejoin', { code: made.code, token: joined.token })).toMatchObject({ ok: false });
    expect(server.rooms.size).toBe(0);
  });

  it('after a rejoin the game counts down before it moves again', async () => {
    await start({ graceMs: 3000, resumeMs: 500, rulesFor: () => deriveRules({ ...CONFIG, countdownSeconds: 0.1 }) });
    const { host, guest, made, joined } = await pair();
    await until(() => host.snap?.s.phase === 'playing');
    guest.close();
    await until(() => host.room?.phase === 'paused');
    await sleep(50);
    const tick = host.snap!.s.tick;
    const back = new Client();
    await back.ok('rejoin', { code: made.code, token: joined.token });
    await until(() => host.room?.phase === 'resuming');
    expect(host.room!.resumeLeftMs).toBeGreaterThan(300);
    await sleep(250);
    expect(host.snap!.s.tick).toBe(tick);
    await until(() => host.room?.phase === 'match');
    await until(() => host.snap!.s.tick > tick);
  });

  it('disconnected time adds up over a match: when it is spent, the next drop forfeits sooner', async () => {
    await start({ graceMs: 600, budgetMs: 900, rulesFor: () => deriveRules({ ...CONFIG, countdownSeconds: 0.1 }) });
    const { host, guest, made, joined } = await pair();
    await until(() => host.snap?.s.phase === 'playing');
    let current = guest;
    for (let i = 0; i < 2; i++) {
      current.close();
      await sleep(350); // under the per-outage limit both times
      current = new Client();
      await current.ok('rejoin', { code: made.code, token: joined.token });
      await until(() => host.room?.phase === 'match');
    }
    current.close(); // about 200 ms of allowance left
    await until(() => host.room?.phase === 'paused');
    expect(host.room!.pauseLeftMs).toBeLessThan(250);
    await until(() => host.room?.phase === 'over', 450);
    expect(host.room!.forfeit).toBe(true);
    expect(host.snap!.s.matchWinner).toBe(0);
  });

  it('leaving ends the room and tells the other player; empty rooms are deleted', async () => {
    await start();
    const { host, guest } = await pair();
    await until(() => host.room?.phase === 'match');
    guest.socket.emit('leave');
    await until(() => host.closed === 'left');
    expect(server.rooms.size).toBe(0);

    const { host: h2, guest: g2 } = await pair();
    await until(() => h2.room?.phase === 'match');
    h2.close();
    g2.close();
    await until(() => server.rooms.size === 0, 2000);
  });

  it('a guest who leaves before the start only frees the seat', async () => {
    await start();
    const host = new Client();
    const { code } = await host.ok('create', { variant: 'classic' });
    host.socket.emit('away', { away: true });
    await sleep(50);
    const guest = new Client();
    await guest.ok('join', { code });
    guest.socket.emit('leave');
    await sleep(100);
    expect(host.closed).toBeNull();
    expect((await new Client().ok('join', { code })).seat).toBe(1);
  });

  it('a waiting room outlives a host who is off sending the link, and the match waits for them', async () => {
    await start({ graceMs: 200, lobbyGraceMs: 3000 });
    const host = new Client();
    const made = await host.ok('create', { variant: 'classic' });
    host.close();
    await sleep(400);
    const guest = new Client();
    await guest.ok('join', { code: made.code });
    await sleep(300);
    expect(guest.room).toMatchObject({ phase: 'lobby', present: [false, true] });
    const back = new Client();
    await back.ok('rejoin', { code: made.code, token: made.token });
    await until(() => guest.room?.phase === 'match');
  });

  it('a host who is only looking away is told, but the countdown waits', async () => {
    await start();
    const host = new Client();
    const { code } = await host.ok('create', { variant: 'classic' });
    host.socket.emit('away', { away: true });
    await sleep(50);
    await new Client().ok('join', { code });
    await until(() => host.room?.seated[1]);
    await sleep(100);
    expect(host.room!.phase).toBe('lobby');
    host.socket.emit('away', { away: false });
    await until(() => host.room?.phase === 'match');
  });

  it('malformed input is ignored and the server keeps going', async () => {
    await start();
    const { host, guest } = await pair();
    const raw = host.socket as unknown as { emit(e: string, ...a: unknown[]): void };
    for (const junk of [null, 5, 'x', [], {}, { seq: -1 }, { seq: 1e99, move: 0, targetY: null, hold: true }, { seq: 1, move: 'up', targetY: null, hold: true }, { seq: 2, move: 0, targetY: {}, hold: true }, { seq: 3, move: 0, targetY: null, hold: 1 }]) raw.emit('input', junk);
    for (const event of ['create', 'peek', 'join', 'rejoin', 'away', 'rematch', 'leave-not', 'snap', 'room']) {
      raw.emit(event);
      raw.emit(event, null, 'not a function');
      raw.emit(event, { code: { toString: 1 }, token: 7, variant: '__proto__' });
    }
    const stranger = new Client();
    expect(await stranger.ask('create', { variant: 'toString' })).toEqual({ ok: false, error: 'badRequest' });
    expect(await stranger.ask('join', null)).toEqual({ ok: false, error: 'badRequest' });
    // inputs from someone who is in no room
    stranger.socket.emit('input', { seq: 0, move: 0, targetY: null, hold: true });
    // results and positions are not something a client can send
    raw.emit('snap', { s: { matchWinner: 0 } });
    await until(() => guest.snap?.s.phase === 'playing');
    expect(guest.snap!.s.matchWinner).toBeNull();
    guest.play(true);
    host.play(false);
    await until(() => host.room?.phase === 'over');
    expect(host.snap!.s.matchWinner).toBe(1);
  }, 15_000);

  it('a flood is cut down and then cut off', async () => {
    await start();
    const { host, guest } = await pair();
    for (let i = 0; i < 4000; i++) host.socket.emit('input', { seq: i, move: 0, targetY: null, hold: false });
    await until(() => !host.socket.connected);
    expect(guest.socket.connected).toBe(true);
  });
});
