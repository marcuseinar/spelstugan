import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { LIMITS } from '../shared/protocol';
import type { Account } from './account';
import type { Group } from './group';
import { cleanLine } from './input';
import type { Challenge } from './passkeys';
import { checkSaved, checkSignIn, claimedAccount, optionsToSave, optionsToSignIn } from './passkeys';
import { randomCode } from './secrets';

export { Account } from './account';
export { Group } from './group';
export { Challenge } from './passkeys';

export interface Env {
  readonly ACCOUNTS: DurableObjectNamespace<Account>;
  readonly CHALLENGES: DurableObjectNamespace<Challenge>;
  readonly GROUPS: DurableObjectNamespace<Group>;
  readonly JURISDICTION: string;
}

/** Who is asking: their account, and the session of this browser. */
interface Me {
  readonly id: string;
  readonly token: string;
}

type Body = Record<string, unknown> | null;

const GROUP_ROUTE = /^\/api\/groups\/([a-z0-9]{12})\/(invite|join|live)$/;
const SESSION_COOKIE = /(?:^|;\s*)__Host-me=([a-z0-9]{16})\.([a-z0-9]{32})(?=;|$)/;
const SESSION_LIFETIME = 400 * 24 * 60 * 60; // the longest a browser will keep a cookie
const CODE_LIFETIME = 10 * 60_000;
const HOME_SCREEN_CODE_LIFETIME = 24 * 60 * 60_000; // people don't always open a new icon at once
const LARGEST_BODY = 8000;
const MOST_GROUPS = 40; // a free Worker may ask 50 others per request

export default {
  async fetch(request, env) {
    const { origin, pathname } = new URL(request.url);
    // Everything here changes something or opens a live connection, so only our own pages may ask.
    if (request.headers.get('origin') !== origin) return problem(403, 'Open the app itself to do that.');
    const me = await whoIs(request, env);

    const [, group, action] = GROUP_ROUTE.exec(pathname) ?? [];
    if (group !== undefined && action === 'live') {
      if (request.headers.get('upgrade') !== 'websocket') return problem(426, 'This address is for live connections.');
      return groupWith(env, group).fetch(new Request(request, { headers: { upgrade: 'websocket', 'x-account': me?.id ?? '' } }));
    }

    if (request.method !== 'POST') return problem(405, 'That is not possible here.');
    const body = await readBody(request);
    if (group !== undefined) return action === 'invite' ? invitation(env, me, group, body) : joinGroup(env, me, group, body);

    switch (pathname) {
      case '/api/groups':
        return startGroup(env, me, body);
      case '/api/me':
        return aboutMe(env, me, request);
      case '/api/code/use':
        return useCode(env, me, body);
      case '/api/passkey/ask': {
        const options = await optionsToSignIn(origin);
        await challengeWith(env, options.challenge).issue('sign in');
        return Response.json(options);
      }
      case '/api/passkey/sign-in':
        return signIn(env, me, origin, body?.response as AuthenticationResponseJSON | undefined);
    }

    if (me === null) return problem(401, 'Sign in first.');
    const account = accountWith(env, me.id);
    switch (pathname) {
      case '/api/code/new': {
        const code = await account.newCode(body?.home === true ? HOME_SCREEN_CODE_LIFETIME : CODE_LIFETIME);
        return Response.json({ code: `${me.id}.${code}` });
      }
      case '/api/passkey/new': {
        const options = await optionsToSave(origin, me.id, cleanLine(body?.name, LIMITS.name) ?? 'Spelstugan', (await account.about()).passkeys);
        await challengeWith(env, options.challenge).issue(me.id);
        return Response.json(options);
      }
      case '/api/passkey/save': {
        const passkey = await checkSaved(origin, body?.response as RegistrationResponseJSON, (challenge) => challengeWith(env, challenge).use(me.id));
        if (passkey === null) return problem(400, "Your passkey couldn't be saved. Try again.");
        await account.savePasskey(passkey);
        return Response.json({});
      }
      case '/api/me/sign-out':
        await account.close(me.token);
        return Response.json({}, { headers: { 'set-cookie': SIGNED_OUT } });
      case '/api/me/delete':
        if ((await aboutGroups(env, me)).groups.length > 0) return problem(409, 'Leave your groups first.');
        await account.delete();
        return Response.json({}, { headers: { 'set-cookie': SIGNED_OUT } });
    }
    return problem(404, 'There is nothing here.');
  },
} satisfies ExportedHandler<Env>;

