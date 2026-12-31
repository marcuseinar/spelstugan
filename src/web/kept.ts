import type { Kind, Line } from '../shared/game';
import { makesSense } from '../shared/game';
import type { Quote } from '../shared/protocol';
import { oneLine } from '../shared/words';
import type { About } from './Pointing';
import type { GroupState } from './state';
import { EMPTY, lastActive } from './state';

// Raise this when what's kept changes shape. What an older version kept is then left alone.
const VERSION = 4;
const MOST = { channels: 8, messages: 50 };
const PREFIX = 'group:';
const ORDER = 'groups';
const SHOWN = 'shown:';
const PLANS = 'plans:';
const DRAFTS = 'drafts:';
const KNOWN = 'known:';
const PULLED = 'pulled:';
const keyFor = (group: string): string => PREFIX + group;

/** The latest of a group, small enough to keep on this device. */
export function pack({ you, name, invite, members, channels, threads, pending, moving }: GroupState): string {
  const recent = channels.toSorted((a, b) => lastActive(b) - lastActive(a)).slice(0, MOST.channels);
  const latest = recent.flatMap(({ id }) => {
    const thread = threads[id];
    if (!thread) return [];
    return [[id, { messages: thread.messages.slice(-MOST.messages), more: thread.more || thread.messages.length > MOST.messages }]];
  });
  const waiting = moving.map((one) => ({ ...one, slow: true })); // By the time you're back, it has been a while.
  return JSON.stringify({ version: VERSION, you, name, invite, members, channels, threads: Object.fromEntries(latest), pending, moving: waiting });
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
export const forget = (group: string): void => void trying(() => [keyFor(group), SHOWN + group, PLANS + group, DRAFTS + group].forEach((key) => localStorage.removeItem(key)));

/** Leaves only what you wrote and nobody has got yet. What this device kept may be what went wrong, and then opening the app again wouldn't help. */
export function startOver(): void {
  for (const group of recallOrder()) {
    const { pending } = recall(group);
    const drafts = Object.entries(byChannel<Draft>(DRAFTS + group));
    forget(group);
    if (pending.length > 0) keep(group, { ...EMPTY, pending });
    for (const [channel, { text }] of drafts) keepDraft(group, Number(channel), { ...NO_DRAFT, text });
  }
}

/** Something about each game in a group, by channel. */
const byChannel = <T>(key: string): Record<number, T> => trying(() => JSON.parse(localStorage.getItem(key) ?? '{}')) ?? {};
const keepFor = (key: string, channel: number, value: unknown): void => void trying(() => localStorage.setItem(key, JSON.stringify({ ...byChannel(key), [channel]: value })));

/** How many moves of a game your board has shown on this device. A rematch starts from none. */
export const recallShown = (group: string, channel: number, round: number): number => {
  const shown = byChannel<{ ply: number; round: number }>(SHOWN + group)[channel];
  return shown?.round === round ? shown.ply : 0;
};
export const keepShown = (group: string, channel: number, round: number, ply: number): void => keepFor(SHOWN + group, channel, { ply, round });

/** The moves you last tried in a game, for as long as it goes the way you thought. Nobody else gets them. */
export const recallPlan = (group: string, channel: number, round: number): Line | null => {
  const plan = byChannel<Line & { round?: number }>(PLANS + group)[channel];
  return plan && (plan.round ?? 0) === round ? plan : null;
};
export const keepPlan = (group: string, channel: number, round: number, { ply, moves }: Line): void => keepFor(PLANS + group, channel, { ply, moves, round });

/** A message you haven't sent yet, with what it answers and what it is about. */
export interface Draft {
  readonly text: string;
  readonly replyTo: Quote | null;
  readonly about: About | null;
  /** Which game at the table that is a moment in. */
  readonly round?: number;
}
const NO_DRAFT: Draft = { text: '', replyTo: null, about: null };
export const recallDraft = (group: string, channel: number, round = 0): Draft => {
  const draft = byChannel<Draft>(DRAFTS + group)[channel] ?? NO_DRAFT;
  return (draft.round ?? 0) === round ? draft : { ...draft, about: null };
};
/** Without a word it is no message yet, and then nothing is kept. */
export const keepDraft = (group: string, channel: number, draft: Draft): void => keepFor(DRAFTS + group, channel, oneLine(draft.text) === '' ? undefined : draft);

/** The games whose rules you don't need to be offered on this device. */
export const knowsRules = (kind: Kind): boolean => trying(() => localStorage.getItem(KNOWN + kind)) !== null;
export const keepKnown = (kind: Kind): void => void trying(() => localStorage.setItem(KNOWN + kind, 'yes'));

/** How wide you want the board of a game, on a table of this width. */
export const recallPulled = (kind: Kind | 'table', table: number): number | null => Number(trying(() => localStorage.getItem(`${PULLED}${kind}:${table}`))) || null;
export const keepPulled = (kind: Kind | 'table', table: number, board: number): void => void trying(() => localStorage.setItem(`${PULLED}${kind}:${table}`, `${board}`));

/** The groups on this device, in the order you came to them. */
export function recallOrder(): string[] {
  const order: string[] = trying(() => JSON.parse(localStorage.getItem(ORDER) ?? '[]')) ?? [];
  const kept = trying(() => Object.keys(localStorage)) ?? [];
  return [...new Set([...order, ...kept.filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length))])];
}
export const keepOrder = (groups: readonly string[]): void => void trying(() => localStorage.setItem(ORDER, JSON.stringify(groups)));
