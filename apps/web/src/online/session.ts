// One visit to one room: the socket, the seat token, and the latest of what the server said.
import { CONFIG, RULES, type GameEvent, type GameState, type PlayerInput, type VariantId } from '@gursha/core';
import { DEFAULT_NAMES, DelayLine, type ClientToServer, type Joined, type Reply, type RoomInfo, type Seat, type ServerToClient, type Snapshot } from '@gursha/protocol';
import { io, type Socket } from 'socket.io-client';
import { ServerClock } from './netview';

/**
 * connecting: not answered yet. invite: we opened someone's link. seated: we hold a seat (see `room`).
 * full / gone: cannot get in. left: the other player left. elsewhere: this seat was taken over.
 */
export type Status = 'connecting' | 'invite' | 'seated' | 'full' | 'gone' | 'left' | 'elsewhere' | 'busy';

export interface View {
  status: Status;
  /** Is the server reachable right now? false only after a failure, not while first connecting. */
  online: boolean;
  code: string | null;
  seat: Seat;
  variant: VariantId;
  /** Who invited us, on the invite page. */
  host: string;
  room: RoomInfo | null;
  /** The room is gone but the finished match is still on screen. */
  closed: boolean;
}

const TIMEOUT_MS = 5000;
const tokenKey = (code: string) => `gursha.room.${code}`;
const NET_KEY = 'gursha.net';
const PING_MS = 1000;
/** Snapshots kept for drawing between them: a little over half a second. */
const HISTORY = 20;

/** Dev only: extra delay to test with. `rtt` is added to the round trip; `jitter` is up to that much more, each way. */
export interface Net {
  rtt: number;
  jitter: number;
}

function loadNet(): Net {
  if (!import.meta.env.DEV) return { rtt: 0, jitter: 0 };
  try {
    const n = JSON.parse(sessionStorage.getItem(NET_KEY) ?? 'null') as Net | null;
    return { rtt: Number(n?.rtt) || 0, jitter: Number(n?.jitter) || 0 };
  } catch {
    return { rtt: 0, jitter: 0 };
  }
}

export class OnlineSession {
  view: View;
  /** Recent snapshots, oldest first. */
  history: GameState[] = [];
  /** The last of our inputs the server had used, as of the newest snapshot. */
  ack = -1;
  /** This round's wind-up in ticks. */
  windup: number = RULES.windupTicks;
  readonly clock = new ServerClock(1000 / CONFIG.tickRate);
  onSnapshot: ((state: GameState, events: GameEvent[], ack: number) => void) | null = null;
  net: Net = loadNet();
  /** Round trip in ms (median of the last few), or null before the first answer. */
  ping: number | null = null;
  private pings: number[] = [];
  private readonly up = new DelayLine();
  private readonly down = new DelayLine();
  private readonly pinger: ReturnType<typeof setInterval>;
  private disposed = false;
  private readonly socket: Socket<ServerToClient, ClientToServer>;
  private token: string | null = null;
  private seq = 0;
  private listeners = new Set<() => void>();
  private readonly title = document.title;

