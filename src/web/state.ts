import { isPlayer, opponentOf, turnOf } from '../shared/chess';
import type { Channel, GroupEvent, Member, Message, Quote, Roles } from '../shared/protocol';

export interface Thread {
  readonly messages: readonly Message[];
  /** Whether there are earlier messages to fetch. */
  readonly more: boolean;
}

/** Written here, but not yet confirmed by the server. */
export interface Pending {
  readonly channel: number;
  readonly text: string;
  readonly nonce: string;
  readonly replyTo: Quote | null;
  readonly about: number | null;
  readonly refused?: string;
}

export interface Writer {
  readonly channel: number;
  readonly member: number;
}

export type Ended = 'not-signed-in' | 'no-group' | 'left' | 'removed';

export interface GroupState extends Roles {
  readonly connected: boolean;
  /** Counts connections. A new one means we may have missed something. */
  readonly session: number;
  readonly ended: Ended | null;
  readonly you: number;
  readonly name: string;
  readonly invite: string;
  readonly members: readonly Member[];
  readonly channels: readonly Channel[];
  readonly online: readonly number[];
  readonly threads: Readonly<Record<number, Thread>>;
  readonly pending: readonly Pending[];
  readonly writing: readonly Writer[];
  readonly deviceCode: string | null;
  readonly notice: string | null;
}

export type LocalEvent =
  | { readonly type: 'disconnected' }
  | { readonly type: 'ended'; readonly why: Ended }
  | { readonly type: 'saying'; readonly pending: Pending }
  | ({ readonly type: 'stopped-typing' } & Writer)
  | { readonly type: 'discard'; readonly nonce: string }
  | { readonly type: 'notice'; readonly text: string | null }
  | { readonly type: 'forget-device-code' };

export const EMPTY: GroupState = {
  connected: false,
  session: 0,
  ended: null,
  you: 0,
  name: '',
  invite: '',
  owner: 0,
  managers: [],
  members: [],
  channels: [],
  online: [],
  threads: {},
  pending: [],
  writing: [],
  deviceCode: null,
  notice: null,
};

export function reduce(state: GroupState, event: GroupEvent | LocalEvent): GroupState {
  switch (event.type) {
    case 'welcome': {
      const { type: _, ...group } = event;
      return { ...state, ...group, connected: true, session: state.session + 1 };
    }
    case 'history': {
      const { channel, messages, more, before } = event;
      const later = before === undefined ? [] : (state.threads[channel]?.messages ?? []).filter((message) => message.id >= before);
      return withThread(state, channel, { messages: [...messages, ...later], more });
    }
    case 'said':
      return said(state, event.message, event.nonce);
    case 'deleted': {
      const next = withChannel(state, event.channel, { last: event.last });
      const thread = state.threads[event.channel];
      if (!thread) return next;
      const isGone = (id: number | undefined): boolean => id !== undefined && event.messages.includes(id);
      const messages = thread.messages
        .filter(({ id }) => !isGone(id))
        .map((message) => (isGone(message.replyTo?.id) ? { ...message, replyTo: null } : message));
      return withThread(next, event.channel, { ...thread, messages });
    }
    case 'reacted': {
      const thread = state.threads[event.channel];
      if (!thread) return state;
      const messages = thread.messages.map((message) => (message.id === event.message ? { ...message, reactions: event.reactions } : message));
      return withThread(state, event.channel, { ...thread, messages });
    }
    case 'typing':
      return { ...state, writing: [...withoutWriter(state, event), { channel: event.channel, member: event.member }] };
    case 'read': {
      const newest = state.channels.find(({ id }) => id === event.channel)?.last?.id ?? 0;
      return withChannel(state, event.channel, { unread: 0, read: newest });
    }
    case 'channel':
      return { ...state, channels: [...state.channels, event.channel] };
    case 'game':
      return withChannel(state, event.channel, { game: event.game });
    case 'member':
      return { ...state, members: [...state.members.filter(({ id }) => id !== event.member.id), event.member] };
    case 'roles':
      return { ...state, owner: event.owner, managers: event.managers };
    case 'renamed':
      return { ...state, name: event.name };
    case 'online':
      return { ...state, online: event.members };
    case 'invite':
      return { ...state, invite: event.invite };
    case 'device-code':
      return { ...state, deviceCode: event.code };
    case 'refused': {
      const { nonce, reason } = event;
      if (nonce === undefined) return { ...state, notice: reason };
      return { ...state, pending: state.pending.map((message) => (message.nonce === nonce ? { ...message, refused: reason } : message)) };
    }

    case 'disconnected':
      return { ...state, connected: false, online: [], writing: [] };
    case 'ended':
      return { ...state, connected: false, ended: event.why };
    case 'saying':
      return { ...state, pending: [...withoutPending(state, event.pending.nonce), event.pending] };
    case 'stopped-typing':
      return { ...state, writing: withoutWriter(state, event) };
    case 'discard':
      return { ...state, pending: withoutPending(state, event.nonce) };
    case 'notice':
      return { ...state, notice: event.text };
    case 'forget-device-code':
      return { ...state, deviceCode: null };
    default:
      return state; // From a newer server than this page knows.
  }
}

