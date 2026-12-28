import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDurableObjectAlarm } from 'cloudflare:test';
import type { Wishes } from '../shared/protocol';
import type { Time } from '../shared/time';
import type { Notice } from './push';
import { annasGroup, groupWith, post } from './testing';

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

/** Someone joins, asks to be told, and puts their phone away. */
async function goesAway(name: string, { anna, arrive }: Awaited<ReturnType<typeof annasGroup>>, wishes: Partial<Wishes>) {
  const { phone, cookie, welcome } = await arrive(name);
  const device = await aDevice(`https://web.push.apple.com/${name.toLowerCase()}`);
  const reach = (address: unknown) => post('/api/groups/mine/push', { address, ...wishes }, cookie);
  expect((await reach(device.address)).status).toBe(200);
  const look = async (here: boolean) => {
    phone.send({ type: 'here', here });
    while ((await anna.next('online')).members.includes(welcome.you) !== here);
  };
  await look(false);
  /** Waits until this many notices have reached them, and opens the newest. */
  const hears = async (count: number): Promise<Notice> => {
    const theirs = () => sent.filter(({ to }) => to === device.address.endpoint);
    await vi.waitFor(() => expect(theirs()).toHaveLength(count));
    return device.read(theirs().at(-1)!.body);
  };
  return { phone, device, reach, look, hears };
}

