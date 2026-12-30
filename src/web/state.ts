import type { Game } from '../shared/game';
import { isPlayer, keenOf, opponentsOf, turnOf } from '../shared/game';
import type { Channel, GroupEvent, Member, Message, Quote, Roles } from '../shared/protocol';
import { listOf } from '../shared/words';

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
  readonly spot: string | null;
  readonly line: readonly string[] | null;
  readonly refused?: string;
}

/** A move you made here, for as long as the game still stands where you made it. */
export interface Moving {
  readonly channel: number;
  readonly move: string;
  /** How many moves had been played, and whether dice lay on the table. */
  readonly ply: number;
  readonly thrown: boolean;
  /** Whether it takes so long to get there that you should know. */
  readonly slow?: boolean;
}

export interface Writer {
  readonly channel: number;
  readonly member: number;
}

/** Where someone points right now, and at which moment in the game. */
export interface Pointer extends Writer {
  readonly ply: number;
  readonly spot: string;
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
  readonly moving: readonly Moving[];
  readonly writing: readonly Writer[];
  readonly pointing: readonly Pointer[];
  readonly deviceCode: string | null;
  readonly notice: string | null;
  /** How far the server's clock is ahead of this device's own, which can be wrong. */
  readonly ahead: number;
}

export type LocalEvent =
  | { readonly type: 'disconnected' }
  | { readonly type: 'ended'; readonly why: Ended }
  | { readonly type: 'saying'; readonly pending: Pending }
  | { readonly type: 'moving' | 'slow'; readonly moving: Moving }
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
  moving: [],
  writing: [],
  pointing: [],
  deviceCode: null,
  notice: null,
  ahead: 0,
};

