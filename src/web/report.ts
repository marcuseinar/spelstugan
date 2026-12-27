import { describe } from '../shared/trouble';
import { post } from './api';
import { trying } from './kept';

const KEPT_AS = 'reported';
const VERSION: string = import.meta.env.APP_VERSION;
const told = new Map<string, Promise<string | null>>();

/**
 * Lets whoever makes the app know that something went wrong. We keep no logs, so nobody hears of it otherwise.
 * A device says the same thing once per version. Gives what was sent, or null when that wasn't possible.
 */
export function report(what: string, error: unknown): Promise<string | null> {
  const trouble = { what, ...describe(error), version: VERSION };
  const key = [what, trouble.error, trouble.where].join('\n');
  const sending = told.get(key) ?? send(key, trouble);
  told.set(key, sending);
  return sending;
}

async function send(key: string, trouble: object): Promise<string | null> {
  const kept = trying(() => JSON.parse(localStorage.getItem(KEPT_AS) ?? '{}')) as { version?: string; sent?: Record<string, string> } | null;
  const before = (kept?.version === VERSION && kept.sent) || {};
  if (before[key]) return before[key];
  const answer = await post<{ sent: string | null }>('/trouble', trouble);
  const sent = 'ok' in answer ? answer.ok.sent : null;
  if (sent === null) told.delete(key); // Worth another try.
  else trying(() => localStorage.setItem(KEPT_AS, JSON.stringify({ version: VERSION, sent: { ...before, [key]: sent } })));
  return sent;
}

/** Also tells about what fails without anyone seeing it, if it was us. */
export function startReporting(): void {
  const unseen = (error: unknown): void => {
    if (describe(error).where !== '') void report('Something failed that nobody saw', error);
  };
  addEventListener('error', ({ error }) => unseen(error));
  addEventListener('unhandledrejection', ({ reason }) => unseen(reason));
}
