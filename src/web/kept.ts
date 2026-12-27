import type { Kind } from '../shared/game';
import { makesSense } from '../shared/game';
import type { GroupState } from './state';
import { EMPTY, lastActive } from './state';

// Raise this when what's kept changes shape. What an older version kept is then left alone.
const VERSION = 4;
const MOST = { channels: 8, messages: 50 };
const PREFIX = 'group:';
const ORDER = 'groups';
const SHOWN = 'shown:';
const KNOWN = 'known:';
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
    const { version, ...kept } = JSON.parse(text ?? '{}');
    const state: GroupState = { ...EMPTY, ...kept };
    if (version === VERSION) return state.channels.every(({ game }) => !game || makesSense(game)) ? state : { ...EMPTY, pending: state.pending };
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
export const forget = (group: string): void => void trying(() => [keyFor(group), SHOWN + group].forEach((key) => localStorage.removeItem(key)));

/** Leaves only what you wrote and nobody has got yet. What this device kept may be what went wrong, and then opening the app again wouldn't help. */
export function startOver(): void {
  for (const group of recallOrder()) {
    const { pending } = recall(group);
    forget(group);
    if (pending.length > 0) keep(group, { ...EMPTY, pending });
  }
}

/** How many moves of each game your board has shown on this device, by channel. */
const allShown = (group: string): Record<number, number> => trying(() => JSON.parse(localStorage.getItem(SHOWN + group) ?? '{}')) ?? {};
export const recallShown = (group: string, channel: number): number => allShown(group)[channel] ?? 0;
export const keepShown = (group: string, channel: number, ply: number): void => void trying(() => localStorage.setItem(SHOWN + group, JSON.stringify({ ...allShown(group), [channel]: ply })));

/** The games whose rules you don't need to be offered on this device. */
export const knowsRules = (kind: Kind): boolean => trying(() => localStorage.getItem(KNOWN + kind)) !== null;
export const keepKnown = (kind: Kind): void => void trying(() => localStorage.setItem(KNOWN + kind, 'yes'));

/** The groups on this device, in the order you came to them. */
export function recallOrder(): string[] {
  const order: string[] = trying(() => JSON.parse(localStorage.getItem(ORDER) ?? '[]')) ?? [];
  const kept = trying(() => Object.keys(localStorage)) ?? [];
  return [...new Set([...order, ...kept.filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length))])];
}
export const keepOrder = (groups: readonly string[]): void => void trying(() => localStorage.setItem(ORDER, JSON.stringify(groups)));
