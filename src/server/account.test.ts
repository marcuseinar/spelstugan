import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Env } from './index';
import { hash } from './secrets';
import { annasGroup, cookieOf, ORIGIN, Phone, post } from './testing';

const { GROUPS } = env as unknown as Env;

interface About {
  readonly signedIn: boolean;
  readonly passkeys: number;
  readonly groups: readonly { readonly id: string; readonly name: string }[];
}

const about = async (cookie: string): Promise<About> => (await post('/api/me', {}, cookie)).json<About>();

const encode = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const join = (...parts: readonly (Uint8Array | readonly number[])[]): Uint8Array => new Uint8Array(parts.flatMap((part) => [...part]));
const digest = async (bytes: Uint8Array): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));

/** What a phone does behind Face ID, small enough to read. */
class SoftPasskey {
  readonly id = crypto.getRandomValues(new Uint8Array(16));
  account = '';

  private constructor(private readonly keys: CryptoKeyPair) {}

  static async make(): Promise<SoftPasskey> {
    return new SoftPasskey((await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair);
  }

  async save(cookie: string): Promise<Response> {
    const options = await (await post('/api/passkey/new', { name: 'Anna' }, cookie)).json<{ challenge: string; user: { id: string } }>();
    this.account = options.user.id;
    const [x, y] = await this.point();
    const key = join([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 32], x, [0x22, 0x58, 32], y);
    const data = join(await this.site(ORIGIN), [0x45, 0, 0, 0, 0], new Uint8Array(16), [0, 16], this.id, key);
    const attestation = join([0xa3, 0x63], text('fmt'), [0x64], text('none'), [0x67], text('attStmt'), [0xa0, 0x68], text('authData'), [0x58, data.length], data);
    const response = { clientDataJSON: encode(this.client('webauthn.create', options.challenge, ORIGIN)), attestationObject: encode(attestation) };
    return post('/api/passkey/save', { response: { ...this.credential(), response } }, cookie);
  }

  async answer(origin = ORIGIN): Promise<object> {
    const { challenge } = await (await post('/api/passkey/ask', {})).json<{ challenge: string }>();
    const client = this.client('webauthn.get', challenge, origin);
    const data = join(await this.site(origin), [0x05, 0, 0, 0, 0]);
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.keys.privateKey, join(data, await digest(client))));
    const number = (bytes: Uint8Array): Uint8Array => {
      const short = bytes.slice(bytes.findIndex((byte) => byte !== 0));
      const positive = short[0]! >= 0x80 ? join([0], short) : short;
      return join([2, positive.length], positive);
    };
    const [r, s] = [number(raw.slice(0, 32)), number(raw.slice(32))];
    const signature = join([0x30, r.length + s.length], r, s);
    return {
      ...this.credential(),
      response: { clientDataJSON: encode(client), authenticatorData: encode(data), signature: encode(signature), userHandle: this.account },
    };
  }

  private async point(): Promise<[Uint8Array, Uint8Array]> {
    const raw = new Uint8Array((await crypto.subtle.exportKey('raw', this.keys.publicKey)) as ArrayBuffer);
    return [raw.slice(1, 33), raw.slice(33)];
  }

  private readonly site = (origin: string): Promise<Uint8Array> => digest(text(new URL(origin).hostname));
  private readonly client = (type: string, challenge: string, origin: string): Uint8Array => text(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  private readonly credential = () => ({ id: encode(this.id), rawId: encode(this.id), type: 'public-key', clientExtensionResults: {} });
}

const signIn = (response: object, cookie = ''): Promise<Response> => post('/api/passkey/sign-in', { response }, cookie);

async function annaWithPasskey() {
  const group = await annasGroup();
  const passkey = await SoftPasskey.make();
  expect((await passkey.save(group.cookie)).status).toBe(200);
  return { ...group, passkey };
}

