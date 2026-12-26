import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Notice } from './push';
import { annasGroup, post } from './testing';

const BO = 2;
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const base64 = (raw: ArrayBuffer | Uint8Array): string => new Uint8Array(raw).toBase64({ alphabet: 'base64url', omitPadding: true });

/** A phone as Apple or Google knows it: gets what was sent there, and is the only one who can read it (RFC 8291). */
async function aDevice(endpoint = 'https://web.push.apple.com/bo') {
  const { publicKey, privateKey } = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const point = new Uint8Array((await crypto.subtle.exportKey('raw', publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const derive = async (salt: Uint8Array, secret: ArrayBuffer, info: Uint8Array, size: number) =>
    crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), size * 8);

  const read = async (body: Uint8Array): Promise<Notice> => {
    const [salt, sender, secret] = [body.slice(0, 16), body.slice(21, 86), body.slice(86)];
    const theirs = await crypto.subtle.importKey('raw', sender, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs } as unknown as SubtleCryptoDeriveKeyAlgorithm, privateKey, 256);
    const key = await derive(auth, shared, new Uint8Array([...bytes('WebPush: info\0'), ...point, ...sender]), 32);
    const [lock, iv] = [await derive(salt, key, bytes('Content-Encoding: aes128gcm\0'), 16), await derive(salt, key, bytes('Content-Encoding: nonce\0'), 12)];
    const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', lock, 'AES-GCM', false, ['decrypt']), secret);
    return JSON.parse(new TextDecoder().decode(opened).replace(/\u0002\0*$/, '')).notification as Notice;
  };
  return { address: { endpoint, expirationTime: null, keys: { p256dh: base64(point), auth: base64(auth) } }, read };
}

describe('being told that it is your turn', () => {
  let answer = 201;
  let sent: { to: string; headers: Record<string, string>; body: Uint8Array }[] = [];
  beforeEach(() => {
    [answer, sent] = [201, []];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (to, init) => {
      sent.push({ to: String(to), headers: init?.headers as Record<string, string>, body: init?.body as Uint8Array });
      return new Response(null, { status: answer });
    });
  });
  afterEach(() => vi.restoreAllMocks());

  /** Anna is here. Bo asked to be told, and has put his phone away. */
  async function boIsAway() {
    const group = await annasGroup();
    const { phone: bo, cookie } = await group.arrive('Bo');
    const device = await aDevice();
    const reach = (address: unknown) => post('/api/groups/mine/push', { address }, cookie);
    expect((await reach(device.address)).status).toBe(200);
    const look = async (here: boolean) => {
      bo.send({ type: 'here', here });
      while ((await group.anna.next('online')).members.includes(BO) !== here);
    };
    await look(false);
    const start = async (first: 'Anna' | 'Bo') => {
      vi.spyOn(Math, 'random').mockReturnValue(first === 'Anna' ? 0 : 0.9);
      group.anna.send({ type: 'new-game', against: BO });
      return (await group.anna.next('channel')).channel.id;
    };
    const annaPlays = async (channel: number, ply: number, move: string) => {
      group.anna.send({ type: 'move', channel, ply, move });
      while ((await group.anna.next('game')).game.moves.length <= ply);
      group.anna.send({ type: 'history', channel }); // By the time this is answered, what had to be sent is on its way.
      await group.anna.next('history');
    };
    return { ...group, bo, device, reach, look, start, annaPlays };
  }

  it('reaches a player who is away, in words only their device can read', async () => {
    const { id, device, start, annaPlays } = await boIsAway();
    const channel = await start('Anna');
    expect(sent).toHaveLength(0);
    await annaPlays(channel, 0, 'e4');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ to: device.address.endpoint, headers: { 'content-encoding': 'aes128gcm', topic: `${id}-${channel}` } });
    expect(await device.read(sent[0]!.body)).toEqual({
      title: 'Your turn against Anna', body: 'Anna played e4 · Friday games', navigate: `https://spelstugan.test/g/${id}/${channel}`, tag: `${id}-${channel}`, app_badge: '1',
    });
  });

  it('tells you about a new game when the first move is yours', async () => {
    const { device, start } = await boIsAway();
    await start('Bo');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await device.read(sent[0]!.body)).toMatchObject({ title: 'Anna wants to play', body: 'You make the first move · Friday games' });
  });

  it('leaves you alone while you look at the app, and after you turned it off', async () => {
    const { look, reach, start, annaPlays } = await boIsAway();
    const [first, second] = [await start('Anna'), await start('Anna')];
    await look(true);
    await annaPlays(first, 0, 'e4');
    await look(false);
    await reach(null);
    await annaPlays(second, 0, 'e4');
    expect(sent).toHaveLength(0);
  });

  it('forgets a device that is gone', async () => {
    const { start, annaPlays } = await boIsAway();
    const [first, second] = [await start('Anna'), await start('Anna')];
    answer = 410;
    await annaPlays(first, 0, 'e4');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await annaPlays(second, 0, 'e4');
    expect(sent).toHaveLength(1);
  });

  it('sends only to the services that browsers use', async () => {
    const { reach, device } = await boIsAway();
    for (const endpoint of ['https://example.com/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.example.com/x', 'https://web.push.apple.com:8443/x']) {
      expect((await reach({ ...device.address, endpoint })).status).toBe(400);
    }
    expect((await reach('nonsense')).status).toBe(400);
    expect((await post('/api/groups/push-key', {})).status).toBe(200);
  });
});