// ---- Groups ---------------------------------------------------------------

async function startGroup(env: Env, me: Me | null, body: Body): Promise<Response> {
  const groupName = cleanLine(body?.group, LIMITS.groupName);
  const name = cleanLine(body?.name, LIMITS.name);
  if (groupName === null || name === null) return problem(400, 'Give the group a name, and yourself one too.');
  const group = randomCode(12);
  const account = me?.id ?? randomCode(16);
  await groupWith(env, group).create(groupName, name, account);
  return cameIn(env, me, account, group);
}

async function invitation(env: Env, me: Me | null, group: string, body: Body): Promise<Response> {
  const preview = await groupWith(env, group).preview(String(body?.code), me?.id ?? '');
  if (preview === null) return problem(404, 'This invite no longer works. Ask for a new link.');
  return Response.json({ ...preview, signedIn: me !== null });
}

async function joinGroup(env: Env, me: Me | null, group: string, body: Body): Promise<Response> {
  const name = cleanLine(body?.name, LIMITS.name);
  if (name === null) return problem(400, `Pick a name of up to ${LIMITS.name} characters.`);
  const account = me?.id ?? randomCode(16);
  const refused = await groupWith(env, group).join(String(body?.code), name, account);
  return refused === null ? cameIn(env, me, account, group) : problem(409, refused);
}

/** Nobody has to sign up: whoever comes in without an account gets one along the way. */
async function cameIn(env: Env, me: Me | null, id: string, group: string): Promise<Response> {
  const account = accountWith(env, id);
  const headers = me === null ? { 'set-cookie': sessionCookie(id, await account.open()) } : undefined;
  await account.addGroups([group]);
  return Response.json({ id: group }, { headers });
}

// ---- Me -------------------------------------------------------------------

async function whoIs(request: Request, env: Env): Promise<Me | null> {
  const [, id, token] = SESSION_COOKIE.exec(request.headers.get('cookie') ?? '') ?? [];
  if (id === undefined || token === undefined) return null;
  return (await accountWith(env, id).has(token)) ? { id, token } : null;
}

async function aboutMe(env: Env, known: Me | null, request: Request): Promise<Response> {
  const headers = new Headers();
  const me = known ?? (await adopt(env, request, headers));
  if (me === null) return Response.json({ signedIn: false, passkeys: 0, groups: [] }, { headers });
  const about = await aboutGroups(env, me);
  if (about.groups.length + about.passkeys > 0) return Response.json({ signedIn: true, ...about }, { headers });
  // They left their last group and can't come back as themselves, so there is nothing left to keep.
  await accountWith(env, me.id).delete();
  headers.append('set-cookie', SIGNED_OUT);
  return Response.json({ signedIn: false, ...about }, { headers });
}

async function aboutGroups(env: Env, me: Me): Promise<{ groups: { id: string; name: string }[]; passkeys: number }> {
  const account = accountWith(env, me.id);
  const { groups, passkeys } = await account.about();
  const asked = await Promise.all(groups.slice(0, MOST_GROUPS).map(async (id) => ({ id, name: await groupWith(env, id).nameFor(me.id) })));
  const left = asked.filter(({ name }) => name === null).map(({ id }) => id);
  if (left.length > 0) await account.removeGroups(left);
  return { groups: asked.flatMap(({ id, name }) => (name === null ? [] : [{ id, name }])), passkeys: passkeys.length };
}

