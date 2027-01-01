import { useSyncExternalStore } from 'react';
import { trying } from './kept';

/** What you can choose about the games on this device. The first of each is the usual one. Nothing in here changes a rule, or what anyone else sees. */
const CHOICES = {
  board: ['green', 'blue', 'wood', 'grey'],
  pieces: ['classic', 'bold'],
  /** Whether a move waits until you say yes. */
  asks: [false, true],
  /** Whether you see where the piece you picked can go. */
  dots: [true, false],
  season: ['summer', 'autumn', 'winter', 'evening'],
  pace: ['normal', 'slow', 'fast'],
  /** Whether the turns you missed play out when you come back. */
  missed: [true, false],
  /** Whether a game tells you in words what you can do, for each one that does. */
  railsTips: [true, false],
  villageTips: [true, false],
  /** Whether a game and its chat each get a page of an open iPhone Duo. */
  pages: [false, true],
} as const;
export type Settings = { readonly [One in keyof typeof CHOICES]: (typeof CHOICES)[One][number] };

const KEPT_AS = 'settings';
const listeners = new Set<() => void>();
let chosen = settingsFrom(trying(() => localStorage.getItem(KEPT_AS)));

/** What was kept may come from another version of the app, so only what still is a choice counts. */
export function settingsFrom(kept: string | null): Settings {
  const before: Record<string, unknown> = trying(() => JSON.parse(kept ?? '{}')) ?? {};
  return Object.fromEntries(Object.entries(CHOICES).map(([name, choices]) => [name, (choices as readonly unknown[]).includes(before[name]) ? before[name] : choices[0]])) as unknown as Settings;
}

export const settings = (): Settings => chosen;

export function set(change: Partial<Settings>): void {
  chosen = { ...chosen, ...change };
  trying(() => localStorage.setItem(KEPT_AS, JSON.stringify(chosen)));
  for (const changed of listeners) changed();
}

export function onChoice(changed: () => void): () => void {
  listeners.add(changed);
  return () => listeners.delete(changed);
}

export const useSettings = (): Settings => useSyncExternalStore(onChoice, settings);
