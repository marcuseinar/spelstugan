import type { Mine } from '../shared/protocol';
import { LIMITS } from '../shared/protocol';
import type { Entry, Group } from './group';
import { groupWith, mayStartGroup } from './groups';
import { cleanLine, parsePicture, parseTrouble } from './input';
import { parseAddress } from './push';
import { randomCode } from './secrets';
import { deviceFrom, report, reportOurs } from './trouble';

export { Group } from './group';

export interface Env {
  readonly GROUPS: DurableObjectNamespace<Group>;
  readonly JURISDICTION: string;
  /** Made by tools/push-keys.mjs. Without it there are no notifications. */
  readonly PUSH_KEYS?: string;
  /** The group that hears what goes wrong in the app: its id, or any link to it. Secret, because everyone can read this code. Without it nobody hears. */
  readonly REPORTS?: string;
  /** The landscapes that Bygden is played on, as land.ts writes them. Secret, because they are from a game in a box and not ours to publish. Without it Bygden is played on our own. */
  readonly LANDSCAPES?: string;
}

const GROUP_ROUTE = /^\/api\/groups\/([a-z0-9]{12})\/(invite|join|device|live)$/;
const PICTURE_ROUTE = /^\/api\/groups\/([a-z0-9]{12})\/pictures\/[a-z0-9]{16}$/;
const LOGIN_COOKIE = /(?:^|;\s*)__Host-login-([a-z0-9]{12})=([a-z0-9]{32})(?=;|$)/g;
const LOGIN_LIFETIME = 400 * 24 * 60 * 60; // the longest a browser will keep a cookie
const LARGEST_BODY = 2000;
const LARGEST_PICTURE = 100_000; // most take 10 to 20 thousand characters (see Picture.tsx)
const PICTURE_LIFETIME = 30 * 24 * 60 * 60; // on a friend's device. A new picture gets a new address.
const MOST_GROUPS = 40; // a free Worker may ask 50 others per request

export default {
  async fetch(request, env, ctx) {
    try {
      return await answer(request, env);
    } catch (error) {
      ctx.waitUntil(reportOurs(env, error));
      return problem(500, 'Something went wrong. Try again.');
    }
  },
} satisfies ExportedHandler<Env>;

async function answer(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  // A page doesn't say where it comes from when it asks for a picture. The login does: a browser only sends that from our own pages.
  const [, home] = PICTURE_ROUTE.exec(url.pathname) ?? [];
  if (home !== undefined && request.method === 'GET') return showPicture(request, env, home, url.pathname);

  // Everything else changes something or opens a live connection, so only our own pages may ask.
  if (request.headers.get('origin') !== url.origin) return problem(403, 'Open the app itself to do that.');

  if (url.pathname === '/api/groups' && request.method === 'POST') return startGroup(request, env);

  if (url.pathname === '/api/groups/mine' && request.method === 'POST') return myGroups(request, env);

  if (url.pathname === '/api/groups/mine/codes' && request.method === 'POST') return codesForMine(request, env);

  if (url.pathname === '/api/groups/mine/push' && request.method === 'POST') return reachMe(request, env);

  if (url.pathname === '/api/groups/mine/picture' && request.method === 'POST') return changePicture(request, env);

  if (url.pathname === '/api/groups/trouble' && request.method === 'POST') {
    const trouble = parseTrouble(await readBody(request));
    return Response.json({ sent: trouble && (await report(env, trouble, deviceFrom(request.headers.get('user-agent') ?? ''))) });
  }

  if (url.pathname === '/api/groups/push-key' && request.method === 'POST') {
    return env.PUSH_KEYS ? Response.json({ key: env.PUSH_KEYS.split('.')[0] }) : problem(404, "Notifications don't work here yet.");
  }

  const [, id, action] = GROUP_ROUTE.exec(url.pathname) ?? [];
  if (id === undefined) return problem(404, 'There is nothing here.');
  const group = groupWith(env, id);

  if (action === 'live') {
    if (request.headers.get('upgrade') !== 'websocket') return problem(426, 'This address is for live connections.');
    return group.fetch(new Request(request, { headers: { upgrade: 'websocket', 'x-login': loginsOf(request).get(id) ?? '' } }));
  }

  if (request.method !== 'POST') return problem(405, 'That is not possible here.');
  const body = await readBody(request);
  const code = typeof body?.code === 'string' ? body.code : '';

  if (action === 'invite') {
    const preview = await group.preview(code, loginsOf(request).get(id) ?? '');
    return preview === null ? problem(404, 'This invite no longer works. Ask for a new link.') : Response.json(preview);
  }
  if (action === 'device') return signedIn(id, await group.addDevice(code));

  const name = cleanLine(body?.name, LIMITS.name);
  if (name === null) return problem(400, `Pick a name of up to ${LIMITS.name} characters.`);
  return arrive(request, env, id, await group.join(code, name));
}

async function startGroup(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const groupName = cleanLine(body?.group, LIMITS.groupName);
  const name = cleanLine(body?.name, LIMITS.name);
  if (groupName === null || name === null) return problem(400, 'Give the group a name, and yourself one too.');
  if (!(await mayStartGroup(env))) return problem(429, 'Too many groups were started today. Try again tomorrow.');
  const id = randomCode(12);
  return arrive(request, env, id, await groupWith(env, id).create(groupName, name));
}

