import { runInDurableObject } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group } from './group';
import { annasGroup, chanceGives, groupWith, Phone, post } from './testing';
import { deviceFrom } from './trouble';

const MAKERS = 'hearsoferror'; // REPORTS in vitest.config.ts
const BROKEN = { what: "A board in Chess couldn't be shown", error: "TypeError: null is not an object (evaluating 'a.b')", where: '1:2, 3:4', version: 'abc1234: Break the board' };
const problem = [BROKEN.what, BROKEN.error, `At ${BROKEN.where}`, `Version ${BROKEN.version}`].join('\n');
const tell = async (trouble: unknown) => ((await (await post('/api/groups/trouble', trouble)).json()) as { sent: string | null }).sent;

/** Whoever makes the app, in a group of their own. */
async function maker(): Promise<Phone> {
  const entry = await groupWith(MAKERS).create('App reports', 'Mia');
  if ('refused' in entry) throw new Error(entry.refused);
  return Phone.open(MAKERS, `__Host-login-${MAKERS}=${entry.token}`);
}

describe('what goes wrong in the app', () => {
  let mia: Phone;
  beforeEach(async () => {
    mia = await maker();
    return async () => {
      mia.send({ type: 'leave', erase: true });
      await mia.closed;
    };
  });

  it('reaches whoever makes it as a message from the app itself, once, with how many had it', async () => {
    expect(await tell(BROKEN)).toBe(`${problem}\nSomething else`);
    const { member } = await mia.next('member');
    expect(member).toEqual({ id: 2, name: 'Spelstugan', picture: '/icon-180.png' });
    expect((await mia.next('said')).message).toMatchObject({ channel: 1, member: member.id, text: `${problem}\nSomething else, on 1 device` });

    expect(await tell(BROKEN)).toBe(`${problem}\nSomething else`);
    expect((await mia.next('history')).messages.map(({ text }) => text)).toEqual([`${problem}\nSomething else, on 2 devices`]);
    await tell({ ...BROKEN, version: 'def5678: Mend the board' });
    expect((await mia.next('said')).message).toMatchObject({ member: member.id, text: expect.stringContaining('Mend the board') });
  });

  it('is only lines of text, whatever a stranger sends, and not too many a day', async () => {
    expect(await tell({ error: 'What was it?' })).toBeNull();
    expect(await tell({ what: 'Two\nlines', error: { a: 1 }, where: 'x'.repeat(500) })).toBe(`Two lines\n[object Object]\nAt ${'x'.repeat(200)}\nSomething else`);
    for (let count = 2; count <= 20; count++) expect(await tell({ what: `Number ${count}` })).not.toBeNull();
    expect(await tell({ what: 'One too many' })).toBeNull();
  });

  it('is told once when it is on the server, and the app hears that it failed', async () => {
    const { anna, cookie } = await annasGroup();
    const broken = vi.spyOn(Group.prototype, 'knows').mockRejectedValue(new TypeError('groups is not iterable'));
    for (const _ of [1, 2]) expect((await post('/api/groups/mine', {}, cookie)).status).toBe(500);
    broken.mockRestore();
    expect((await mia.next('said')).message.text).toMatch(/^Something failed on the server\nTypeError: groups is not iterable/);

    const stuck = vi.spyOn(Group.prototype as unknown as { markRead(): void }, 'markRead').mockImplementation(() => { throw new RangeError('Too far'); });
    anna.send({ type: 'read', channel: 1 });
    expect((await anna.next('refused')).reason).toContain('Try again');
    stuck.mockRestore();
    expect((await mia.next('said')).message.text).toMatch(/^Something failed on the server\nRangeError: Too far\nAt \d+:\d+/);
    expect(mia.received('said')).toBe(false);
  });

  it('is told when someone is shut out because they asked for too much', async () => {
    const { id, anna } = await annasGroup();
    await runInDurableObject(groupWith(id), (_, { storage }) => storage.kv.put('used', { day: new Date().toDateString(), by: { 1: 2_499_000 } }));
    chanceGives(1);
    for (const _ of [1, 2]) anna.send({ type: 'typing', channel: 1 });
    await anna.closed;
    vi.restoreAllMocks();
    expect((await mia.next('said')).message.text).toBe(`${new Date().toDateString()}: Someone asked for so much that they are shut out until midnight, UTC.`);
    expect(mia.received('said')).toBe(false);
  });
});

it('is lost when nobody has a group for it', async () => {
  expect(await tell(BROKEN)).toBeNull();
});

it('says what kind of device it was', () => {
  const [mac, phone] = ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'];
  expect(deviceFrom(`${phone} Version/26.1 Mobile/15E148 Safari/604.1`)).toBe('iPhone with Safari 26');
  expect(deviceFrom(`${phone} Mobile/15E148`)).toBe('iPhone');
  expect(deviceFrom('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/143.0.0.0 Mobile Safari/537.36')).toBe('Android with Samsung Internet 29');
  expect(deviceFrom(`${mac} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36`)).toBe('Mac with Chrome 143');
});
