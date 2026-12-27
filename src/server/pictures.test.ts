import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { annasGroup, cookieOf, ORIGIN, Phone, post } from './testing';

const [CAT, ROCKET] = [Uint8Array.of(0xff, 0xd8, 0xff, 1), Uint8Array.of(0xff, 0xd8, 0xff, 2)];
const sent = (jpeg: Uint8Array): string => btoa(String.fromCharCode(...jpeg));
const choose = (jpeg: Uint8Array | null, cookie: string) => post('/api/groups/mine/picture', { picture: jpeg && sent(jpeg) }, cookie);
const look = (address: string, cookie = '') => SELF.fetch(ORIGIN + address, { headers: { cookie } });
const seen = async (address: string, cookie: string): Promise<number[]> => [...new Uint8Array(await (await look(address, cookie)).arrayBuffer())];

describe('your picture', () => {
  it('reaches friends who are here at once, and the others when they come back', async () => {
    const { id, anna, cookie, arrive } = await annasGroup();
    const bo = await arrive('Bo');
    expect((await choose(CAT, cookie)).status).toBe(200);
    const { member } = await bo.phone.next('member');
    expect(member).toEqual({ id: 1, name: 'Anna', picture: expect.stringContaining(id) });
    expect(await seen(member.picture!, bo.cookie)).toEqual([...CAT]);
    expect((await (await Phone.open(id, bo.cookie)).next('welcome')).members).toEqual([member, { id: 2, name: 'Bo', picture: null }]);

    // A new one gets a new address, because devices keep what they have seen.
    await choose(ROCKET, cookie);
    const { picture } = (await bo.phone.next('member')).member;
    expect(picture).not.toBe(member.picture);
    expect(await seen(picture!, bo.cookie)).toEqual([...ROCKET]);
    expect((await look(member.picture!, bo.cookie)).status).toBe(404);

    await choose(null, cookie);
    expect((await bo.phone.next('member')).member).toEqual({ id: 1, name: 'Anna', picture: null });
    expect((await look(picture!, bo.cookie)).status).toBe(404);
    anna.send({ type: 'say', channel: 1, text: 'Just a letter again', nonce: 'one' });
    expect((await bo.phone.next('said')).message.member).toBe(1);
  });

  it('is only for friends in the group', async () => {
    const [{ cookie, anna, welcome, id }, others] = await Promise.all([annasGroup(), annasGroup()]);
    await choose(CAT, cookie);
    const { picture } = (await anna.next('member')).member;
    const answer = await look(picture!, cookie);
    expect(answer.headers.get('content-type')).toBe('image/jpeg');
    expect(answer.headers.get('cache-control')).toContain('private');
    for (const stranger of ['', others.cookie]) expect((await look(picture!, stranger)).status).toBe(404);
    const invitation = await (await post(`/api/groups/${id}/invite`, { code: welcome.invite })).json();
    expect(invitation).toMatchObject({ members: [{ id: 1, name: 'Anna' }] });
    expect(JSON.stringify(invitation)).not.toContain('pictures');
  });

  it('is the same in all your groups, also in one you come to later', async () => {
    const [friday, family, chess] = await Promise.all([annasGroup(), annasGroup(), annasGroup()]);
    const both = `${friday.cookie}; ${family.cookie}`;
    await choose(CAT, both);
    for (const { anna, cookie } of [friday, family]) expect(await seen((await anna.next('member')).member.picture!, cookie)).toEqual([...CAT]);

    const joined = await post(`/api/groups/${chess.id}/join`, { code: chess.welcome.invite, name: 'Annie' }, both);
    const started = await post('/api/groups', { group: 'A fourth', name: 'Anna' }, both);
    const { id } = (await started.json()) as { id: string };
    for (const [group, cookie, you] of [[chess.id, cookieOf(joined), 2], [id, cookieOf(started), 1]] as const) {
      const { members } = await (await Phone.open(group, cookie)).next('welcome');
      expect(await seen(members.find((member) => member.id === you)!.picture!, cookie)).toEqual([...CAT]);
    }
  });

  it('is gone when you leave', async () => {
    const { arrive, anna, cookie } = await annasGroup();
    const bo = await arrive('Bo');
    await anna.next('member');
    await choose(CAT, bo.cookie);
    const { picture } = (await anna.next('member')).member;
    bo.phone.send({ type: 'leave', erase: false });
    expect((await anna.next('member')).member).toEqual({ id: 2, name: null });
    expect((await look(picture!, cookie)).status).toBe(404);
  });

  it('has to be one, and not a large one', async () => {
    const { cookie, anna } = await annasGroup();
    const page = btoa('<script>alert(1)</script>');
    const huge = btoa(`\xff\xd8\xff${'.'.repeat(80_000)}`);
    for (const picture of [page, huge, 'not base64!', '', 7, undefined]) expect((await post('/api/groups/mine/picture', { picture }, cookie)).status).toBe(400);
    expect((await post('/api/groups/mine/picture', { picture: sent(CAT) }, cookie, 'https://elsewhere.test')).status).toBe(403);
    expect(anna.received('member')).toBe(false);
  });
});
