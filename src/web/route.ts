import { useSyncExternalStore } from 'react';

/** Signs in to a group, once. */
export interface Code {
  readonly group: string;
  readonly code: string;
}

export type Route =
  | { readonly at: 'start' }
  | { readonly at: 'home'; readonly codes: readonly Code[] }
  | { readonly at: 'join' | 'device'; readonly group: string; readonly code: string }
  | { readonly at: 'group'; readonly group: string; readonly channel: number | null };

const PATHS = { join: 'j', device: 'd' } as const;

/** Codes sit after the #, which browsers never send, so they stay out of logs and link previews. */
export function linkTo(at: keyof typeof PATHS, group: string, code: string): string {
  return `${location.origin}/${PATHS[at]}/${group}#${code}`;
}

/**
 * Where the app on the Home Screen starts. These codes are not after the #, because it isn't certain
 * that an iPhone keeps that part when it saves a page. Only the app itself uses them, so a preview can't.
 */
export const homeLink = (codes: readonly Code[]): string => `/home?in=${codes.map(({ group, code }) => `${group}.${code}`).join()}`;

export function parseRoute(url: URL): Route {
  if (url.pathname === '/home') {
    const codes = (url.searchParams.get('in') ?? '').matchAll(/([a-z0-9]{12})\.([a-z0-9]{16})/g);
    return { at: 'home', codes: Array.from(codes, ([, group, code]) => ({ group: group as string, code: code as string })) };
  }
  const [, kind, group, channel] = /^\/([gjd])\/([a-z0-9]{12})(?:\/(\d+))?\/?$/.exec(url.pathname) ?? [];
  if (group === undefined) return { at: 'start' };
  if (kind === 'g') return { at: 'group', group, channel: channel === undefined ? null : Number(channel) };
  return { at: kind === PATHS.join ? 'join' : 'device', group, code: url.hash.slice(1) };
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