describe('being told that it is your turn', () => {
  /** Anna is here, Bo is away. His page is from before there was a choice what to be told about. */
  async function boIsAway() {
    const group = await annasGroup();
    const { phone: bo, device, reach, look, hears } = await goesAway('Bo', group, {});
    const start = async (first: 'Anna' | 'Bo', time?: Time) => {
      vi.spyOn(Math, 'random').mockReturnValue(first === 'Anna' ? 0 : 0.9);
      group.anna.send({ type: 'new-game', kind: 'chess', against: [BO], time });
      return (await group.anna.next('channel')).channel.id;
    };
    const annaPlays = async (channel: number, ply: number, move: string) => {
      group.anna.send({ type: 'move', channel, ply, move });
      while ((await group.anna.next('game')).game.moves.length <= ply);
      group.anna.send({ type: 'history', channel }); // By the time this is answered, what had to be sent is on its way.
      await group.anna.next('history');
    };
    return { ...group, bo, device, reach, look, hears, start, annaPlays };
  }

  it('reaches a player who is away, in words only their device can read', async () => {
    const { id, device, start, annaPlays } = await boIsAway();
    const channel = await start('Anna');
    expect(sent).toHaveLength(0);
    await annaPlays(channel, 0, 'e4');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ to: device.address.endpoint, headers: { 'content-encoding': 'aes128gcm', topic: `${id}-${channel}` } });
    expect(await device.read(sent[0]!.body)).toEqual({
      title: 'Your turn against Anna', body: 'Anna played e4 · Friday games', navigate: `https://spelstugan.test/g/${id}/${channel}`, tag: `${id}-${channel}`, silent: false, app_badge: '1',
    });
  });

  it('tells you about a new game when the first move is yours', async () => {
    const { device, start } = await boIsAway();
    await start('Bo');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await device.read(sent[0]!.body)).toMatchObject({ title: 'Anna wants to play', body: 'You make the first move · Friday games' });
  });

  it('reminds you once when little time is left, and says so when you get more', async () => {
    const { id, anna, hears, start } = await boIsAway();
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const channel = await start('Bo', { each: 86_400_000 });
    expect(await hears(1)).toMatchObject({ title: 'Anna wants to play' });
    now += 16 * 3_600_000;
    expect(await runDurableObjectAlarm(groupWith(id))).toBe(true);
    expect(await hears(2)).toMatchObject({ title: '8 hours left to move', body: 'Your turn against Anna · Friday games', navigate: `https://spelstugan.test/g/${id}/${channel}` });
    now += 9 * 3_600_000;
    await runDurableObjectAlarm(groupWith(id)); // Nothing for Bo, but Anna may choose now.
    anna.send({ type: 'more-time', channel });
    expect(await hears(3)).toMatchObject({ title: 'Your turn against Anna', body: 'Anna gave you more time · Friday games' });
  });

  it('tells whoever waits that they can choose what happens', async () => {
    const { id, device, start } = await boIsAway();
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    await start('Anna', { each: 86_400_000 });
    now += 86_400_000;
    await runDurableObjectAlarm(groupWith(id));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await device.read(sent[0]!.body)).toMatchObject({ title: "Anna's time is up", body: 'You choose what happens · Friday games' });
  });

  it('tells you how a game ended', async () => {
    const { id, anna, bo, hears, start } = await boIsAway();
    const lost = await start('Bo');
    for (const [ply, move] of ['f3', 'e5', 'g4', 'Qh4#'].entries()) {
      (ply % 2 === 0 ? bo : anna).send({ type: 'move', channel: lost, ply, move });
      await anna.next('game');
    }
    expect(await hears(3)).toEqual({
      title: 'Anna won by checkmate', body: 'Your game against Anna · Friday games', navigate: `https://spelstugan.test/g/${id}/${lost}`, tag: `${id}-${lost}`, silent: false, app_badge: '0',
    });
    anna.send({ type: 'resign', channel: await start('Anna') });
    expect(await hears(4)).toMatchObject({ title: 'You won by resignation' });
  });

  it('tells everyone when someone is out, also when the others play on', async () => {
    const group = await annasGroup();
    const [bo, carin] = [await goesAway('Bo', group, {}), await goesAway('Carin', group, {})];
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.spyOn(Math, 'random').mockReturnValue(0.9); // Bo goes first, then Carin.
    group.anna.send({ type: 'new-game', kind: 'climb', against: [2, 3], time: { each: 86_400_000 } });
    const { id: channel } = (await group.anna.next('channel')).channel;
    now += 86_400_000;
    group.anna.send({ type: 'time-out', channel });
    expect(await bo.hears(2)).toMatchObject({ title: 'Your time is up', body: 'Carin and Anna play on · Friday games' });
    expect(await carin.hears(1)).toMatchObject({ title: 'Your turn against Anna', body: 'Bo ran out of time · Friday games' });
    carin.phone.send({ type: 'resign', channel });
    expect(await bo.hears(3)).toMatchObject({ title: 'Anna won as the last one on the mountain', body: 'Your game against Carin and Anna · Friday games' });
  });

  it('tells someone who was removed nothing more', async () => {
    const { anna, start } = await boIsAway();
    await start('Anna');
    anna.send({ type: 'remove', member: BO });
    await anna.next('roles');
    expect(sent).toHaveLength(0);
  });

  it('waits until a climber has stopped or fallen', async () => {
    const { anna, device } = await boIsAway();
    vi.spyOn(Math, 'random').mockReturnValue(0); // Anna goes first,
    anna.send({ type: 'new-game', kind: 'climb', against: [BO] });
    const { id: channel } = (await anna.next('channel')).channel;
    vi.mocked(Math.random).mockReturnValue(0.55); // and throws only fours.
    for (const [ply, move] of [[0, 'roll'], [0, '8 8'], [1, 'anchor']] as const) {
      expect(sent).toHaveLength(0);
      anna.send({ type: 'move', channel, ply, move });
      await anna.next('game');
    }
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await device.read(sent[0]!.body)).toMatchObject({ title: 'Your turn against Anna', body: 'Anna anchored · Friday games' });
  });

  it('says nothing of a card that only the player has seen', async () => {
    const { anna, device } = await boIsAway();
    vi.spyOn(Math, 'random').mockReturnValue(0); // Anna goes first, and every card is red.
    anna.send({ type: 'new-game', kind: 'rails', against: [BO] });
    const { id: channel } = (await anna.next('channel')).channel;
    for (const [ply, move] of ['keep 0 1', 'take', 'take'].entries()) {
      expect(sent).toHaveLength(0);
      anna.send({ type: 'move', channel, ply, move });
      await anna.next('game');
    }
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await device.read(sent[0]!.body)).toMatchObject({ title: 'Your turn against Anna', body: 'Anna took a card from the pile · Friday games' });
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

describe('being told about messages', () => {
  const MESSAGES: Wishes = { turns: false, messages: true };

  it('shows who wrote what and where, and leads to the chat', async () => {
    const group = await annasGroup();
    const bo = await goesAway('Bo', group, MESSAGES);
    const { id } = await group.anna.say('Hello Bo');
    expect(await bo.hears(1)).toEqual({
      title: 'Anna in #general · Friday games', body: 'Hello Bo', navigate: `https://spelstugan.test/g/${group.id}/1#chat`,
      tag: `${group.id}-1-chat-${id}`, silent: false, app_badge: '1',
    });
    expect(sent[0]!.headers).toMatchObject({ topic: `${group.id}-1-chat` });
  });

  it('makes a sound only for the first of several in a row', async () => {
    const { anna, ...group } = await annasGroup();
    const bo = await goesAway('Bo', { anna, ...group }, MESSAGES);
    await anna.say('Bo?');
    expect(await bo.hears(1)).toMatchObject({ silent: false });
    await anna.say('Are you there?');
    expect(await bo.hears(2)).toMatchObject({ body: 'Are you there?', silent: true, app_badge: '2' });

    bo.phone.send({ type: 'read', channel: 1 });
    await bo.phone.next('read');
    await anna.say('Good, you read that');
    expect(await bo.hears(3)).toMatchObject({ silent: false, app_badge: '1' });

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60_000);
    await anna.say('Six minutes later');
    expect(await bo.hears(4)).toMatchObject({ silent: false, app_badge: '2' });
  });

  it('in a game reaches those who play or have written there, not those who only watch', async () => {
    const group = await annasGroup();
    const { anna } = group;
    const bo = await goesAway('Bo', group, MESSAGES);
    const carin = await goesAway('Carin', group, MESSAGES);
    anna.send({ type: 'new-game', kind: 'chess', against: [BO] });
    const { id: game } = (await anna.next('channel')).channel;

    await anna.say('Good luck!', game);
    expect(await bo.hears(1)).toMatchObject({ title: 'Anna in your game · Friday games', navigate: `https://spelstugan.test/g/${group.id}/${game}#chat` });
    await carin.phone.say('May the best one win', game);
    expect(await bo.hears(2)).toMatchObject({ title: 'Carin in your game · Friday games' });
    await anna.say('Thanks, Carin', game);
    expect(await carin.hears(1)).toMatchObject({ title: expect.stringMatching(/^Anna in (Anna and Bo|Bo and Anna)'s game · Friday games$/), body: 'Thanks, Carin' });
    await bo.hears(3);
  });

  it('leaves alone whoever is looking, and whoever only wants to know about the other thing', async () => {
    const group = await annasGroup();
    const { anna } = group;
    const bo = await goesAway('Bo', group, MESSAGES);
    const carin = await goesAway('Carin', group, { turns: true, messages: false });
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    anna.send({ type: 'new-game', kind: 'chess', against: [BO] }); // Bo has the first move.
    anna.send({ type: 'new-game', kind: 'chess', against: [3] }); // So has Carin.
    expect(await carin.hears(1)).toMatchObject({ title: 'Anna wants to play', app_badge: '1' });
    await bo.look(true);
    await anna.say('Bo sees this');
    await bo.look(false);
    await anna.say('And hears of this');
    expect(await bo.hears(1)).toMatchObject({ body: 'And hears of this', app_badge: '3' }); // Two messages and a game.
    expect(await carin.hears(1)).toMatchObject({ title: 'Anna wants to play' });
  });

  it('cuts a long message short, but never an emoji in half', async () => {
    const group = await annasGroup();
    const bo = await goesAway('Bo', group, MESSAGES);
    await group.anna.say('🎲'.repeat(1000));
    expect((await bo.hears(1)).body).toBe(`${'🎲'.repeat(199)}…`);
    expect(sent[0]!.body.length).toBeLessThanOrEqual(4096); // More is turned down.
  });
});
