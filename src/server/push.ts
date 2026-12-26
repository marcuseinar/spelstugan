import { buildPushPayload } from '@block65/webcrypto-web-push';

/** Where a browser said it can be reached, and what to encrypt with so that only it can read what we send. */
export interface Address {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}

export interface Notice {
  readonly title: string;
  readonly body: string;
  /** Where a tap leads. */
  readonly navigate: string;
  /** A newer notice with the same tag takes the place of the older one, but not on an iPhone (webkit.org/b/258922). */
  readonly tag: string;
  readonly silent: boolean;
  readonly app_badge: string;
}

const WORTH_SENDING_FOR = 7 * 24 * 60 * 60; // a phone can be off for a while
// An address comes from a browser, so without this list anyone could have us send requests anywhere.
const SERVICES = /^(fcm\.googleapis\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;

export function parseAddress(value: unknown): Address | null {
  const { endpoint, keys } = (value ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== 'string' || typeof keys?.p256dh !== 'string' || typeof keys.auth !== 'string') return null;
  const url = URL.parse(endpoint);
  if (url?.protocol !== 'https:' || url.port !== '' || !SERVICES.test(url.hostname)) return null;
  if (!/^[\w-]{87}=?$/.test(keys.p256dh) || !/^[\w-]{22}(==)?$/.test(keys.auth)) return null;
  return { endpoint: url.href, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/** A device that was off only gets the newest notice on each topic. Returns false when it can't be reached there any more. */
export async function send(notice: Notice, topic: string, { endpoint, keys }: Address, signWith: string): Promise<boolean> {
  const [publicKey = '', privateKey = ''] = signWith.split('.');
  const request = await buildPushPayload(
    // The 8030 is what lets an iPhone show this by itself. Elsewhere public/sw.js does.
    { data: { web_push: 8030, notification: { ...notice } }, options: { ttl: WORTH_SENDING_FOR, urgency: 'high', topic } },
    { endpoint, keys, expirationTime: null },
    // Apple turns down a sender that isn't a real address.
    { subject: new URL(notice.navigate).origin, publicKey, privateKey },
  );
  const response = await fetch(endpoint, { ...request, redirect: 'manual' });
  await response.body?.cancel();
  return response.status !== 404 && response.status !== 410;
}
