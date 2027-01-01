import type { Command, GroupEvent } from '../shared/protocol';
import { CLOSED, VERSION } from '../shared/protocol';
import { forget, keep, recall } from './kept';
import type { Ended, GroupState, LocalEvent, Moving, Pending, Writer } from './state';
import { reduce } from './state';

const HEARTBEAT = 25_000;
const PATIENCE = 6_000;
const LONGEST_WAIT = 15_000;
const KEEP_AFTER = 1_000;
const SLOW = 1_000;
const TYPING_LASTS = 5_000;
const FRESH = 10_000;
const ENDINGS: Readonly<Record<number, Ended>> = {
  [CLOSED.notSignedIn]: 'not-signed-in',
  [CLOSED.noGroup]: 'no-group',
  [CLOSED.left]: 'left',
  [CLOSED.removed]: 'removed',
};

const isLooking = (): boolean => document.visibilityState === 'visible';

/** A group as this device knows it, kept up to date over a connection that comes and goes. */
export class LiveGroup {
  private state: GroupState;
  private socket: WebSocket | null = null;
  private attempts = 0;
  private retry = 0;
  private doubt = 0;
  private keeping = 0;
  private readonly typists = new Map<string, number>();
  private readonly listeners = new Set<() => void>();

  /** Starts from what this device last saw, so there is something to look at right away. */
  constructor(readonly id: string) {
    this.state = recall(id);
  }

  readonly current = (): GroupState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Connects until the returned function is called. */
  readonly run = (): (() => void) => {
    const checkNow = (): void => {
      if (isLooking()) this.check();
    };
    const look = (): void => {
      this.sayWhetherHere();
      if (isLooking()) this.check();
      else this.keepNow();
    };
    const heartbeat = setInterval(checkNow, HEARTBEAT);
    document.addEventListener('visibilitychange', look);
    addEventListener('online', checkNow);
    this.connect();
    return () => {
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', look);
      removeEventListener('online', checkNow);
      this.keepNow();
      this.drop();
    };
  };

  send(command: Command): void {
    if (this.state.connected) this.socket?.send(JSON.stringify(command));
    else this.apply({ type: 'notice', text: "You're offline right now. Try again in a moment." });
  }

  say({ channel, text, nonce, replyTo, about, spot, line }: Pending): void {
    this.apply({ type: 'saying', pending: { channel, text, nonce, replyTo, about, spot, line } });
    if (this.state.connected) this.send({ type: 'say', channel, text, nonce, replyTo: replyTo?.id, about: about ?? undefined, spot: spot ?? undefined, line: line ?? undefined });
  }

  /** It is yours until the server says how the game goes on, and after a lost connection it goes again by itself. */
  move(moving: Moving): void {
    this.apply({ type: 'moving', moving });
    window.setTimeout(() => this.state.moving.includes(moving) && this.apply({ type: 'slow', moving }), SLOW);
    if (!this.state.connected) return;
    this.sendMove(moving);
    this.check(); // The connection may have been dead for a while, and otherwise it takes up to half a minute until anyone notices.
  }

  private sendMove({ channel, ply, move }: Moving): void {
    this.send({ type: 'move', channel, ply, move });
  }

  react(message: number, emoji: string | null): void {
    this.send({ type: 'react', message, emoji });
  }

  /** Not worth a complaint when offline. */
  typing(channel: number): void {
    if (this.state.connected) this.send({ type: 'typing', channel });
  }

  point(channel: number, ply: number, spot: string | null): void {
    if (this.state.connected) this.send({ type: 'point', channel, ply, spot });
  }

  readonly apply = (event: GroupEvent | LocalEvent): void => {
    this.state = reduce(this.state, event);
    if (event.type === 'typing') this.expectMoreFrom(event);
    this.keeping ||= window.setTimeout(this.keepNow, KEEP_AFTER);
    for (const listener of this.listeners) listener();
  };

  private expectMoreFrom({ channel, member }: Writer): void {
    const writer = `${channel} ${member}`;
    clearTimeout(this.typists.get(writer));
    this.typists.set(writer, window.setTimeout(() => this.apply({ type: 'stopped-typing', channel, member }), TYPING_LASTS));
  }

  private readonly keepNow = (): void => {
    clearTimeout(this.keeping);
    this.keeping = 0;
    if (this.state.ended) forget(this.id);
    else if (this.state.you !== 0) keep(this.id, this.state);
  };

  private connect(): void {
    this.drop();
    if (this.state.connected) this.apply({ type: 'disconnected' }); // Nothing can be sent before the new one is open.
    const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/api/groups/${this.id}/live`);
    this.socket = socket;
    this.expectAnswer();
    socket.onmessage = ({ data }) => {
      clearTimeout(this.doubt);
      if (data === 'pong') return;
      const event = JSON.parse(data as string) as GroupEvent;
      if (event.type === 'welcome' && event.version !== VERSION) return this.getNewApp();
      this.apply(event);
      if (event.type === 'welcome') this.catchUp();
    };
    socket.onclose = ({ code }) => {
      const why = ENDINGS[code];
      if (why === undefined) return this.reconnect();
      this.drop();
      this.apply({ type: 'ended', why });
    };
  }

  /** A phone can keep the app open for weeks, while the server moves on. Then this gets the app that goes with it. */
  private getNewApp(): void {
    if (performance.now() < FRESH) return this.reconnect(); // Just opened and still too old: the new one is on its way.
    this.drop();
    this.keepNow();
    location.reload();
  }

  private catchUp(): void {
    this.attempts = 0;
    if (!isLooking()) this.sayWhetherHere();
    // Every conversation we hold, also the ones not on screen: what a friend deleted must not live on here.
    for (const [channel, { messages }] of Object.entries(this.state.threads)) this.send({ type: 'history', channel: Number(channel), held: messages.length });
    for (const moving of this.state.moving) this.sendMove(moving); // Before what you wrote, which is more often about your move than not.
    for (const message of this.state.pending) if (message.refused === undefined) this.say(message);
  }

  /** Lights your window for the others, or puts it out. */
  private sayWhetherHere(): void {
    if (this.state.connected) this.send({ type: 'here', here: isLooking() });
  }

  /** Phones drop connections without saying so. Ask for a sign of life, and start over if none comes. */
  private check(): void {
    if (this.state.ended) return;
    if (this.socket?.readyState !== WebSocket.OPEN) return this.connect();
    this.socket.send('ping');
    this.expectAnswer();
  }

  private expectAnswer(): void {
    clearTimeout(this.doubt);
    this.doubt = window.setTimeout(() => this.reconnect(), PATIENCE);
  }

  private reconnect(): void {
    this.drop();
    this.apply({ type: 'disconnected' });
    this.retry = window.setTimeout(() => this.connect(), Math.min(500 * 2 ** this.attempts, LONGEST_WAIT) * (0.5 + Math.random() / 2));
    this.attempts += 1;
  }

  private drop(): void {
    clearTimeout(this.retry);
    clearTimeout(this.doubt);
    if (this.socket) {
      this.socket.onmessage = null;
      this.socket.onclose = null;
      this.socket.close();
    }
    this.socket = null;
  }
}
