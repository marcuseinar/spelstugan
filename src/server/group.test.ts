import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Command, GroupEvent } from '../shared/protocol';
import { CLOSED } from '../shared/protocol';

const ORIGIN = 'https://spelstugan.test';

type Of<T extends GroupEvent['type']> = Extract<GroupEvent, { type: T }>;

function post(path: string, body: unknown, cookie = '', origin = ORIGIN): Promise<Response> {
  return SELF.fetch(ORIGIN + path, { method: 'POST', headers: { origin, cookie }, body: JSON.stringify(body) });
}

const cookieOf = (response: Response): string => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

/** One person's phone: sends commands and waits for what comes back. */
class Phone {
  private readonly inbox: GroupEvent[] = [];
  private wake = (): void => {};
  readonly closed: Promise<number>;

  constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.inbox.push(JSON.parse(event.data as string) as GroupEvent);
      this.wake();
    });
    this.closed = new Promise((resolve) => socket.addEventListener('close', (event) => resolve(event.code)));
    socket.accept();
  }

  static async open(id: string, cookie: string): Promise<Phone> {
    const response = await SELF.fetch(`${ORIGIN}/api/groups/${id}/live`, { headers: { origin: ORIGIN, cookie, upgrade: 'websocket' } });
    if (!response.webSocket) throw new Error(`No live connection: ${response.status}`);
    return new Phone(response.webSocket);
  }

  send(command: Command): void {
    this.socket.send(JSON.stringify(command));
  }

  sendRaw(raw: string): void {
    this.socket.send(raw);
  }

  /** The next event of this type, skipping any others before it. */
  async next<T extends GroupEvent['type']>(type: T): Promise<Of<T>> {
    for (;;) {
      const at = this.inbox.findIndex((event) => event.type === type);
      if (at >= 0) return this.inbox.splice(0, at + 1).at(-1) as Of<T>;
      await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }

  async say(text: string, channel = 1, nonce: string = crypto.randomUUID()): Promise<Of<'said'>['message']> {
    this.send({ type: 'say', channel, text, nonce });
    for (;;) {
      const said = await this.next('said');
      if (said.nonce === nonce) return said.message;
    }
  }
}

async function annasGroup() {
  const created = await post('/api/groups', { group: 'Friday games', name: 'Anna' });
  const { id } = (await created.json()) as { id: string };
  const cookie = cookieOf(created);
  const anna = await Phone.open(id, cookie);
  const welcome = await anna.next('welcome');
  const join = (name: string, code = welcome.invite) => post(`/api/groups/${id}/join`, { code, name });
  const arrive = async (name: string) => {
    const joined = await join(name);
    expect(joined.status).toBe(200);
    const phone = await Phone.open(id, cookieOf(joined));
    return { phone, cookie: cookieOf(joined), welcome: await phone.next('welcome') };
  };
  return { id, anna, cookie, welcome, join, arrive };
}

describe('getting in', () => {
  it('starts a group with one channel and its founder in it', async () => {
    const { welcome } = await annasGroup();
    expect(welcome).toMatchObject({ name: 'Friday games', you: 1, members: [{ id: 1, name: 'Anna' }], channels: [{ id: 1, name: 'general', unread: 0 }] });
  });

  it('lets a friend in by link, and tells those already there', async () => {
    const { anna, arrive } = await annasGroup();
    const bo = await arrive('Bo');
    expect(bo.welcome.members.map((member) => member.name)).toEqual(['Anna', 'Bo']);
    expect((await anna.next('member')).member.name).toBe('Bo');
  });

  it('shows who is in the group before joining, but only with a working link', async () => {
    const { id, welcome } = await annasGroup();
    const preview = await post(`/api/groups/${id}/invite`, { code: welcome.invite });
    expect(await preview.json()).toEqual({ name: 'Friday games', members: ['Anna'], alreadyIn: false });
    expect((await post(`/api/groups/${id}/invite`, { code: 'wrong' })).status).toBe(404);
  });

  it('refuses a name that is already taken, whatever its capitals', async () => {
    const { join } = await annasGroup();
    expect((await join(' anna ')).status).toBe(409);
  });

  it('stops the old link from working once it is replaced', async () => {
    const { id, cookie, anna, welcome, join } = await annasGroup();
    anna.send({ type: 'replace-invite' });
    const { invite } = await anna.next('invite');
    expect((await join('Bo', welcome.invite)).status).toBe(409);
    // Someone who is already in still gets in through it.
    expect(await (await post(`/api/groups/${id}/invite`, { code: welcome.invite }, cookie)).json()).toMatchObject({ alreadyIn: true });
    expect((await join('Bo', invite)).status).toBe(200);
  });

  it('keeps the login out of reach of scripts and other sites', async () => {
    const created = await post('/api/groups', { group: 'Friday games', name: 'Anna' });
    const cookie = created.headers.get('set-cookie');
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', '__Host-login-']) expect(cookie).toContain(part);
    expect((await post('/api/groups', { group: 'Mine', name: 'Eve' }, '', 'https://evil.test')).status).toBe(403);
  });

  it('turns away a live connection without a login', async () => {
    const { id } = await annasGroup();
    expect(await (await Phone.open(id, '')).closed).toBe(CLOSED.notSignedIn);
  });

  it('remembers which groups you are in, and drops the ones you left', async () => {
    const stay = await annasGroup();
    const gone = await annasGroup();
    const cookies = `${stay.cookie}; ${gone.cookie}`;
    gone.anna.send({ type: 'leave', erase: false });
    await gone.anna.closed;
    const mine = await post('/api/groups/mine', {}, cookies);
    expect(await mine.json()).toEqual([{ id: stay.id, name: 'Friday games' }]);
    expect(mine.headers.get('set-cookie')).toContain(`__Host-login-${gone.id}=; Path=/; Max-Age=0`);
  });

  it('says so when a group does not exist', async () => {
    expect(await (await Phone.open('zzzzzzzzzzzz', '')).closed).toBe(CLOSED.noGroup);
  });

  it('moves to another phone with a code that works once', async () => {
    const { id, anna } = await annasGroup();
    anna.send({ type: 'device-code' });
    const { code } = await anna.next('device-code');
    const added = await post(`/api/groups/${id}/device`, { code });
    const second = await Phone.open(id, cookieOf(added));
    expect((await second.next('welcome')).you).toBe(1);
    expect((await post(`/api/groups/${id}/device`, { code })).status).toBe(409);
  });
});

