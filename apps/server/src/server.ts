// The judge: Socket.IO wiring around the rooms, and the 60 ticks/s clock.
import { randomBytes, randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { CONFIG, isVariantId, rulesForVariant, type Rules, type VariantId } from '@gursha/core';
import { BUDGET_MS, CODE_ALPHABET, CODE_LENGTH, GRACE_MS, RESUME_MS, SNAPSHOT_EVERY, cleanName, isCode, type ClientToServer, type Joined, type Reply, type Seat, type ServerToClient } from '@gursha/protocol';
import { Server, type Socket } from 'socket.io';
import { Room, type Timing } from './room';
import { staticFiles } from './static';

export interface ServerOptions extends Partial<Timing> {
  port?: number;
  host?: string;
  /** If set, only pages from these origins may connect. */
  origins?: string[];
  /** Tests use short rules. */
  rulesFor?: (v: VariantId) => Rules;
  maxRooms?: number;
  createsPerMinute?: number;
  /** A built web app to serve from the same origin as the WebSocket. */
  staticDir?: string;
}

type GameSocket = Socket<ClientToServer, ServerToClient> & { data: { room?: Room; seat?: Seat } };

/** Token bucket per socket: a player sends 60 inputs a second, plus some slack for a bunched-up network. */
const RATE_PER_SECOND = 100;
const RATE_BURST = 240;
const DROPPED_LIMIT = 2000;
/** Rooms one address may create per minute. */
const CREATES_PER_MINUTE = 30;
const MAX_CATCH_UP = 5;
const PROBE_EVERY_MS = 500;
const PROBE_TIMEOUT_MS = 5000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export async function createGameServer(opts: ServerOptions = {}) {
  const timing: Timing = {
    graceMs: opts.graceMs ?? GRACE_MS,
    budgetMs: opts.budgetMs ?? BUDGET_MS,
    resumeMs: opts.resumeMs ?? RESUME_MS,
    lobbyGraceMs: opts.lobbyGraceMs ?? 5 * 60_000,
    lobbyMaxMs: opts.lobbyMaxMs ?? 30 * 60_000,
    overMaxMs: opts.overMaxMs ?? 10 * 60_000,
  };
  const rulesFor = opts.rulesFor ?? rulesForVariant;
  const maxRooms = opts.maxRooms ?? 1000;
  const rooms = new Map<string, Room>();
  const perMinute = opts.createsPerMinute ?? CREATES_PER_MINUTE;
  const creates = new Map<string, number[]>();
  const pending = new Map<Room, ReturnType<Room['tick']> & object>();
  const sent = new Map<Room, string>();

  const files = opts.staticDir ? staticFiles(opts.staticDir) : null;
  const http = createServer((req, res) => {
    if (req.url === '/health') res.writeHead(200).end('ok');
    else if (files) files(req, res);
    else res.writeHead(404).end();
  });
  const io = new Server<ClientToServer, ServerToClient>(http, {
    transports: ['websocket'],
    serveClient: false,
    maxHttpBufferSize: 2048,
    pingInterval: 3000,
    pingTimeout: 4000,
    allowRequest: (req, done) => done(null, !opts.origins || opts.origins.includes(req.headers.origin ?? '')),
  });

  const socketOf = (id: string | null | undefined) => (id ? (io.sockets.sockets.get(id) as GameSocket | undefined) : undefined);

  function probe(socket: GameSocket): void {
    const { room, seat } = socket.data;
    if (!room || seat === undefined) return;
    const sent = performance.now();
    socket.timeout(PROBE_TIMEOUT_MS).emit('probe', (err: unknown) => {
      // only if the socket still holds that seat
      if (!err && socket.data.room === room) room.ping(seat, performance.now() - sent);
    });
  }

  function sendRoom(room: Room, now: number): void {
    const info = room.info(now);
    // the countdown in seconds is enough: no need to send it every tick
    const key = JSON.stringify({ ...info, pauseLeftMs: Math.ceil(info.pauseLeftMs / 1000), resumeLeftMs: Math.ceil(info.resumeLeftMs / 1000) });
    if (sent.get(room) === key) return;
    sent.set(room, key);
    for (const p of room.players) socketOf(p?.conn)?.emit('room', info);
  }

  function sendSnap(room: Room, must = false): void {
    const events = pending.get(room) ?? [];
    pending.delete(room);
    if (!room.state) return;
    for (const p of room.players) {
      const s = socketOf(p?.conn);
      if (!s) continue;
      // a snapshot with nothing but positions may be skipped on a slow link; events may not
      (must || events.length ? s : s.volatile).emit('snap', { s: room.state, events, ack: p!.usedSeq, windup: room.windupTicks });
    }
  }

  function drop(room: Room): void {
    for (const p of room.players) {
      const s = socketOf(p?.conn);
      if (!s) continue;
      s.emit('closed', { reason: room.closed ?? 'expired' });
      s.data = {};
    }
    rooms.delete(room.code);
    pending.delete(room);
    sent.delete(room);
  }

  let ticks = 0;
  function tickAll(now: number): void {
    ticks++;
    for (const room of rooms.values()) {
      const before = room.phase;
      const events = room.tick(now);
      if (room.closed) {
        drop(room);
        continue;
      }
      if (events) {
        const list = pending.get(room) ?? [];
        list.push(...events);
        pending.set(room, list);
      }
      // the picture goes first, so whoever hears "over" already has the final state
      const changed = before !== room.phase;
      if (events && (ticks % SNAPSHOT_EVERY === 0 || changed)) sendSnap(room, changed);
      sendRoom(room, now);
    }
  }

  const tickMs = 1000 / CONFIG.tickRate;
  let last = performance.now();
  let acc = 0;
  const clock = setInterval(() => {
    const now = performance.now();
    acc += now - last;
    last = now;
    let n = Math.floor(acc / tickMs);
    acc -= n * tickMs;
    if (n > MAX_CATCH_UP) {
      n = MAX_CATCH_UP;
      acc = 0;
    }
    for (; n > 0; n--) tickAll(now);
  }, 4);
  const prober = setInterval(() => {
    for (const s of io.sockets.sockets.values()) probe(s as GameSocket);
  }, PROBE_EVERY_MS);

  const newCode = (): string => {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
  };

  function mayCreate(address: string): boolean {
    const now = performance.now();
    const recent = (creates.get(address) ?? []).filter((t) => now - t < 60_000);
    const ok = recent.length < perMinute && rooms.size < maxRooms;
    if (ok) recent.push(now);
    creates.set(address, recent);
    return ok;
  }

  io.on('connection', (socket: GameSocket) => {
    socket.data = {};
    let tokens = RATE_BURST;
    let filled = performance.now();
    let dropped = 0;
    socket.use((_packet, next) => {
      const now = performance.now();
      tokens = Math.min(RATE_BURST, tokens + ((now - filled) / 1000) * RATE_PER_SECOND);
      filled = now;
      if (tokens >= 1) {
        tokens -= 1;
        next();
      } else if (++dropped > DROPPED_LIMIT) socket.disconnect(true);
    });

    /** Every request with an answer: a missing callback is ignored, a bad message is refused. */
    function on<T extends object>(event: 'create' | 'peek' | 'join' | 'rejoin', handle: (msg: Record<string, unknown>) => Reply<T>): void {
      socket.on(event, ((msg: unknown, ack: unknown) => {
        if (typeof ack !== 'function') return;
        ack(isObject(msg) ? handle(msg) : { ok: false, error: 'badRequest' });
      }) as never);
    }

    function takeSeat(room: Room, seat: Seat, token: string): Reply<Joined> {
      socket.data = { room, seat };
      probe(socket);
      sent.delete(room); // everyone gets the new picture on the next tick
      return { ok: true, code: room.code, seat, token, room: room.info(performance.now()) };
    }

    const token = () => randomBytes(16).toString('hex');

    on<Joined>('create', (msg) => {
      if (socket.data.room || !isVariantId(msg.variant)) return { ok: false, error: 'badRequest' };
      if (!mayCreate(socket.handshake.address)) return { ok: false, error: 'busy' };
      const now = performance.now();
      const room = new Room(newCode(), msg.variant, rulesFor(msg.variant), timing, () => randomInt(1, 0x7fffffff), now);
      rooms.set(room.code, room);
      const t = token();
      room.seat(0, t, socket.id, now, cleanName(msg.name) ?? undefined);
      return takeSeat(room, 0, t);
    });

    on<{ variant: VariantId; host: string }>('peek', (msg) => {
      const room = isCode(msg.code) ? rooms.get(msg.code) : undefined;
      if (!room) return { ok: false, error: 'notFound' };
      if (room.players[1]) return { ok: false, error: 'full' };
      return { ok: true, variant: room.variant, host: room.info(performance.now()).names[0] };
    });

    on<Joined>('join', (msg) => {
      if (socket.data.room) return { ok: false, error: 'badRequest' };
      const room = isCode(msg.code) ? rooms.get(msg.code) : undefined;
      if (!room) return { ok: false, error: 'notFound' };
      if (room.players[1]) return { ok: false, error: 'full' };
      const t = token();
      room.seat(1, t, socket.id, performance.now(), cleanName(msg.name) ?? undefined);
      return takeSeat(room, 1, t);
    });

    on<Joined>('rejoin', (msg) => {
      if (socket.data.room) return { ok: false, error: 'badRequest' };
      const room = isCode(msg.code) ? rooms.get(msg.code) : undefined;
      const seat = room && typeof msg.token === 'string' ? room.seatOf(msg.token) : null;
      if (!room || seat === null) return { ok: false, error: 'notFound' };
      // the old connection may not have been noticed as dead yet: the token holder takes over
      const old = socketOf(room.players[seat]!.conn);
      if (old) {
        old.data = {};
        old.disconnect(true);
      }
      room.attach(seat, socket.id, performance.now());
      const reply = takeSeat(room, seat, msg.token as string);
      if (room.state) socket.emit('snap', { s: room.state, events: [], ack: -1, windup: room.windupTicks });
      return reply;
    });

    socket.on('input', (msg: unknown) => {
      const { room, seat } = socket.data;
      if (!room || seat === undefined || !isObject(msg)) return;
      const { seq, move, targetY, hold } = msg;
      if (!Number.isSafeInteger(seq) || (seq as number) < 0 || !finite(move) || !(targetY === null || finite(targetY)) || typeof hold !== 'boolean') return;
      room.input(seat, { seq: seq as number, move, targetY, hold });
    });

    socket.on('ping', (ack: unknown) => {
      if (typeof ack === 'function') ack();
    });

    socket.on('away', (msg: unknown) => {
      const { room, seat } = socket.data;
      if (room && seat !== undefined && isObject(msg) && typeof msg.away === 'boolean') room.players[seat]!.away = msg.away;
    });

    socket.on('rematch', () => {
      const { room, seat } = socket.data;
      if (!room || seat === undefined) return;
      room.rematch(seat, performance.now());
      if (room.phase === 'match') sendSnap(room, true);
    });

    socket.on('leave', () => {
      const { room, seat } = socket.data;
      if (!room || seat === undefined) return;
      socket.data = {};
      room.leave(seat);
      sent.delete(room);
      if (room.closed) {
        room.players[seat] = null;
        drop(room);
      }
    });

    socket.on('disconnect', () => {
      const { room, seat } = socket.data;
      if (room && seat !== undefined && room.players[seat]?.conn === socket.id) room.disconnect(seat, performance.now());
    });
  });

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(opts.port ?? 3001, opts.host ?? '0.0.0.0', resolve);
  });
  const address = http.address();

  return {
    port: typeof address === 'object' && address ? address.port : 0,
    rooms,
    async close(): Promise<void> {
      clearInterval(clock);
      clearInterval(prober);
      await io.close();
    },
  };
}
