import type { Trouble } from '../shared/trouble';
import { describe } from '../shared/trouble';
import { groupWith } from './groups';
import type { Env } from './index';

/** Tells whoever makes the app what went wrong, in the group they chose for that. Gives what they were told, or null when nobody hears it. */
export async function report(env: Env, trouble: Trouble, device: string | null): Promise<string | null> {
  const [, id] = /(?:^|[\s/])([a-z0-9]{12})\b/.exec(env.REPORTS ?? '') ?? [];
  return id === undefined ? null : groupWith(env, id).hear(trouble, device);
}

/** The same, for what goes wrong here on the server. */
export async function reportOurs(env: Env, error: unknown): Promise<void> {
  const { retryable, durableObjectReset } = (error ?? {}) as { retryable?: boolean; durableObjectReset?: boolean };
  if (retryable || durableObjectReset) return; // Cloudflare moved something, or we have just delivered. The app tries again by itself.
  await report(env, { what: 'Something failed on the server', ...describe(error), version: '' }, null).catch(() => {});
}

/** Nothing failed, but they should know. The day goes with it, because what they know already isn't told again. */
export async function warn(env: Env, what: string): Promise<void> {
  await report(env, { what: `${new Date().toDateString()}: ${what}`, error: '', where: '', version: '' }, null).catch(() => {});
}

const DEVICES = { iPhone: 'iPhone', iPad: 'iPad', Android: 'Android', Macintosh: 'Mac', Windows: 'Windows', CrOS: 'Chromebook', Linux: 'Linux' };
// Most browsers also say they are Chrome or Safari, so those come last.
const BROWSERS = { SamsungBrowser: 'Samsung Internet', Edg: 'Edge', EdgA: 'Edge', EdgiOS: 'Edge', OPR: 'Opera', Firefox: 'Firefox', FxiOS: 'Firefox', CriOS: 'Chrome', Chrome: 'Chrome', Version: 'Safari' };

/** "iPhone with Safari 26": as much of what a browser says about itself as it takes to find a fault. */
export function deviceFrom(agent: string): string {
  const device = Object.entries(DEVICES).find(([sign]) => agent.includes(sign))?.[1] ?? 'Something else';
  const [browser] = Object.entries(BROWSERS).flatMap(([sign, name]) => {
    const version = new RegExp(`\\b${sign}/(\\d+)`).exec(agent)?.[1];
    return version === undefined ? [] : [`${name} ${version}`];
  });
  return browser === undefined ? device : `${device} with ${browser}`; // An app on an iPhone's Home Screen doesn't say.
}
