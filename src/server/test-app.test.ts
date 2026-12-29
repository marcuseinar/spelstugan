import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import type { Kind } from '../shared/game';
import { turnOf } from '../shared/game';
import { CLOSED } from '../shared/protocol';
import type { Time } from '../shared/time';
import { annasGroup, cookieOf, groupWith, Phone, post } from './testing';

const [CIA, ANNA, BO] = [1, 2, 3];

async function ciasGroup() {
  const created = await post('/api/groups', { group: 'Try-out', name: 'Cia' });
  const { id } = (await created.json()) as { id: string };
  const cia = await Phone.open(id, cookieOf(created));
  const start = async (kind: Kind, against: number[], time?: Time) => {
    cia.send({ type: 'new-game', kind, against, time });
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

  it('share the one alarm with the clocks, which run on for you', async () => {
    const { cia, start, wait } = await ciasGroup();
    let { channel, game } = await start('chess', [BO], { each: 300_000, back: 0 });
    const next = async () => ({ game } = await cia.next('game'));
    if (turnOf(game) === CIA) {
      cia.send({ type: 'move', channel, ply: 0, move: 'e4' });
      await next();
    }
    await wait();
    await next(); // Bo has answered,
    if (game.since === undefined) {
      cia.send({ type: 'move', channel, ply: 1, move: 'a6' });
      await next();
      await wait();
      await next();
    }
    expect(turnOf(game)).toBe(CIA);
    vi.spyOn(Date, 'now').mockReturnValue(game.since! + 300_000);
    expect(await wait()).toBe(true); // and now nobody waits for him, only for you.
    await next();
    vi.restoreAllMocks();
    expect(game.ended).toEqual({ how: 'time', winner: BO });
  });

  it('play Toppstugan by the rules, to the end', async () => {
    const { cia, start, wait } = await ciasGroup();
    let { channel, game } = await start('climb', [ANNA, BO]);
    cia.send({ type: 'resign', channel });
    ({ game } = await cia.next('game'));
    while (await wait()) ({ game } = await cia.next('game'));
    expect(game.ended?.how).toBe('summits');
  });

  it('play Tågluff by the rules, to the end', async () => {
    const { cia, start, wait } = await ciasGroup();
    let { channel, game } = await start('rails', [ANNA, BO]);
    cia.send({ type: 'resign', channel });
    ({ game } = await cia.next('game'));
    while (await wait()) ({ game } = await cia.next('game'));
    expect(game.ended?.how).toBe('points');
  });

  it('play Bygden by the rules, to the end', async () => {
    const { cia, start, wait } = await ciasGroup();
    let { channel, game } = await start('village', [ANNA, BO]);
    cia.send({ type: 'resign', channel });
    ({ game } = await cia.next('game'));
    while (await wait()) ({ game } = await cia.next('game'));
    expect(game.ended?.how).toBe('points');
  });

  it('give up a game they can make no sense of, and answer in the others', async () => {
    const { id, cia, start, wait } = await ciasGroup();
    const { channel: broken, game: before } = await start('chess', [BO]);
    const moves = JSON.stringify(turnOf(before) === BO ? ['e9', 'e9'] : ['e9']);
    await runInDurableObject(groupWith(id), (_, { storage }) => void storage.sql.exec("UPDATE games SET game = json_set(game, '$.moves', json(?)) WHERE channel = ?", moves, broken));
    const { channel, game } = await start('chess', [ANNA]);
    if (turnOf(game) === CIA) {
      cia.send({ type: 'move', channel, ply: 0, move: 'e4' });
      await cia.next('game');
    }
    expect(await wait()).toBe(true);
    expect(await cia.next('game')).toMatchObject({ channel: broken, game: { ended: { how: 'resigned', winner: CIA } } });
    const answer = await cia.next('game');
    expect([answer.channel, turnOf(answer.game)]).toEqual([channel, CIA]);
    expect(await wait()).toBe(false);
  });

  it('want a rematch when you do, and have it by themselves once you have', async () => {
    const { cia, start, wait } = await ciasGroup();
    const { channel } = await start('chess', [BO]);
    const send = async (command: Parameters<typeof cia.send>[0]) => {
      cia.send(command);
      return (await cia.next('game')).game;
    };
    await send({ type: 'resign', channel });
    expect((await send({ type: 'rematch', channel })).wants).toEqual([CIA]);
    expect(await wait()).toBe(true);
    let game = (await cia.next('game')).game;
    while (game.ended) ({ game } = await cia.next('game'));
    expect(game.round).toBe(1);
    await send({ type: 'auto-rematch', channel, on: true });
    while (!game.auto?.includes(BO)) {
      await wait();
      ({ game } = await cia.next('game'));
    }
    game = await send({ type: 'resign', channel });
    while (game.ended) ({ game } = await cia.next('game'));
    expect(game.round).toBe(2);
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
