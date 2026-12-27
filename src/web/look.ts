import { useSyncExternalStore } from 'react';
import { trying } from './kept';

/** Light or dark on this device, or whatever the device itself is set to. */
export const LOOKS = { system: 'System', light: 'Light', dark: 'Dark' } as const;
export type Look = keyof typeof LOOKS;

const KEPT_AS = 'look';
const DARK_DEVICE = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();
let chosen = lookFrom(trying(() => localStorage.getItem(KEPT_AS)));

export function lookFrom(kept: string | null): Look {
  return kept === 'light' || kept === 'dark' ? kept : 'system';
}

/** The media query that holds when the app is dark, for what can't follow our style sheet. */
export function darkWhen(look: Look): string {
  if (look === 'system') return DARK_DEVICE;
  return look === 'dark' ? 'all' : 'not all';
}

export function choose(look: Look): void {
  chosen = look;
  trying(() => localStorage.setItem(KEPT_AS, look));
  showLook();
  for (const changed of listeners) changed();
}

/** All the colours in style.css follow the color-scheme it sets for data-look. It can't be set from here: the build rewrites light-dark() for older browsers, and then only the style sheet counts. The strip where a phone shows the time follows index.html. */
export function showLook(): void {
  document.documentElement.dataset.look = chosen;
  // The two are for light and for dark. Which one counts is changed here, and their colours by Street.tsx.
  const [light, dark] = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (light) light.media = chosen === 'system' ? '(prefers-color-scheme: light)' : chosen === 'light' ? 'all' : 'not all';
  if (dark) dark.media = darkWhen(chosen);
}

export function useLook(): Look {
  return useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => chosen,
  );
}