async function useCode(env: Env, me: Me | null, body: Body): Promise<Response> {
  // Someone else's link must not be able to take over a browser that is in use.
  if (me !== null) return problem(409, "You're already signed in on this device.");
  const [, id, code] = /^([a-z0-9]{16})\.([a-z0-9]{16})$/.exec(String(body?.code)) ?? [];
  const token = id === undefined || code === undefined ? null : await accountWith(env, id).openWith(code);
  if (id === undefined || token === null) return problem(409, 'This link has been used or is too old. Make a new one on your other device.');
  return Response.json({}, { headers: { 'set-cookie': sessionCookie(id, token) } });
}

async function signIn(env: Env, me: Me | null, origin: string, response: AuthenticationResponseJSON | undefined): Promise<Response> {
  const id = claimedAccount(response);
  const account = id === null ? null : accountWith(env, id);
  const passkey = response && account ? await account.passkey(String(response.id)) : null;
  if (!response || !id || !account || !passkey) return problem(404, "This passkey isn't in use here any more. You can delete it from your device.");
  const used = await checkSignIn(origin, response, passkey, (challenge) => challengeWith(env, challenge).use('sign in'));
  if (used === null) return problem(400, "That didn't work. Try again.");
  await account.savePasskey(used);
  if (me !== null) await bringAlong(env, me, id);
  return Response.json({}, { headers: { 'set-cookie': sessionCookie(id, await account.open()) } });
}

/** Someone who joined a group here before signing in keeps it, because without a passkey they could never get back to it. */
async function bringAlong(env: Env, me: Me, to: string): Promise<void> {
  const before = accountWith(env, me.id);
  const { groups, passkeys } = await before.about();
  if (me.id === to || passkeys.length > 0) return before.close(me.token);
  await Promise.all(groups.map((group) => groupWith(env, group).handOver(me.id, to)));
  await accountWith(env, to).addGroups(groups);
  await before.delete();
}

/** Until 26 December 2026 each group had its own sign-in. Turns those into an account. Can go once everyone has been back. */
async function adopt(env: Env, request: Request, headers: Headers): Promise<Me | null> {
  let id = randomCode(16);
  const groups: string[] = [];
  for (const [, group, login] of (request.headers.get('cookie') ?? '').matchAll(/(?:^|;\s*)__Host-login-([a-z0-9]{12})=([a-z0-9]{32})(?=;|$)/g)) {
    headers.append('set-cookie', `__Host-login-${group}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);
    const account = await groupWith(env, group as string).adopt(login as string, id);
    if (account === null) continue;
    if (groups.length === 0) id = account;
    if (account === id) groups.push(group as string);
  }
  if (groups.length === 0) return null;
  const token = await accountWith(env, id).open();
  await accountWith(env, id).addGroups(groups);
  headers.append('set-cookie', sessionCookie(id, token));
  return { id, token };
}

const sessionCookie = (id: string, token: string): string =>
  `__Host-me=${id}.${token}; Path=/; Max-Age=${SESSION_LIFETIME}; HttpOnly; Secure; SameSite=Strict`;
const SIGNED_OUT = '__Host-me=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict';

// ---- Plumbing ---------------------------------------------------------------

const accountWith = (env: Env, id: string) => named(env, env.ACCOUNTS, id);
const challengeWith = (env: Env, challenge: string) => named(env, env.CHALLENGES, challenge);
const groupWith = (env: Env, id: string) => named(env, env.GROUPS, id);

function named<T extends Rpc.DurableObjectBranded>(env: Env, all: DurableObjectNamespace<T>, name: string): DurableObjectStub<T> {
  // Local tools can't pin data to a region, so only the deployed app asks for it.
  const here = env.JURISDICTION ? all.jurisdiction(env.JURISDICTION as DurableObjectJurisdiction) : all;
  return here.get(here.idFromName(name));
}

async function readBody(request: Request): Promise<Body> {
  const raw = await request.text();
  if (raw.length > LARGEST_BODY) return null;
  try {
    const body: unknown = JSON.parse(raw);
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const problem = (status: number, reason: string): Response => Response.json({ reason }, { status });