function said(state: GroupState, message: Message, nonce: string): GroupState {
  const mine = message.member === state.you;
  const thread = state.threads[message.channel];
  const isNew = !thread || message.id > (thread.messages.at(-1)?.id ?? 0);
  let next = mine ? { ...state, pending: withoutPending(state, nonce) } : state;
  if (thread && isNew) next = withThread(next, message.channel, { ...thread, messages: [...thread.messages, message] });
  next = { ...next, writing: withoutWriter(next, message) };
  const unread = state.channels.find(({ id }) => id === message.channel)?.unread ?? 0;
  const reading = !mine ? { unread: unread + 1 } : unread === 0 ? { read: message.id } : {};
  return withChannel(next, message.channel, { last: message, ...reading });
}

const withoutPending = (state: GroupState, nonce: string): Pending[] => state.pending.filter((message) => message.nonce !== nonce);

const withoutWriter = (state: GroupState, { channel, member }: Writer): Writer[] =>
  state.writing.filter((writer) => writer.channel !== channel || writer.member !== member);

function withThread(state: GroupState, channel: number, thread: Thread): GroupState {
  return { ...state, threads: { ...state.threads, [channel]: thread } };
}

function withChannel(state: GroupState, id: number, change: Partial<Channel>): GroupState {
  return { ...state, channels: state.channels.map((channel) => (channel.id === id ? { ...channel, ...change } : channel)) };
}

export function memberWith(state: GroupState, id: number): Member | undefined {
  return state.members.find((member) => member.id === id);
}

export function nameFor(state: GroupState, id: number): string {
  return id === state.you ? 'You' : (memberWith(state, id)?.name ?? 'Someone who left');
}

/** "Bo is writing", or null when nobody is. */
export function writingIn(state: GroupState, channel: number): string | null {
  const names = state.writing.filter((writer) => writer.channel === channel).map(({ member }) => nameFor(state, member));
  if (names.length === 0) return null;
  if (names.length > 2) return 'Several people are writing';
  return `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} writing`;
}

/** What a channel is called: its name, or for a game who you play against. */
export function titleOf(state: GroupState, { name, game }: Channel): string {
  if (!game) return name;
  if (isPlayer(game, state.you)) return nameFor(state, opponentOf(game, state.you));
  return `${nameFor(state, game.white)} and ${nameFor(state, game.black)}`;
}

/** When something last happened in a channel, or 0 when nothing has. */
export const lastActive = ({ last, game }: Channel): number => Math.max(last?.at ?? 0, game?.at ?? 0);

export const latestFirst = (a: Channel, b: Channel): number => lastActive(b) - lastActive(a) || b.id - a.id;

/** The friends who are here now, besides you. */
export const othersHere = (state: GroupState): Member[] => state.members.filter(({ id }) => id !== state.you && state.online.includes(id));

export const isYourTurn = (state: GroupState, { game }: Channel): boolean => game !== null && turnOf(game) === state.you;
