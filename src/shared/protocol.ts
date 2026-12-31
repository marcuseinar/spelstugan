import type { Game, Kind } from './game';
import type { Time } from './time';

/** What the browser and a group's server say to each other over the live socket. */

/** Raise this when an app that is still open couldn't follow what the server now says, or should look new right away. It then fetches the new one by itself. */
export const VERSION = 24;

export interface Member {
  readonly id: number;
  /** Null once they have left: their name is deleted, their id stays on old messages. */
  readonly name: string | null;
  /** Where their picture is, if they have one. Only friends in the group are told. */
  readonly picture?: string | null;
}

/** Who may rename the group, remove people and replace the invite link. */
export interface Roles {
  /** Decides who else may, and can't be removed. */
  readonly owner: number;
  readonly managers: readonly number[];
}

export const canManage = ({ owner, managers }: Roles, member: number): boolean => member === owner || managers.includes(member);

export interface Channel {
  readonly id: number;
  /** Empty for a game, which is known by its players. */
  readonly name: string;
  readonly unread: number;
  /** The newest message you had read, or 0. */
  readonly read: number;
  readonly game: Game | null;
  readonly last: Last | null;
}

/** The latest message in a channel, cut short. */
export type Last = Pick<Message, 'id' | 'member' | 'text' | 'at'>;

export interface Message {
  readonly id: number;
  readonly channel: number;
  readonly member: number;
  readonly text: string;
  readonly at: number;
  /** In a game: how many moves had been played when it was written. */
  readonly ply: number | null;
  /** The move it comments on, as how many had been played after it. Null for ordinary chat. */
  readonly about: number | null;
  /** The place on the board it points at, as it was after that move. */
  readonly spot: string | null;
  /** Moves it shows that nobody played, from the moment it is about. */
  readonly line: readonly string[] | null;
  /** What it answers, cut short. Null also when that has been deleted. */
  readonly replyTo: Quote | null;
  readonly reactions: readonly Reaction[];
}

export type Quote = Pick<Message, 'id' | 'member' | 'text'>;

export interface Reaction {
  readonly member: number;
  readonly emoji: string;
}
export const REACTIONS: readonly string[] = ['👍', '❤️', '😂', '😮', '👏', '🔥'];

/** A group seen from outside: who is in it, and who is here now. */
export interface Glance {
  readonly name: string;
  readonly members: readonly Member[];
  readonly online: readonly number[];
}

export interface Invitation extends Glance {
  readonly alreadyIn: boolean;
}

/** One of your own groups, with what is waiting for you there. */
export interface Mine extends Glance {
  readonly id: string;
  readonly you: number;
  readonly unread: number;
  /** The games where it is your turn, by their channels. */
  readonly turns: readonly number[];
}

/** What a device tells you about while you aren't looking at the app. */
export interface Wishes {
  readonly turns: boolean;
  readonly messages: boolean;
}

export type Command =
  | { readonly type: 'say'; readonly channel: number; readonly text: string; readonly nonce: string; readonly replyTo?: number | undefined; readonly about?: number | undefined; readonly spot?: string | undefined; readonly line?: readonly string[] | undefined }
  /** One each per message. Null takes yours back. */
  | { readonly type: 'react'; readonly message: number; readonly emoji: string | null }
  /** Sent now and then while someone writes. Never stored. */
  | { readonly type: 'typing'; readonly channel: number }
  /** Sent while someone points at the board, for every new place and with null when they are done. Never stored. */
  | { readonly type: 'point'; readonly channel: number; readonly ply: number; readonly spot: string | null }
  /** Whether someone is looking at the app on this device. A locked phone isn't. */
  | { readonly type: 'here'; readonly here: boolean }
  | { readonly type: 'delete'; readonly message: number }
  /** `held` is how many messages a phone already had when it lost its connection, so that it doesn't lose them too. */
  | { readonly type: 'history'; readonly channel: number; readonly before?: number; readonly held?: number }
  | { readonly type: 'read'; readonly channel: number }
  | { readonly type: 'add-channel'; readonly name: string }
  /** Against other members. The order is left to chance. */
  | { readonly type: 'new-game'; readonly kind: Kind; readonly against: readonly number[]; readonly time?: Time | undefined }
  /** `ply` is how many moves came before, so a move sent twice is only played once. */
  | { readonly type: 'move'; readonly channel: number; readonly ply: number; readonly move: string }
  /** `round` says which game at the table. A rematch can begin just before this arrives, and nobody wants to give that up. */
  | { readonly type: 'resign'; readonly channel: number; readonly round?: number | undefined }
  /** Another game with the same players. It begins when all of them want it. */
  | { readonly type: 'rematch'; readonly channel: number }
  /** Whether you want one every time, without being asked. */
  | { readonly type: 'auto-rematch'; readonly channel: number; readonly on: boolean }
  /** When someone's time is up, those who wait for them say what happens: they get more, or they are out. */
  | { readonly type: 'more-time'; readonly channel: number }
  | { readonly type: 'time-out'; readonly channel: number }
  | { readonly type: 'rename'; readonly name: string }
  | { readonly type: 'let-manage'; readonly member: number; readonly manages: boolean }
  | { readonly type: 'remove'; readonly member: number }
  | { readonly type: 'replace-invite' }
  | { readonly type: 'device-code' }
  | { readonly type: 'leave'; readonly erase: boolean };

export type GroupEvent =
  | ({
      readonly type: 'welcome';
      readonly version: number;
      readonly you: number;
      readonly name: string;
      readonly invite: string;
      readonly members: readonly Member[];
      readonly channels: readonly Channel[];
      readonly online: readonly number[];
      /** The server's time, since a phone's own can be wrong. */
      readonly now: number;
    } & Roles)
  /** The newest page when `before` is absent, otherwise the page leading up to it. */
  | {
      readonly type: 'history';
      readonly channel: number;
      readonly messages: readonly Message[];
      readonly more: boolean;
      readonly before?: number;
    }
  | { readonly type: 'said'; readonly message: Message; readonly nonce: string }
  /** Messages that `member` took back. */
  | { readonly type: 'deleted'; readonly channel: number; readonly member: number; readonly messages: readonly number[]; readonly last: Last | null }
  | { readonly type: 'reacted'; readonly channel: number; readonly message: number; readonly reactions: readonly Reaction[] }
  | { readonly type: 'typing'; readonly channel: number; readonly member: number }
  | { readonly type: 'pointing'; readonly channel: number; readonly member: number; readonly ply: number; readonly spot: string | null }
  | { readonly type: 'read'; readonly channel: number }
  | { readonly type: 'channel'; readonly channel: Channel }
  | { readonly type: 'game'; readonly channel: number; readonly game: Game }
  | { readonly type: 'member'; readonly member: Member }
  | ({ readonly type: 'roles' } & Roles)
  | { readonly type: 'renamed'; readonly name: string }
  | { readonly type: 'online'; readonly members: readonly number[] }
  | { readonly type: 'invite'; readonly invite: string }
  | { readonly type: 'device-code'; readonly code: string }
  | { readonly type: 'refused'; readonly reason: string; readonly nonce?: string };

export const LIMITS = { name: 30, groupName: 40, channelName: 30, spot: 20, move: 200, line: 100, text: 2000, trouble: 200, members: 50, channels: 50, games: 30 } as const;

/** Why a live socket was closed for good. Anything else is worth reconnecting for. */
export const CLOSED = { notSignedIn: 4401, noGroup: 4404, left: 4410, removed: 4411 } as const;
