import type { Game } from './chess';

/** What the browser and a group's server say to each other over the live socket. */

export interface Member {
  readonly id: number;
  /** Null once they have left: their name is deleted, their id stays on old messages. */
  readonly name: string | null;
}

export interface Channel {
  readonly id: number;
  /** Empty for a game, which is known by its players. */
  readonly name: string;
  readonly unread: number;
  readonly game: Game | null;
}

export interface Message {
  readonly id: number;
  readonly channel: number;
  readonly member: number;
  readonly text: string;
  readonly at: number;
}

export type Command =
  | { readonly type: 'say'; readonly channel: number; readonly text: string; readonly nonce: string }
  | { readonly type: 'delete'; readonly message: number }
  | { readonly type: 'history'; readonly channel: number; readonly before?: number }
  | { readonly type: 'read'; readonly channel: number }
  | { readonly type: 'add-channel'; readonly name: string }
  /** Against another member, or CLAUDE. Who plays white is left to chance. */
  | { readonly type: 'new-game'; readonly against: number }
  /** `ply` is how many moves came before, so a move sent twice is only played once. */
  | { readonly type: 'move'; readonly channel: number; readonly ply: number; readonly move: string }
  | { readonly type: 'resign'; readonly channel: number }
  | { readonly type: 'replace-invite' }
  | { readonly type: 'device-code' }
  | { readonly type: 'leave'; readonly erase: boolean };

export type GroupEvent =
  | {
      readonly type: 'welcome';
      readonly you: number;
      readonly name: string;
      readonly invite: string;
      readonly members: readonly Member[];
      readonly channels: readonly Channel[];
      readonly online: readonly number[];
      /** Whether Claude can chat here, or only play. */
      readonly claudeTalks: boolean;
    }
  /** The newest page when `before` is absent, otherwise the page leading up to it. */
  | {
      readonly type: 'history';
      readonly channel: number;
      readonly messages: readonly Message[];
      readonly more: boolean;
      readonly before?: number;
    }
  | { readonly type: 'said'; readonly message: Message; readonly nonce: string }
  | { readonly type: 'deleted'; readonly channel: number; readonly messages: readonly number[] }
  | { readonly type: 'read'; readonly channel: number }
  | { readonly type: 'channel'; readonly channel: Channel }
  | { readonly type: 'game'; readonly channel: number; readonly game: Game }
  | { readonly type: 'claude-writing'; readonly channel: number; readonly writing: boolean }
  | { readonly type: 'member'; readonly member: Member }
  | { readonly type: 'online'; readonly members: readonly number[] }
  | { readonly type: 'invite'; readonly invite: string }
  | { readonly type: 'device-code'; readonly code: string }
  | { readonly type: 'refused'; readonly reason: string; readonly nonce?: string };

export const LIMITS = { name: 30, groupName: 40, channelName: 30, text: 2000, members: 50, channels: 50, games: 30 } as const;

/** Why a live socket was closed for good. Anything else is worth reconnecting for. */
export const CLOSED = { notSignedIn: 4401, noGroup: 4404, left: 4410 } as const;