export function reduce(state: GroupState, event: GroupEvent | LocalEvent): GroupState {
  switch (event.type) {
    case 'welcome': {
      const { type: _type, version: _version, now, ...group } = event;
      return withoutMade(withRematches(state, { ...state, ...group, connected: true, session: state.session + 1, ahead: now - Date.now() }));
    }
    case 'history': {
      const { channel, messages, more, before } = event;
      const later = before === undefined ? [] : (state.threads[channel]?.messages ?? []).filter((message) => message.id >= before);
      return withThread(state, channel, { messages: [...messages, ...later], more });
    }
    case 'said':
      return said(state, event.message, event.nonce);
    case 'deleted': {
      const { unread = 0, read = 0 } = channelWith(state, event.channel) ?? {};
      const wasNew = event.member === state.you ? [] : event.messages.filter((id) => id > read);
      const next = withChannel(state, event.channel, { last: event.last, unread: Math.max(0, unread - wasNew.length) });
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
      return { ...state, writing: [...without(state.writing, event), { channel: event.channel, member: event.member }] };
    case 'pointing': {
      const { channel, member, ply, spot } = event;
      if (ply > (channelWith(state, channel)?.game?.moves.length ?? ply)) return state; // They haven't seen yet that there is a rematch.
      return { ...state, pointing: [...without(state.pointing, event), ...(spot === null ? [] : [{ channel, member, ply, spot }])] };
    }
    case 'read': {
      const newest = channelWith(state, event.channel)?.last?.id ?? 0;
      return withChannel(state, event.channel, { unread: 0, read: newest });
    }
    case 'channel':
      return { ...state, channels: [...state.channels, event.channel] };
    case 'game': {
      const before = channelWith(state, event.channel)?.game?.moves.length;
      const isMove = before !== event.game.moves.length; // A throw of the dice isn't.
      // Whoever pointed at the board as it was before this move is done with that.
      const pointing = state.pointing.filter(({ channel, ply }) => !isMove || channel !== event.channel || ply !== before);
      return withoutMade(withRematches(state, withChannel({ ...state, pointing }, event.channel, { game: event.game })));
    }
    case 'member':
      return { ...state, members: [...state.members.filter(({ id }) => id !== event.member.id), event.member].sort((a, b) => a.id - b.id) };
    case 'roles':
      return { ...state, owner: event.owner, managers: event.managers };
    case 'renamed':
      return { ...state, name: event.name };
    case 'online':
      return { ...state, online: event.members, pointing: state.pointing.filter(({ member }) => event.members.includes(member)) };
    case 'invite':
      return { ...state, invite: event.invite };
    case 'device-code':
      return { ...state, deviceCode: event.code };
    case 'refused': {
      const { nonce, reason } = event;
      if (nonce === undefined) return { ...state, notice: reason, moving: [] }; // If it was your move, you can make another. If it wasn't, the line works, so your move gets there too.
      return { ...state, pending: state.pending.map((message) => (message.nonce === nonce ? { ...message, refused: reason } : message)) };
    }

    case 'disconnected':
      return { ...state, connected: false, online: [], writing: [], pointing: [] };
    case 'ended':
      return { ...state, connected: false, ended: event.why };
    case 'saying':
      return { ...state, pending: [...withoutPending(state, event.pending.nonce), event.pending] };
    case 'moving':
      return { ...state, moving: [...state.moving, event.moving] };
    case 'slow':
      return { ...state, moving: state.moving.map((one) => (one === event.moving ? { ...one, slow: true } : one)) };
    case 'stopped-typing':
      return { ...state, writing: without(state.writing, event) };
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
  const { last, unread = 0 } = channelWith(state, message.channel) ?? {};
  let next = mine ? { ...state, pending: withoutPending(state, nonce) } : state;
  if (thread && message.id > (thread.messages.at(-1)?.id ?? 0)) next = withThread(next, message.channel, { ...thread, messages: [...thread.messages, message] });
  next = { ...next, writing: without(next.writing, message), pointing: without(next.pointing, message) };
  if (message.id <= (last?.id ?? 0)) return next; // Sent again after a lost connection, but it had arrived the first time.
  const reading = !mine ? { unread: unread + 1 } : unread === 0 ? { read: message.id } : {};
  return withChannel(next, message.channel, { last: message, ...reading });
}

/** Where a table has begun another game, nothing from before belongs to a moment on its board any more. */
function withRematches(before: GroupState, after: GroupState): GroupState {
  const begun = after.channels.filter(({ id, game }) => channelWith(before, id)?.game && roundAt(channelWith(before, id)!.game) !== roundAt(game)).map(({ id }) => id);
  if (begun.length === 0) return after;
  const goesOn = ({ channel }: { readonly channel: number }): boolean => !begun.includes(channel);
  const chat = { about: null, spot: null, line: null };
  const threads = Object.entries(after.threads).map(([id, thread]) => [id, goesOn({ channel: Number(id) }) ? thread : { ...thread, messages: thread.messages.map((message) => ({ ...message, ...chat, ply: null })) }]);
  return {
    ...after,
    threads: Object.fromEntries(threads),
    pending: after.pending.map((message) => (goesOn(message) ? message : { ...message, ...chat })),
    moving: after.moving.filter(goesOn),
    pointing: after.pointing.filter(goesOn),
  };
}

/** Drops your moves that the server has, or that came too late: those games have gone on, or are over. */
function withoutMade(state: GroupState): GroupState {
  const isToCome = ({ channel, ply, thrown }: Moving): boolean => {
    const game = channelWith(state, channel)?.game;
    return game ? turnOf(game) === state.you && game.moves.length === ply && (game.dice !== undefined) === thrown : false;
  };
  return { ...state, moving: state.moving.filter(isToCome) };
}

const withoutPending = (state: GroupState, nonce: string): Pending[] => state.pending.filter((message) => message.nonce !== nonce);

const without = <T extends Writer>(those: readonly T[], { channel, member }: Writer): T[] => those.filter((one) => one.channel !== channel || one.member !== member);

const channelWith = (state: GroupState, id: number): Channel | undefined => state.channels.find((channel) => channel.id === id);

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

/** The moment in the game that a message belongs to. */
export const momentOf = ({ about, ply }: Message): number | null => about ?? ply;

/** Whether a message is about something else than the move that was the latest when it was written. Only then it says so. */
export const isApart = ({ about, ply, spot }: Message): boolean => about !== null && (spot !== null || about !== ply);

/** "Bo is writing", or null when nobody is. */
export function writingIn(state: GroupState, channel: number): string | null {
  const names = state.writing.filter((writer) => writer.channel === channel).map(({ member }) => nameFor(state, member));
  if (names.length === 0) return null;
  if (names.length > 2) return 'Several people are writing';
  return `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} writing`;
}

/** Which game it is at its table: 0 for the first, and one more with every rematch. */
export const roundAt = (game: Game | null): number => game?.round ?? 0;

/** The friends who wait for you to say yes to a rematch. */
export const askingYou = ({ you, members }: GroupState, game: Game): number[] => {
  const keen = keenOf(game);
  const canBegin = game.ended && game.next === undefined && isPlayer(game, you) && game.players.every((id) => members.find((member) => member.id === id)?.name);
  return canBegin && !keen.includes(you) ? keen : [];
};

/** What a channel is called: its name, or for a game who plays it, besides you. */
export function titleOf(state: GroupState, { name, game }: Channel): string {
  return game ? listOf(opponentsOf(game, state.you).map((id) => nameFor(state, id))) : name;
}

/** When something last happened in a channel, or 0 when nothing has. */
export const lastActive = ({ last, game }: Channel): number => Math.max(last?.at ?? 0, game?.at ?? 0);

export const latestFirst = (a: Channel, b: Channel): number => lastActive(b) - lastActive(a) || b.id - a.id;

/** The friends who are here now, besides you. */
export const othersHere = (state: GroupState): Member[] => state.members.filter(({ id }) => id !== state.you && state.online.includes(id));

/** Whether you have moved there, and it takes a while to get to the others. */
export const isSending = (state: GroupState, channel: number): boolean => state.moving.some((one) => one.channel === channel && one.slow);

export const isYourTurn = (state: GroupState, { id, game }: Channel): boolean => game !== null && turnOf(game) === state.you && !isSending(state, id);
