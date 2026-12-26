import { useSyncExternalStore } from 'react';
import { post } from './api';
import { inApp, onIPhone } from './device';
import { trying } from './kept';
import { go } from './route';

/** Whether this device tells you when it's your turn, or why it doesn't. */
export type Telling = 'on' | 'off' | 'blocked' | 'home-screen-first' | 'impossible';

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

async function look(): Promise<void> {
  if (!possible) telling = onIPhone && !inApp ? 'home-screen-first' : 'impossible';
  else if (Notification.permission === 'denied') telling = 'blocked';
  else telling = Notification.permission === 'granted' && (await subscribed()) ? 'on' : 'off';
  for (const listener of listeners) listener();
}

/** Gives every group here the address of this device again. It can change, and a group can be new. */
export async function renew(): Promise<void> {
  const address = await subscribed();
  if (address) await post('/mine/push', { address });
}

let ready: Promise<[Awaited<ReturnType<typeof post<{ key: string }>>>, ServiceWorkerRegistration]> | null = null;

/** Fetches what turning it on needs, because an iPhone won't wait long after a tap. */
export function prepare(): void {
  if (!possible || ready) return;
  ready = Promise.all([post<{ key: string }>('/push-key'), navigator.serviceWorker.register('/sw.js')]);
  ready.catch(() => (ready = null));
}

/** To be called from a tap. Returns what to say about how it went. */
export async function turnOn(): Promise<string> {
  prepare();
  try {
    // First of all, and before any waiting: a phone only asks in answer to a tap.
    if ((await Notification.requestPermission()) !== 'granted') return "Then we won't. You can change that in the settings of your device.";
    const [answer] = await ready!;
    if ('problem' in answer) {
      ready = null;
      return answer.problem;
    }
    const { pushManager } = await navigator.serviceWorker.ready;
    await (await pushManager.getSubscription())?.unsubscribe(); // An old one can be tied to another key.
    const address = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: answer.ok.key });
    const told = await post('/mine/push', { address });
    if (!('problem' in told)) return "We'll tell you when it's your turn.";
    await address.unsubscribe();
    return told.problem;
  } catch {
    return "That didn't work on this device. Try again later.";
  } finally {
    await look();
  }
}

export async function turnOff(): Promise<void> {
  await (await subscribed())?.unsubscribe();
  await post('/mine/push', { address: null });
  await look();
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
  // Whoever is looking at the app can see whose turn it is.
  const tidy = async (): Promise<void> => {
    if (document.visibilityState !== 'visible') return;
    for (const notification of (await (await registered())?.getNotifications()) ?? []) notification.close();
  };
  document.addEventListener('visibilitychange', () => void tidy());
  void tidy();
  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    const path = URL.parse(data?.show)?.pathname;
    if (path && path !== location.pathname) go(path);
  });
  navigator.serviceWorker.startMessages();
}
