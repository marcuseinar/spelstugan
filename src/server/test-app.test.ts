import { runDurableObjectAlarm } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Kind } from '../shared/game';
import { turnOf } from '../shared/game';
import { CLOSED } from '../shared/protocol';
import { annasGroup, cookieOf, groupWith, Phone, post } from './testing';

const [CIA, ANNA, BO] = [1, 2, 3];

async function ciasGroup() {
  const created = await post('/api/groups', { group: 'Try-out', name: 'Cia' });
  const { id } = (await created.json()) as { id: string };
  const cia = await Phone.open(id, cookieOf(created));
  const start = async (kind: Kind, against: number[]) => {
    cia.send({ type: 'new-game', kind, against });
    const { channel } = await cia.next('channel');
    return { channel: channel.id, game: channel.game! };
  };
  return { id, cia, cookie: cookieOf(created), welcome: await cia.next('welcome'), start, wait: () => runDurableObjectAlarm(groupWith(id)) };
}

it('tells your own group what goes wrong in a test app', async () => {
  const { cia, cookie } = await ciasGroup();
  await post('/api/groups/trouble', { what: 'Only a try' }, cookie);
  expect((await cia.next('said')).message.text).toMatch(/^Only a try\n/);
});

describe('the pretend friends in a test app', () => {
  it('are in every group from the start, unless you have the same name', async () => {
    const { welcome } = await ciasGroup();
    expect(welcome.members.map(({ name }) => name)).toEqual(['Cia', 'Anna', 'Bo']);
    expect(welcome.owner).toBe(CIA);
    expect((await annasGroup()).welcome.members.map(({ name }) => name)).toEqual(['Anna', 'Bo']);
  });

  it('answer a move in chess, and then wait for yours', async () => {
    const { cia, start, wait } = await ciasGroup();
    let { channel, game } = await start('chess', [BO]);
    if (turnOf(game) === BO) {
      expect(await wait()).toBe(true);
      ({ game } = await cia.next('game'));
    }
    const ply = game.moves.length;
    cia.send({ type: 'move', channel, ply, move: ply ? 'e5' : 'e4' });
    await cia.next('game');
    expect(await wait()).toBe(true);
    ({ game } = await cia.next('game'));
    expect(game.moves).toHaveLength(ply + 2);
    expect(turnOf(game)).toBe(CIA);
    expect(await wait()).toBe(false);
  });

  it('play Toppstugan by the rules, to the end', async () => {
    const { cia, start, wait } = await ciasGroup();
    let { channel, game } = await start('climb', [ANNA, BO]);
    cia.send({ type: 'resign', channel });
    ({ game } = await cia.next('game'));
    while (await wait()) ({ game } = await cia.next('game'));
    expect(game.ended?.how).toBe('summits');
  });

  it('are gone with the last person', async () => {
    const { id, cia, cookie, start, wait } = await ciasGroup();
    await start('climb', [ANNA, BO]);
    cia.send({ type: 'leave', erase: false });
    expect(await cia.closed).toBe(CLOSED.left);
    expect(await (await Phone.open(id, cookie)).closed).toBe(CLOSED.noGroup);
    expect(await wait()).toBe(false);
  });
});
