import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Command, GroupEvent } from '../shared/protocol';
import { CLOSED } from '../shared/protocol';
import type { Ended, GroupState, LocalEvent } from './state';
import { EMPTY, reduce } from './state';

const HEARTBEAT = 25_000;
const PATIENCE = 6_000;
const LONGEST_WAIT = 15_000;
const ENDINGS: Readonly<Record<number, Ended>> = {
  [CLOSED.notSignedIn]: 'not-signed-in',
  [CLOSED.noGroup]: 'no-group',
  [CLOSED.left]: 'left',
};

/** A group as this device knows it, kept up to date over a connection that comes and goes. */
export class LiveGroup {
  private state = EMPTY;
  private socket: WebSocket | null = null;
  private attempts = 0;
  private retry = 0;
  private doubt = 0;
  private readonly listeners = new Set<() => void>();

  constructor(readonly id: string) {}

  readonly current = (): GroupState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Connects until the returned function is called. */
  readonly run = (): (() => void) => {
    const checkNow = (): void => {
      if (document.visibilityState === 'visible') this.check();
    };
    const heartbeat = setInterval(checkNow, HEARTBEAT);
    document.addEventListener('visibilitychange', checkNow);
    addEventListener('online', checkNow);
    this.connect();
    return () => {
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', checkNow);
      removeEventListener('online', checkNow);
      this.drop();
    };
  };

  send(command: Command): void {
    if (this.state.connected) this.socket?.send(JSON.stringify(command));
    else this.apply({ type: 'notice', text: "You're offline right now. Try again in a moment." });
  }

  say(channel: number, text: string, nonce: string = crypto.randomUUID()): void {
    this.apply({ type: 'saying', pending: { channel, text, nonce } });
    if (this.state.connected) this.send({ type: 'say', channel, text, nonce });
  }

  readonly apply = (event: GroupEvent | LocalEvent): void => {
    this.state = reduce(this.state, event);
    for (const listener of this.listeners) listener();
  };

  private connect(): void {
    this.drop();
    const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/api/groups/${this.id}/live`);
    this.socket = socket;
    this.expectAnswer();
    socket.onmessage = ({ data }) => {
      clearTimeout(this.doubt);
      if (data === 'pong') return;
      const event = JSON.parse(data as string) as GroupEvent;
      this.apply(event);
      if (event.type === 'welcome') this.sendWaiting();
    };
    socket.onclose = ({ code }) => {
      const why = ENDINGS[code];
      if (why === undefined) return this.reconnect();
      this.drop();
      this.apply({ type: 'ended', why });
    };
  }

  private sendWaiting(): void {
    this.attempts = 0;
    for (const { channel, text, nonce, refused } of this.state.pending) {
      if (refused === undefined) this.send({ type: 'say', channel, text, nonce });
    }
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

export function useLiveGroup(id: string): [LiveGroup, GroupState] {
  const live = useMemo(() => new LiveGroup(id), [id]);
  useEffect(live.run, [live]);
  return [live, useSyncExternalStore(live.subscribe, live.current)];
}
