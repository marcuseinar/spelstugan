import { runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Mine } from '../shared/protocol';
import { CLOSED } from '../shared/protocol';
import { annasGroup, cookieOf, groupWith, Phone, post } from './testing';

describe('getting in', () => {
  it('starts a group with one channel and its founder in it', async () => {
    const { welcome } = await annasGroup();
    expect(welcome).toMatchObject({ name: 'Friday games', you: 1, members: [{ id: 1, name: 'Anna' }], channels: [{ id: 1, name: 'general', unread: 0, read: 0, game: null, last: null }] });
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
    expect(await preview.json()).toEqual({ name: 'Friday games', members: [{ id: 1, name: 'Anna' }], online: [1], alreadyIn: false });
    expect((await post(`/api/groups/${id}/invite`, { code: 'wrong' })).status).toBe(404);
  });

  it('refuses a name that is already taken, whatever its capitals', async () => {
    const { join } = await annasGroup();
    expect((await join(' anna ')).status).toBe(409);
    expect((await join('Åsa')).status).toBe(200);
    expect((await join('A\u030asa')).status).toBe(409); // Looks the same, but written with a separate ring.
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
    expect(await mine.json()).toMatchObject([{ id: stay.id, name: 'Friday games', you: 1, unread: 0, turns: [] }]);
    expect(mine.headers.get('set-cookie')).toContain(`__Host-login-${gone.id}=; Path=/; Max-Age=0`);
  });

  it('keeps you signed in for as long as you come back', async () => {
    const { cookie } = await annasGroup();
    const again = await post('/api/groups/mine', {}, cookie);
    expect(cookieOf(again)).toBe(cookie);
    expect(again.headers.get('set-cookie')).toMatch(/Max-Age=[1-9]/);
  });

  it('shows your other groups when one of them fails', async () => {
    const [broken, fine] = [await annasGroup(), await annasGroup()];
    await runInDurableObject(groupWith(broken.id), (_, { storage }) => void storage.sql.exec('DROP TABLE reads'));
    const mine = await post('/api/groups/mine', {}, `${broken.cookie}; ${fine.cookie}`);
    expect((await mine.json<Mine[]>()).map(({ id }) => id)).toEqual([fine.id]);
    expect(mine.headers.get('set-cookie')).not.toContain(broken.id); // Still signed in there.
    expect((await post('/api/groups/mine', {}, broken.cookie)).status).toBe(500);
  });

  it('does what you ask in your other groups when one of them fails', async () => {
    const [broken, fine] = [await annasGroup(), await annasGroup()];
    const cookies = `${broken.cookie}; ${fine.cookie}`;
    await runInDurableObject(groupWith(broken.id), (_, { storage }) => {
      for (const table of ['device_codes', 'devices', 'pictures']) storage.sql.exec(`DROP TABLE ${table}`);
    });
    expect((await (await post('/api/groups/mine/codes', {}, cookies)).json<{ group: string }[]>()).map(({ group }) => group)).toEqual([fine.id]);
    expect((await post('/api/groups/mine/push', { address: null }, cookies)).status).toBe(200);
    const picture = btoa('\xff\xd8\xff');
    expect((await post('/api/groups/mine/picture', { picture }, cookies)).status).toBe(200);
    expect((await fine.anna.next('member')).member.picture).toContain(fine.id);
    const third = await annasGroup();
    const joined = await post(`/api/groups/${third.id}/join`, { code: third.welcome.invite, name: 'Annie' }, cookies);
    expect((await (await Phone.open(third.id, cookieOf(joined))).next('welcome')).members[1]!.picture).toContain(third.id); // It came along from the group that works.
    for (const [path, body] of [['codes', {}], ['push', { address: null }], ['picture', { picture }]] as const) {
      expect((await post(`/api/groups/mine/${path}`, body, broken.cookie)).status).toBe(500);
    }
  });

  it('says so when a group does not exist', async () => {
    expect(await (await Phone.open('zzzzzzzzzzzz', '')).closed).toBe(CLOSED.noGroup);
  });

  it('brings every group along to the app on the Home Screen', async () => {
    const [first, second] = [await annasGroup(), await annasGroup()];
    const codes = await (await post('/api/groups/mine/codes', {}, `${first.cookie}; ${second.cookie}`)).json<{ group: string; code: string }[]>();
    expect(codes.map(({ group }) => group)).toEqual([first.id, second.id]);
    const { group, code } = codes[1]!;
    const app = await post(`/api/groups/${group}/device`, { code });
    expect(await (await post('/api/groups/mine', {}, cookieOf(app))).json()).toMatchObject([{ id: second.id }]);
    expect((await post(`/api/groups/${group}/device`, { code })).status).toBe(409);
    expect(await (await post('/api/groups/mine/codes', {})).json()).toEqual([]);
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

  it('keeps the code for the Home Screen when you also make one for another phone', async () => {
    const { id, anna, cookie } = await annasGroup();
    const [home] = await (await post('/api/groups/mine/codes', {}, cookie)).json<{ code: string }[]>();
    anna.send({ type: 'device-code' });
    const { code } = await anna.next('device-code');
    for (const one of [home!.code, code]) expect((await post(`/api/groups/${id}/device`, { code: one })).status).toBe(200);
  });
});

describe('talking', () => {
  it('answers a message in the same channel, until that message is deleted', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const question = await anna.say('Friday at eight?');
    expect((await bo.say('Yes!', 1, 'a', question.id)).replyTo).toEqual({ id: question.id, member: 1, text: 'Friday at eight?' });

    anna.send({ type: 'add-channel', name: 'food' });
    const { channel } = await anna.next('channel');
    expect((await anna.say('Elsewhere', channel.id, 'b', question.id)).replyTo).toBeNull();

    anna.send({ type: 'delete', message: question.id });
    anna.send({ type: 'history', channel: 1 });
    expect((await anna.next('history')).messages).toMatchObject([{ text: 'Yes!', replyTo: null }]);
  });

  it('holds one reaction from each person, which they can change or take back', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const { id } = await anna.say('I won');
    const react = async (phone: Phone, emoji: string | null) => {
      phone.send({ type: 'react', message: id, emoji });
      return (await phone.next('reacted')).reactions;
    };
    await react(anna, '🔥');
    await bo.next('reacted');
    expect(await react(bo, '👍')).toEqual([{ member: 1, emoji: '🔥' }, { member: 2, emoji: '👍' }]);
    expect(await react(bo, '😂')).toEqual([{ member: 1, emoji: '🔥' }, { member: 2, emoji: '😂' }]);
    expect(await react(bo, null)).toEqual([{ member: 1, emoji: '🔥' }]);
    bo.send({ type: 'history', channel: 1 });
    expect((await bo.next('history')).messages[0]?.reactions).toEqual([{ member: 1, emoji: '🔥' }]);
    bo.sendRaw(JSON.stringify({ type: 'react', message: id, emoji: '<b>' }));
    await bo.next('refused');
  });

  it('tells the others that you are writing, but not yourself', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    bo.send({ type: 'typing', channel: 1 });
    expect(await anna.next('typing')).toEqual({ type: 'typing', channel: 1, member: 2 });
    anna.send({ type: 'typing', channel: 1 });
    expect((await bo.next('typing')).member).toBe(1);
  });

  it('remembers the latest message in a channel, also after it is deleted', async () => {
    const { anna, arrive } = await annasGroup();
    await anna.say('First');
    const second = await anna.say('Second');
    expect((await arrive('Bo')).welcome.channels[0]?.last).toMatchObject({ member: 1, text: 'Second' });
    anna.send({ type: 'delete', message: second.id });
    expect((await anna.next('deleted')).last).toMatchObject({ text: 'First' });
  });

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
    await anna.say('Written without looking');
    expect(await unread()).toBe(2);
    anna.send({ type: 'read', channel: 1 });
    await anna.next('read');
    expect(await unread()).toBe(0);
    await anna.say('Written after reading');
    expect(await unread()).toBe(0);
  });

  it('has nothing left to read when all that was new is deleted', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const { id } = await anna.say('Oops');
    anna.send({ type: 'delete', message: id });
    expect(await bo.next('deleted')).toMatchObject({ member: 1, messages: [id], last: null });
    bo.send({ type: 'read', channel: 1 });
    expect((await bo.next('read')).channel).toBe(1);
  });

  // The free plan counts every row that is read. When a day's worth is gone, no group opens until midnight.
  it('takes no more reading to open, however much has been written', async () => {
    const { id, cookie } = await annasGroup();
    let rows = 0;
    await runInDurableObject(groupWith(id), (group, { storage: { sql } }) => {
      const counted = (...query: Parameters<typeof sql.exec>) => {
        const cursor = sql.exec(...query);
        const found = cursor.toArray();
        rows += cursor.rowsRead;
        return { toArray: () => found, one: () => found[0] };
      };
      Object.assign(group, { sql: { exec: counted } });
    });
    const rowsToOpenWith = async (messages: number): Promise<number> => {
      await runInDurableObject(groupWith(id), (_, { storage: { sql } }) => {
        for (let one = 0; one < messages; one++) sql.exec("INSERT INTO messages (channel, member, text, at, nonce) VALUES (1, 2, 'Hi', 0, ?)", crypto.randomUUID());
      });
      rows = 0;
      const phone = await Phone.open(id, cookie);
      phone.send({ type: 'history', channel: 1 });
      expect((await phone.next('history')).messages).toHaveLength(50);
      return rows;
    };
    const few = await rowsToOpenWith(200);
    expect(few).toBeGreaterThan(0);
    expect(await rowsToOpenWith(2_000)).toBe(few);
  });

  it('gives a phone that comes back as much as it had', async () => {
    const { id, anna } = await annasGroup();
    await runInDurableObject(groupWith(id), (_, { storage: { sql } }) => {
      for (let one = 1; one <= 600; one++) sql.exec("INSERT INTO messages (channel, member, text, at, nonce) VALUES (1, 1, ?, 0, ?)", `${one}`, `${one}`);
    });
    const ask = async (what: { held?: number; before?: number }) => {
      anna.send({ type: 'history', channel: 1, ...what });
      const { messages, more } = await anna.next('history');
      return [messages.length, messages[0]?.text, messages.at(-1)?.text, more];
    };
    expect(await ask({})).toEqual([50, '551', '600', true]);
    expect(await ask({ before: 551 })).toEqual([50, '501', '550', true]);
    expect(await ask({ held: 130 })).toEqual([130, '471', '600', true]);
    expect(await ask({ held: 3 })).toEqual([50, '551', '600', true]);
    expect(await ask({ held: 100_000 })).toEqual([500, '101', '600', true]);
    expect(await ask({ held: 130, before: 100 })).toEqual([99, '1', '99', false]);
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
    anna.send({ type: 'add-channel', name: 'Öl' });
    expect((await bo.next('channel')).channel.name).toBe('Öl');
    bo.send({ type: 'add-channel', name: 'öl' });
    expect((await bo.next('refused')).reason).toContain('already');
  });

  it('refuses nonsense and floods without losing the connection', async () => {
    const { anna } = await annasGroup();
    for (const raw of ['nonsense', 'null', '{"type":"say","channel":1,"text":"  ","nonce":"a"}', '{"type":"say","channel":1,"text":"\\u200b","nonce":"a"}', '{"type":"say","channel":9,"text":"a","nonce":"a"}']) {
      anna.sendRaw(raw);
      await anna.next('refused');
    }
    for (let i = 0; i < 15; i += 1) await anna.say(`Message ${i}`);
    anna.send({ type: 'say', channel: 1, text: 'Too much', nonce: 'last' });
    expect(await anna.next('refused')).toMatchObject({ nonce: 'last' });
  });
});

