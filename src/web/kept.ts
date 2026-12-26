import type { GroupState } from './state';
import { EMPTY, isYourTurn, lastActive } from './state';

// Raise this when what's kept changes shape. What an older version kept is then left alone.
const VERSION = 1;
const MOST = { channels: 8, messages: 50 };
const PREFIX = 'group:';
const keyFor = (group: string): string => PREFIX + group;

/** The latest of a group, small enough to keep on this device. */
export function pack({ you, name, invite, members, channels, threads, pending }: GroupState): string {
  const recent = channels.toSorted((a, b) => lastActive(b) - lastActive(a)).slice(0, MOST.channels);
  const latest = recent.flatMap(({ id }) => {
    const thread = threads[id];
    if (!thread) return [];
    return [[id, { messages: thread.messages.slice(-MOST.messages), more: thread.more || thread.messages.length > MOST.messages }]];
  });
  return JSON.stringify({ version: VERSION, you, name, invite, members, channels, threads: Object.fromEntries(latest), pending });
}

export function unpack(text: string | null): GroupState {
  try {
    const { version, ...state } = JSON.parse(text ?? '{}');
    if (version === VERSION) return { ...EMPTY, ...state };
  } catch {
    // Then we start from nothing, as on a new device.
  }
  return EMPTY;
}

// Storage can be full or switched off. The app works without it, only slower to open.
export const trying = <T>(use: () => T): T | null => {
  try {
    return use();
  } catch {
    return null;
  }
};
export const recall = (group: string): GroupState => unpack(trying(() => localStorage.getItem(keyFor(group))));
export const keep = (group: string, state: GroupState): void => void trying(() => localStorage.setItem(keyFor(group), pack(state)));
export const forget = (group: string): void => void trying(() => localStorage.removeItem(keyFor(group)));

/** How many games waited for you in your other groups, when this device last saw them. */
export function waitingElsewhere(than: string): number {
  const groups = (trying(() => Object.keys(localStorage)) ?? []).filter((key) => key.startsWith(PREFIX) && key !== keyFor(than));
  return groups.map((key) => recall(key.slice(PREFIX.length))).reduce((sum, state) => sum + state.channels.filter((channel) => isYourTurn(state, channel)).length, 0);
}