/** What each group this browser is signed in to answers, unless it is null. One group in trouble doesn't keep you from the others. */
async function askMine<T>(request: Request, env: Env, ask: (group: ReturnType<typeof groupWith>, login: string, id: string) => Promise<T | null>): Promise<T[]> {
  const answers = await Promise.allSettled([...loginsOf(request)].slice(0, MOST_GROUPS).map(([id, login]) => ask(groupWith(env, id), login, id)));
  const given = answers.flatMap((answer) => (answer.status === 'fulfilled' && answer.value !== null ? [answer.value] : []));
  const failed = answers.find((answer) => answer.status === 'rejected');
  if (failed && given.length === 0) throw failed.reason;
  if (failed) await reportOurs(env, failed.reason);
  return given;
}

/** The groups this browser is signed in to. Logins that no longer work are cleared away, and the others last for another 400 days. */
async function myGroups(request: Request, env: Env): Promise<Response> {
  const headers = new Headers();
  const groups = await askMine<Mine>(request, env, async (group, login, id) => {
    const isIn = await group.knows(login);
    headers.append('set-cookie', isIn ? loginCookie(id, login, LOGIN_LIFETIME) : loginCookie(id, '', 0));
    return isIn ? { id } : null;
  });
  return Response.json(groups, { headers });
}

/** One code for each group this browser is signed in to, so that all of them can move to another place at once. */
async function codesForMine(request: Request, env: Env): Promise<Response> {
  const codes = await askMine(request, env, async (group, login, id) => {
    const code = await group.codeFor(login);
    return code && { group: id, code };
  });
  return Response.json(codes);
}

/** Tells every group this browser is signed in to where it can be reached and what about, or that it doesn't want to be. */
async function reachMe(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const address = parseAddress(body?.address);
  if (address === null && body?.address !== null) return problem(400, "This browser's notifications don't work with this app.");
  const wishes = { turns: body?.turns !== false, messages: body?.messages === true }; // Turns were all there was at first.
  const { origin } = new URL(request.url);
  await askMine(request, env, (group, login, id) => group.reachAt(address, wishes, login, `${origin}/g/${id}`));
  return Response.json({});
}

async function showPicture(request: Request, env: Env, id: string, address: string): Promise<Response> {
  const jpeg = await groupWith(env, id).pictureAt(address, loginsOf(request).get(id) ?? '');
  if (jpeg === null) return problem(404, 'There is no picture here.');
  return new Response(jpeg, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': `private, max-age=${PICTURE_LIFETIME}, immutable`,
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
    },
  });
}

/** Shows your new picture in every group this browser is signed in to, or takes it away in all of them. */
async function changePicture(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request, LARGEST_PICTURE);
  const jpeg = parsePicture(body?.picture);
  if (jpeg === null && body?.picture !== null) return problem(400, "That picture can't be used. Try another one.");
  await askMine(request, env, (group, login, id) => group.setPicture(jpeg, newAddressIn(id), login));
  return Response.json({});
}

/** Lets someone in, with the picture they already have in another group. */
async function arrive(request: Request, env: Env, id: string, entry: Entry): Promise<Response> {
  if ('token' in entry) await bringPicture(request, env, id, entry.token).catch(() => {}); // They are in, with or without it.
  return signedIn(id, entry);
}

async function bringPicture(request: Request, env: Env, id: string, login: string): Promise<void> {
  const [jpeg] = await askMine(request, env, (group, there) => group.pictureOf(there));
  if (jpeg) await groupWith(env, id).setPicture(jpeg, newAddressIn(id), login);
}

const newAddressIn = (id: string): string => `/api/groups/${id}/pictures/${randomCode(16)}`;

function signedIn(id: string, entry: Entry): Response {
  if ('refused' in entry) return problem(409, entry.refused);
  return Response.json({ id }, { headers: { 'set-cookie': loginCookie(id, entry.token, LOGIN_LIFETIME) } });
}

function loginCookie(id: string, login: string, lifetime: number): string {
  return `__Host-login-${id}=${login}; Path=/; Max-Age=${lifetime}; HttpOnly; Secure; SameSite=Strict`;
}

/** Group id to login, for every group this browser is signed in to. */
function loginsOf(request: Request): Map<string, string> {
  const cookies = request.headers.get('cookie') ?? '';
  return new Map(Array.from(cookies.matchAll(LOGIN_COOKIE), ([, id, login]) => [id as string, login as string]));
}

/** What was sent along, or null if that makes no sense. Stops reading once it is too much. */
async function readBody(request: Request, largest = LARGEST_BODY): Promise<Record<string, unknown> | null> {
  let raw = '';
  for await (const part of request.body?.pipeThrough(new TextDecoderStream()) ?? []) {
    raw += part;
    if (raw.length > largest) return null;
  }
  try {
    const body: unknown = JSON.parse(raw);
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const problem = (status: number, reason: string): Response => Response.json({ reason }, { status });