  /** `code` null: make a new room of `variant`. */
  constructor(code: string | null, variant: VariantId, private name = '', url: string = import.meta.env.VITE_SERVER_URL ?? '') {
    this.view = { status: 'connecting', online: true, code, seat: code ? 1 : 0, variant, host: DEFAULT_NAMES[0], room: null, closed: false };
    if (code) this.token = sessionStorage.getItem(tokenKey(code));
    const opts = { transports: ['websocket'], reconnectionDelayMax: 2000, timeout: TIMEOUT_MS };
    this.socket = url ? io(url, opts) : io(opts);
    this.socket.on('connect', () => {
      this.set({ online: true });
      this.sync();
    });
    this.socket.on('connect_error', () => this.set({ online: false }));
    this.socket.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') return; // we did that: hidden, or leaving
      // the server only cuts a connection when another one presents this seat's token (or floods)
      if (reason === 'io server disconnect') this.end('elsewhere');
      else this.set({ online: false });
    });
    this.setNet(this.net);
    this.pinger = setInterval(() => this.measure(), PING_MS);
    this.socket.on('room', (room) => this.later(() => this.onRoom(room)));
    this.socket.on('snap', (snap) => this.later(() => this.onSnap(snap)));
    this.socket.on('probe', (ack) => this.later(() => this.up.run(ack)));
    this.socket.on('closed', ({ reason }) => this.later(() => {
      // after the last bite there is a result to read: keep it, only the rematch is gone
      if (this.view.status === 'seated' && this.view.room?.phase === 'over') {
        this.end('seated');
        this.set({ closed: true });
      } else this.end(reason === 'left' ? 'left' : 'gone');
    }));
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  /** Everything from the server goes through the pretend network. */
  private later(f: () => void): void {
    this.down.run(() => {
      if (!this.disposed) f();
    });
  }

  setNet(net: Net): void {
    this.net = net;
    this.up.ms = this.down.ms = net.rtt / 2;
    this.up.jitterMs = this.down.jitterMs = net.jitter;
    this.pings = [];
    if (import.meta.env.DEV) sessionStorage.setItem(NET_KEY, JSON.stringify(net));
  }

  private measure(): void {
    if (!this.socket.connected) return;
    const sent = performance.now();
    this.up.run(() =>
      this.socket.emit('ping', () =>
        this.later(() => {
          this.pings.push(performance.now() - sent);
          if (this.pings.length > 5) this.pings.shift();
          this.ping = [...this.pings].sort((a, b) => a - b)[this.pings.length >> 1]!;
        }),
      ),
    );
  }

  private set(patch: Partial<View>): void {
    this.view = { ...this.view, ...patch };
    for (const f of this.listeners) f();
  }

  /** On every connection: get back into our seat, or make the room, or look at the invite. */
  private sync(): void {
    const { code, variant } = this.view;
    const request = this.socket.timeout(TIMEOUT_MS);
    if (code && this.token) {
      request.emit('rejoin', { code, token: this.token }, (err, r) => {
        if (err) return;
        if (r.ok) return this.seated(r);
        sessionStorage.removeItem(tokenKey(code));
        this.token = null;
        if (this.view.status === 'seated') this.end('gone');
        else this.sync();
      });
    } else if (code) {
      request.emit('peek', { code }, (err, r) => {
        if (err) return;
        if (r.ok) this.set({ status: 'invite', variant: r.variant, host: r.host });
        else this.refused(r);
      });
    } else {
      request.emit('create', { variant, name: this.name }, (err, r) => {
        if (err) return;
        if (r.ok) this.seated(r);
        else this.refused(r);
      });
    }
  }

  private refused(r: Extract<Reply, { ok: false }>): void {
    this.end(r.error === 'full' ? 'full' : r.error === 'busy' ? 'busy' : 'gone');
  }

  join(name: string): void {
    this.name = name;
    const { code } = this.view;
    if (!code) return;
    this.socket.timeout(TIMEOUT_MS).emit('join', { code, name }, (err, r) => {
      if (err) return;
      if (r.ok) this.seated(r);
      else this.refused(r);
    });
  }

  private seated(r: Joined): void {
    this.token = r.token;
    sessionStorage.setItem(tokenKey(r.code), r.token);
    this.set({ status: 'seated', code: r.code, seat: r.seat, variant: r.room.variant, room: r.room });
    this.measure();
    if (document.hidden) {
      this.tellHost(r.room);
      this.onVisibility();
    }
  }

  /** The host is looking elsewhere: say in the tab that the friend is here. */
  private tellHost(room: RoomInfo): void {
    if (this.view.seat === 0 && document.hidden && room.seated[1]) document.title = 'Your friend joined!';
  }

  private onRoom(room: RoomInfo): void {
    if (this.view.status !== 'seated') return;
    if (!this.view.room?.seated[1]) this.tellHost(room);
    // the server's clock stands still while the match does
    if (room.phase !== 'match') this.clock.reset();
    this.set({ room, variant: room.variant });
  }

  private onSnap({ s, events, ack, windup }: Snapshot): void {
    this.windup = windup;
    const last = this.history[this.history.length - 1];
    // a rematch counts its ticks from zero again
    if (last && s.tick < last.tick) {
      this.history = [];
      this.clock.reset();
    }
    this.history.push(s);
    if (this.history.length > HISTORY) this.history.shift();
    this.ack = ack;
    this.clock.add(s.tick, performance.now());
    this.onSnapshot?.(s, events, ack);
  }

  /** Returns the input's number, or null if it could not be sent. */
  sendInput(input: PlayerInput): number | null {
    if (!this.socket.connected) return null;
    const seq = this.seq++;
    this.up.run(() => this.socket.emit('input', { seq, ...input }));
    return seq;
  }

  rematch(): void {
    this.socket.emit('rematch');
  }

  /**
   * Before the match, a hidden page stays connected and says "not now" (the host is off sending the link).
   * In a match, hiding the page is a disconnect.
   */
  private readonly onVisibility = (): void => {
    const hidden = document.hidden;
    if (!hidden) document.title = this.title;
    const phase = this.view.status === 'seated' ? this.view.room?.phase : undefined;
    if (hidden) {
      if (phase === 'lobby') this.socket.emit('away', { away: true });
      else if (phase === 'match' || phase === 'paused' || phase === 'resuming') this.socket.disconnect();
    } else if (!this.socket.connected) {
      if (this.view.status === 'seated' || this.view.status === 'connecting') this.socket.connect();
    } else if (phase === 'lobby') this.socket.emit('away', { away: false });
  };

  private end(status: Status): void {
    if (this.view.code && status !== 'elsewhere') sessionStorage.removeItem(tokenKey(this.view.code));
    this.token = null;
    this.dispose();
    this.set({ status, online: true });
  }

  /** The player chose to go: give up the seat. */
  leave(): void {
    if (this.view.status === 'seated') {
      this.socket.emit('leave');
      if (this.view.code) sessionStorage.removeItem(tokenKey(this.view.code));
    }
    this.dispose();
  }

  /** Disconnect but keep the token, so a reload gets the seat back. */
  dispose(): void {
    this.disposed = true;
    clearInterval(this.pinger);
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.title = this.title;
    this.socket.disconnect();
  }
}
