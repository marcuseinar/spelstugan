import { useSyncExternalStore } from 'react';

export type Route =
  | { readonly at: 'start' }
  | { readonly at: 'home' | 'device'; readonly code: string }
  | { readonly at: 'join'; readonly group: string; readonly code: string }
  | { readonly at: 'group'; readonly group: string; readonly channel: number | null };

/** Codes sit after the #, which browsers never send, so they stay out of logs and link previews. */
export const inviteLink = (group: string, code: string): string => `${location.origin}/j/${group}#${code}`;
export const deviceLink = (code: string): string => `${location.origin}/d#${code}`;

/**
 * Where the app on the Home Screen starts. This code is not after the #, because it isn't certain
 * that an iPhone keeps that part when it saves a page. Only the app itself uses it, so a preview can't.
 */
export const homeLink = (code: string): string => `/home?in=${code}`;

export function parseRoute(url: URL): Route {
  if (url.pathname === '/home') return { at: 'home', code: url.searchParams.get('in') ?? '' };
  if (url.pathname === '/d') return { at: 'device', code: url.hash.slice(1) };
  const [, kind, group, channel] = /^\/([gj])\/([a-z0-9]{12})(?:\/(\d+))?\/?$/.exec(url.pathname) ?? [];
  if (group === undefined) return { at: 'start' };
  if (kind === 'j') return { at: 'join', group, code: url.hash.slice(1) };
  return { at: 'group', group, channel: channel === undefined ? null : Number(channel) };
}

/** A pasted link, if it leads somewhere in this app. */
export function parseLink(text: string): string | null {
  const url = URL.parse(text.trim());
  if (url === null || url.origin !== location.origin || parseRoute(url).at === 'start') return null;
  return url.pathname + url.hash;
}

export function go(path: string, { replace = false } = {}): void {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}

export function useRoute(): Route {
  const href = useSyncExternalStore(onNavigate, () => location.href);
  return parseRoute(new URL(href));
}

function onNavigate(changed: () => void): () => void {
  addEventListener('popstate', changed);
  return () => removeEventListener('popstate', changed);
}
