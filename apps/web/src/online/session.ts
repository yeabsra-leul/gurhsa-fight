// One visit to one room: the socket, the seat token, and the latest of what the server said.
import type { GameEvent, GameState, PlayerInput, VariantId } from '@gursha/core';
import type { ClientToServer, Joined, Reply, RoomInfo, Seat, ServerToClient, Snapshot } from '@gursha/protocol';
import { io, type Socket } from 'socket.io-client';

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
  room: RoomInfo | null;
  /** The room is gone but the finished match is still on screen. */
  closed: boolean;
}

const TIMEOUT_MS = 5000;
const tokenKey = (code: string) => `gursha.room.${code}`;

export class OnlineSession {
  view: View;
  /** The last two snapshots, for drawing between them. */
  prev: GameState | null = null;
  cur: GameState | null = null;
  arrived = 0;
  onEvents: ((events: GameEvent[], state: GameState) => void) | null = null;
  private readonly socket: Socket<ServerToClient, ClientToServer>;
  private token: string | null = null;
  private seq = 0;
  private listeners = new Set<() => void>();
  private readonly title = document.title;

  /** `code` null: make a new room of `variant`. */
  constructor(code: string | null, variant: VariantId, url: string = import.meta.env.VITE_SERVER_URL ?? '') {
    this.view = { status: 'connecting', online: true, code, seat: code ? 1 : 0, variant, room: null, closed: false };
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
    this.socket.on('room', (room) => this.onRoom(room));
    this.socket.on('snap', (snap) => this.onSnap(snap));
    this.socket.on('closed', ({ reason }) => {
      // after the last bite there is a result to read: keep it, only the rematch is gone
      if (this.view.status === 'seated' && this.view.room?.phase === 'over') {
        this.end('seated');
        this.set({ closed: true });
      } else this.end(reason === 'left' ? 'left' : 'gone');
    });
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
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
        if (r.ok) this.set({ status: 'invite', variant: r.variant });
        else this.refused(r);
      });
    } else {
      request.emit('create', { variant }, (err, r) => {
        if (err) return;
        if (r.ok) this.seated(r);
        else this.refused(r);
      });
    }
  }

  private refused(r: Extract<Reply, { ok: false }>): void {
    this.end(r.error === 'full' ? 'full' : r.error === 'busy' ? 'busy' : 'gone');
  }

  join(): void {
    const { code } = this.view;
    if (!code) return;
    this.socket.timeout(TIMEOUT_MS).emit('join', { code }, (err, r) => {
      if (err) return;
      if (r.ok) this.seated(r);
      else this.refused(r);
    });
  }

  private seated(r: Joined): void {
    this.token = r.token;
    sessionStorage.setItem(tokenKey(r.code), r.token);
    this.set({ status: 'seated', code: r.code, seat: r.seat, variant: r.room.variant, room: r.room });
    if (document.hidden) this.onVisibility();
  }

  private onRoom(room: RoomInfo): void {
    if (this.view.status !== 'seated') return;
    if (this.view.seat === 0 && document.hidden && room.seated[1] && !this.view.room?.seated[1]) document.title = 'Your friend joined!';
    this.set({ room, variant: room.variant });
  }

  private onSnap({ s, events }: Snapshot): void {
    this.prev = this.cur ?? s;
    this.cur = s;
    this.arrived = performance.now();
    if (events.length) this.onEvents?.(events, s);
  }

  sendInput(input: PlayerInput): void {
    if (this.socket.connected) this.socket.emit('input', { seq: this.seq++, ...input });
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
      else if (phase === 'match' || phase === 'paused') this.socket.disconnect();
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
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.title = this.title;
    this.socket.disconnect();
  }
}