describe('an account', () => {
  it('comes with your first group, and holds every group after that', async () => {
    const { id, cookie, welcome } = await annasGroup();
    const second = await post('/api/groups', { group: 'Family', name: 'Mum' }, cookie);
    expect(second.headers.get('set-cookie')).toBeNull();
    const other = await annasGroup();
    await post(`/api/groups/${other.id}/join`, { code: other.welcome.invite, name: 'Bo' }, cookie);
    expect(welcome.you).toBe(1);
    expect(await about(cookie)).toMatchObject({ signedIn: true, passkeys: 0, groups: [{ id }, { name: 'Family' }, { id: other.id }] });
  });

  it('disappears with your last group, unless you can come back with a passkey', async () => {
    const { anna, cookie } = await annasGroup();
    anna.send({ type: 'leave', erase: false });
    await anna.closed;
    expect(await about(cookie)).toMatchObject({ signedIn: false, groups: [] });

    const kept = await annaWithPasskey();
    kept.anna.send({ type: 'leave', erase: false });
    await kept.anna.closed;
    expect(await about(kept.cookie)).toMatchObject({ signedIn: true, passkeys: 1, groups: [] });
    expect((await post('/api/me/delete', {}, kept.cookie)).status).toBe(200);
    expect((await signIn(await kept.passkey.answer())).status).toBe(404);
  });

  it('is not deleted while you are in a group', async () => {
    const { cookie } = await annasGroup();
    expect((await post('/api/me/delete', {}, cookie)).status).toBe(409);
    expect((await about(cookie)).signedIn).toBe(true);
  });

  it('moves to another device with a link that works once', async () => {
    const { id, cookie } = await annasGroup();
    const { code } = await (await post('/api/code/new', {}, cookie)).json<{ code: string }>();
    const second = cookieOf(await post('/api/code/use', { code }));
    expect((await (await Phone.open(id, second)).next('welcome')).you).toBe(1);
    expect((await post('/api/code/use', { code })).status).toBe(409);
  });

  it('can not be swapped for someone else’s by opening their link', async () => {
    const { cookie } = await annasGroup();
    const { cookie: eve } = await annasGroup();
    const { code } = await (await post('/api/code/new', {}, eve)).json<{ code: string }>();
    expect((await post('/api/code/use', { code }, cookie)).status).toBe(409);
  });

  it('takes over a sign-in from before there were accounts, on every device', async () => {
    const { id } = await annasGroup();
    const logins = ['a'.repeat(32), 'b'.repeat(32)];
    await runInDurableObject(GROUPS.get(GROUPS.idFromName(id)), async (_, { storage }) => {
      storage.sql.exec('UPDATE members SET account = NULL');
      for (const login of logins) storage.sql.exec('INSERT INTO logins (hash, member, created) VALUES (?, 1, 0)', await hash(login));
    });
    for (const login of logins) {
      const response = await post('/api/me', {}, `__Host-login-${id}=${login}`);
      expect(await response.json()).toMatchObject({ signedIn: true, groups: [{ id }] });
      const cookies = response.headers.getSetCookie();
      expect(cookies[0]).toContain(`__Host-login-${id}=; Path=/; Max-Age=0`);
      expect((await (await Phone.open(id, cookies[1]!.split(';')[0]!)).next('welcome')).you).toBe(1);
    }
    expect((await about(`__Host-login-${id}=${'c'.repeat(32)}`)).signedIn).toBe(false);
  });
});

describe('a passkey', () => {
  it('signs you in as yourself on another device, in all your groups', async () => {
    const { id, passkey } = await annaWithPasskey();
    const elsewhere = cookieOf(await signIn(await passkey.answer()));
    expect(await about(elsewhere)).toMatchObject({ passkeys: 1, groups: [{ id }] });
    expect((await (await Phone.open(id, elsewhere)).next('welcome')).you).toBe(1);
    await post('/api/me/sign-out', {}, elsewhere);
    expect((await about(elsewhere)).signedIn).toBe(false);
  });

  it('is refused when its answer is used twice, forged, or meant for another site', async () => {
    const { passkey } = await annaWithPasskey();
    const answer = await passkey.answer();
    expect((await signIn(answer)).status).toBe(200);
    expect((await signIn(answer)).status).toBe(400);

    const forger = await SoftPasskey.make();
    forger.id.set(passkey.id);
    forger.account = passkey.account;
    expect((await signIn(await forger.answer())).status).toBe(400);
    expect((await signIn(await passkey.answer('https://evil.test'))).status).toBe(400);
    expect((await signIn({})).status).toBe(404);
  });

  it('can only be added by someone who is signed in', async () => {
    expect((await post('/api/passkey/new', { name: 'Eve' })).status).toBe(401);
  });

  it('brings along a group you joined here before signing in', async () => {
    const { id, passkey } = await annaWithPasskey();
    const other = await annasGroup();
    const { cookie } = await other.arrive('Anna again');
    const signedIn = cookieOf(await signIn(await passkey.answer(), cookie));
    expect((await about(signedIn)).groups.map((group) => group.id)).toEqual([id, other.id]);
    expect((await (await Phone.open(other.id, signedIn)).next('welcome')).you).toBe(2);
    expect((await about(cookie)).signedIn).toBe(false);
  });
});