describe('talking', () => {
  it('delivers a message to everyone at once', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const sent = await anna.say('Chess tonight?');
    expect((await bo.next('said')).message).toEqual(sent);
    expect(sent).toMatchObject({ member: 1, channel: 1, text: 'Chess tonight?' });
  });

  it('stores a message once when a phone sends it again', async () => {
    const { anna } = await annasGroup();
    const first = await anna.say('Hello', 1, 'same');
    const again = await anna.say('Hello', 1, 'same');
    expect(again).toEqual(first);
    anna.send({ type: 'history', channel: 1 });
    expect((await anna.next('history')).messages).toHaveLength(1);
  });

  it('counts what you have not read, until you read it', async () => {
    const { id, cookie, anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    await bo.say('One');
    await bo.say('Two');
    const unread = async () => (await (await Phone.open(id, cookie)).next('welcome')).channels[0]?.unread;
    expect(await unread()).toBe(2);
    anna.send({ type: 'read', channel: 1 });
    await anna.next('read');
    expect(await unread()).toBe(0);
  });

  it('starts a newcomer with nothing unread', async () => {
    const { anna, arrive } = await annasGroup();
    await anna.say('Before Bo');
    expect((await arrive('Bo')).welcome.channels[0]?.unread).toBe(0);
  });

  it('lets you delete your own message but nobody else’s', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const message = await anna.say('Oops');
    bo.send({ type: 'delete', message: message.id });
    bo.send({ type: 'history', channel: 1 });
    expect((await bo.next('history')).messages).toHaveLength(1);
    anna.send({ type: 'delete', message: message.id });
    expect((await bo.next('deleted')).messages).toEqual([message.id]);
  });

  it('adds a channel for everyone, but not the same one twice', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    anna.send({ type: 'add-channel', name: 'Rules' });
    expect((await bo.next('channel')).channel.name).toBe('Rules');
    bo.send({ type: 'add-channel', name: 'rules' });
    expect((await bo.next('refused')).reason).toContain('already');
  });

  it('refuses nonsense and floods without losing the connection', async () => {
    const { anna } = await annasGroup();
    for (const raw of ['nonsense', 'null', '{"type":"say","channel":1,"text":"  ","nonce":"a"}', '{"type":"say","channel":9,"text":"a","nonce":"a"}']) {
      anna.sendRaw(raw);
      await anna.next('refused');
    }
    for (let i = 0; i < 15; i += 1) await anna.say(`Message ${i}`);
    anna.send({ type: 'say', channel: 1, text: 'Too much', nonce: 'last' });
    expect(await anna.next('refused')).toMatchObject({ nonce: 'last' });
  });
});

describe('leaving', () => {
  it('forgets your name and login, and keeps your messages if you say so', async () => {
    const { id, anna, arrive } = await annasGroup();
    const { phone: bo, cookie } = await arrive('Bo');
    await anna.next('member');
    await bo.say('Good game');
    bo.send({ type: 'leave', erase: false });
    expect((await anna.next('member')).member).toEqual({ id: 2, name: null });
    expect(await bo.closed).toBe(CLOSED.left);
    expect(await (await Phone.open(id, cookie)).closed).toBe(CLOSED.notSignedIn);
    anna.send({ type: 'history', channel: 1 });
    expect((await anna.next('history')).messages.map((message) => message.text)).toEqual(['Good game']);
  });

  it('erases your messages when you ask for that', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const message = await bo.say('Forget me');
    bo.send({ type: 'leave', erase: true });
    expect((await anna.next('deleted')).messages).toEqual([message.id]);
  });

  it('deletes the whole group when the last person leaves', async () => {
    const { id, anna, cookie } = await annasGroup();
    anna.send({ type: 'leave', erase: false });
    await anna.closed;
    expect(await (await Phone.open(id, cookie)).closed).toBe(CLOSED.noGroup);
  });
});
