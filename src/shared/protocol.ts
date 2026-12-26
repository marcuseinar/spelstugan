/** What the browser and a group's server say to each other over the live socket. */

export interface Member {
  readonly id: number;
  /** Null once they have left: their name is deleted, their id stays on old messages. */
  readonly name: string | null;
}

export interface Channel {
  readonly id: number;
  readonly name: string;
  readonly unread: number;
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
  | { readonly type: 'member'; readonly member: Member }
  | { readonly type: 'online'; readonly members: readonly number[] }
  | { readonly type: 'invite'; readonly invite: string }
  | { readonly type: 'device-code'; readonly code: string }
  | { readonly type: 'refused'; readonly reason: string; readonly nonce?: string };

export const LIMITS = { name: 30, groupName: 40, channelName: 30, text: 2000, members: 50, channels: 50 } as const;

/** Why a live socket was closed for good. Anything else is worth reconnecting for. */
export const CLOSED = { notSignedIn: 4401, noGroup: 4404, left: 4410 } as const;