describe('managing', () => {
  it('lets the owner rename the group for everyone', async () => {
    const { anna, welcome, arrive } = await annasGroup();
    expect(welcome).toMatchObject({ owner: 1, managers: [] });
    const { phone: bo } = await arrive('Bo');
    anna.send({ type: 'rename', name: '  Saturday   games ' });
    expect((await bo.next('renamed')).name).toBe('Saturday games');
    expect((await arrive('Cia')).welcome.name).toBe('Saturday games');
  });

  it('keeps all of it from someone who may not manage', async () => {
    const { arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    await arrive('Cia');
    for (const command of [{ type: 'rename', name: 'Mine' }, { type: 'remove', member: 3 }, { type: 'let-manage', member: 2, manages: true }, { type: 'replace-invite' }] as const) {
      bo.send(command);
      await bo.next('refused');
    }
    const { welcome } = await arrive('Dan');
    expect(welcome).toMatchObject({ name: 'Friday games', owner: 1, managers: [] });
    expect(welcome.members.map(({ name }) => name)).toEqual(['Anna', 'Bo', 'Cia', 'Dan']);
  });

  it('lets someone manage until the owner takes that back, but never against the owner', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    await arrive('Cia');
    anna.send({ type: 'let-manage', member: 2, manages: true });
    expect(await bo.next('roles')).toEqual({ type: 'roles', owner: 1, managers: [2] });

    bo.send({ type: 'rename', name: "Bo's games" });
    expect((await bo.next('renamed')).name).toBe("Bo's games");
    for (const command of [{ type: 'remove', member: 1 }, { type: 'let-manage', member: 3, manages: true }] as const) {
      bo.send(command);
      await bo.next('refused');
    }

    anna.send({ type: 'let-manage', member: 2, manages: false });
    expect((await bo.next('roles')).managers).toEqual([]);
    bo.send({ type: 'rename', name: 'Again' });
    await bo.next('refused');
  });

  it('removes someone at once, and shuts every way back in', async () => {
    const { id, anna, welcome, arrive, join } = await annasGroup();
    const { phone: bo, cookie } = await arrive('Bo');
    const { phone: cia } = await arrive('Cia');
    await bo.say('Good game');
    bo.send({ type: 'device-code' });
    const { code } = await bo.next('device-code');
    anna.send({ type: 'new-game', kind: 'chess', against: [2] });
    await anna.next('channel');

    anna.send({ type: 'remove', member: 2 });
    expect((await cia.next('game')).game.ended).toEqual({ how: 'left', winner: 1 });
    expect((await cia.next('member')).member).toEqual({ id: 2, name: null });
    const { invite } = await cia.next('invite');
    expect(await bo.closed).toBe(CLOSED.removed);
    expect(bo.received('invite')).toBe(false);

    expect(await (await Phone.open(id, cookie)).closed).toBe(CLOSED.notSignedIn);
    expect((await post(`/api/groups/${id}/device`, { code })).status).toBe(409);
    expect((await join('Bo', welcome.invite)).status).toBe(409);
    expect((await join('Bo', invite)).status).toBe(200);
    anna.send({ type: 'history', channel: 1 });
    expect((await anna.next('history')).messages.map(({ text }) => text)).toEqual(['Good game']);
  });

  it('passes the group on to whoever has been here longest when the owner leaves', async () => {
    const { anna, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    const { phone: cia } = await arrive('Cia');
    anna.send({ type: 'leave', erase: false });
    expect(await cia.next('roles')).toEqual({ type: 'roles', owner: 2, managers: [] });
    bo.send({ type: 'rename', name: "Bo's games" });
    expect((await cia.next('renamed')).name).toBe("Bo's games");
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
