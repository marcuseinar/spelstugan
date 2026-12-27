import { useSyncExternalStore } from 'react';
import type { Wishes } from '../shared/protocol';
import { post } from './api';
import { inApp, onIPhone } from './device';
import { trying } from './kept';
import { go, urlOf } from './route';

/** What this device tells you about, or why it can't. */
export type Telling = Wishes | 'blocked' | 'home-screen-first' | 'impossible';

const NOTHING: Wishes = { turns: false, messages: false };
const KEPT_AS = 'told-about';
const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const listeners = new Set<() => void>();
let telling: Telling = 'impossible';

export function useTelling(): Telling {
  return useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => telling,
  );
}

const registered = async (): Promise<ServiceWorkerRegistration | undefined> => (possible ? navigator.serviceWorker.getRegistration() : undefined);
const subscribed = async (): Promise<PushSubscription | null> => (await (await registered())?.pushManager.getSubscription()) ?? null;
/** What a device that can be reached wants to hear about. At first there were only turns. */
const wished = (): Wishes => ({ turns: true, messages: false, ...(trying(() => JSON.parse(localStorage.getItem(KEPT_AS) ?? '{}')) as Partial<Wishes> | null) });

async function look(): Promise<void> {
  if (!possible) telling = onIPhone && !inApp ? 'home-screen-first' : 'impossible';
  else if (Notification.permission === 'denied') telling = 'blocked';
  else telling = Notification.permission === 'granted' && (await subscribed()) ? wished() : NOTHING;
  for (const listener of listeners) listener();
}

/** Gives every group here the address of this device again. It can change, and a group can be new. */
export async function renew(): Promise<void> {
  const address = await subscribed();
  if (address) await post('/mine/push', { address, ...wished() });
}

let ready: Promise<[Awaited<ReturnType<typeof post<{ key: string }>>>, ServiceWorkerRegistration]> | null = null;

/** Fetches what turning it on needs, because an iPhone won't wait long after a tap. */
export function prepare(): void {
  if (!possible || ready) return;
  ready = Promise.all([post<{ key: string }>('/push-key'), navigator.serviceWorker.register('/sw.js')]);
  ready.catch(() => (ready = null));
}

/** Turns one of them on or off. To be called from a tap. Returns the problem, if there was one. */
export async function wishFor(what: keyof Wishes, on: boolean): Promise<string | null> {
  prepare();
  const before = typeof telling === 'object' ? telling : NOTHING;
  const wishes = { ...before, [what]: on };
  try {
    if (!wishes.turns && !wishes.messages) {
      await (await subscribed())?.unsubscribe();
      await post('/mine/push', { address: null });
      return null;
    }
    // First of all, and before any waiting: a phone only asks in answer to a tap.
    if ((await Notification.requestPermission()) !== 'granted') return "Then we won't. You can change that in the settings of your device.";
    const [answer] = await ready!;
    if ('problem' in answer) {
      ready = null;
      return answer.problem;
    }
    const known = before.turns || before.messages ? await subscribed() : null;
    const address = known ?? (await subscribe(answer.ok.key));
    const told = await post('/mine/push', { address, ...wishes });
    if ('problem' in told) {
      if (!known) await address.unsubscribe();
      return told.problem;
    }
    trying(() => localStorage.setItem(KEPT_AS, JSON.stringify(wishes)));
    return null;
  } catch {
    return "That didn't work on this device. Try again later.";
  } finally {
    await look();
  }
}

async function subscribe(applicationServerKey: string): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe(); // An old one can be tied to another key.
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
}

/** The number on the app's icon. */
export function showWaiting(count: number): void {
  if ('setAppBadge' in navigator) void navigator.setAppBadge(count).catch(() => {});
}

const DECLINED = 'told-no';
export const declined = (): boolean => trying(() => localStorage.getItem(DECLINED)) !== null;
export const decline = (): void => void trying(() => localStorage.setItem(DECLINED, 'yes'));

/** Once, when the app starts. */
export function startTelling(): void {
  void look();
  if (!possible) return;
  void renew();
  // Whoever is looking at the app can see what is new.
  const tidy = async (): Promise<void> => {
    if (document.visibilityState !== 'visible') return;
    for (const notification of (await (await registered())?.getNotifications()) ?? []) notification.close();
  };
  document.addEventListener('visibilitychange', () => void tidy());
  void tidy();
  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    const { pathname, hash } = urlOf(String(data?.show)) ?? location;
    if (pathname + hash !== location.pathname) go(pathname + hash, { replace: pathname === location.pathname });
  });
  navigator.serviceWorker.startMessages();
}
