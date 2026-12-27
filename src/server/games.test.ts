import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../shared/game';
import type { Mine } from '../shared/protocol';
import type { Phone } from './testing';
import { annasGroup, post } from './testing';

const ANNA = 1;
const BO = 2;

async function startGame(phone: Phone, against: number): Promise<{ channel: number; game: Game }> {
  phone.send({ type: 'new-game', kind: 'chess', against: [against] });
  const { channel } = await phone.next('channel');
  return { channel: channel.id, game: channel.game! };
}

describe('playing a friend', () => {
  async function annaAgainstBo() {
    const group = await annasGroup();
    const { phone: bo } = await group.arrive('Bo');
    const { channel, game } = await startGame(group.anna, BO);
    await bo.next('channel');
    const [white, black] = game.players[0] === ANNA ? [group.anna, bo] : [bo, group.anna];
    return { ...group, bo, channel, game, white, black };
  }

  it('gives the game its own channel, and shows every move to everyone', async () => {
    const { channel, white, black } = await annaAgainstBo();
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    expect((await black.next('game')).game.moves).toEqual(['e4']);
    black.send({ type: 'move', channel, ply: 1, move: 'e5' });
    await white.next('game');
    expect((await white.next('game')).game.moves).toEqual(['e4', 'e5']);
  });

  it('refuses a move out of turn or against the rules, and plays a repeated one once', async () => {
    const { channel, white, black } = await annaAgainstBo();
    black.send({ type: 'move', channel, ply: 0, move: 'e5' });
    await black.next('refused');
    white.send({ type: 'move', channel, ply: 0, move: 'Ke2' });
    await white.next('refused');
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    black.send({ type: 'move', channel, ply: 1, move: 'e5' });
    await black.next('game');
    expect((await black.next('game')).game.moves).toEqual(['e4', 'e5']);
  });

  it('ties a comment to a move, and chat only to when it was written', async () => {
    const { anna, channel, white, black } = await annaAgainstBo();
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    black.send({ type: 'move', channel, ply: 1, move: 'e5' });
    const say = async (about?: number, where = channel) => {
      anna.send({ type: 'say', channel: where, text: 'Look', nonce: crypto.randomUUID(), about });
      return (await anna.next('said')).message;
    };
    while ((await anna.next('game')).game.moves.length < 2);
    expect(await say()).toMatchObject({ ply: 2, about: null });
    expect(await say(1)).toMatchObject({ ply: 2, about: 1 });
    expect(await say(9)).toMatchObject({ ply: 2, about: null }); // Nobody can comment on moves still to come.
    expect(await say(1, 1)).toMatchObject({ ply: null, about: null });
  });

  it('shows everyone else where you point, and keeps nothing of it', async () => {
    const { anna, bo, channel, arrive } = await annaAgainstBo();
    const { phone: cia } = await arrive('Cia');
    bo.send({ type: 'point', channel, ply: 0, spot: 'e4' });
    const pointing = { type: 'pointing', channel, member: BO, ply: 0, spot: 'e4' };
    expect(await anna.next('pointing')).toEqual(pointing);
    expect(await cia.next('pointing')).toEqual(pointing); // Those who watch as well.
    bo.send({ type: 'point', channel, ply: 0, spot: null });
    expect(await anna.next('pointing')).toEqual({ ...pointing, spot: null });
    await bo.say('That one', channel);
    expect(bo.received('pointing')).toBe(false);
    for (const spot of ['', 'x'.repeat(21), 4, undefined]) {
      bo.sendRaw(JSON.stringify({ type: 'point', channel, ply: 0, spot }));
      await bo.next('refused');
    }
  });

  it('saves a mark with a message, and always at a moment in the game', async () => {
    const { anna, bo, channel, white } = await annaAgainstBo();
    const say = async (about?: number, spot?: string, where = channel) => {
      anna.send({ type: 'say', channel: where, text: 'Look', nonce: crypto.randomUUID(), about, spot });
      return (await anna.next('said')).message;
    };
    expect(await say(0, 'e4')).toMatchObject({ ply: 0, about: 0, spot: 'e4' });
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    await anna.next('game');
    expect(await say(1, 'e5')).toMatchObject({ ply: 1, about: 1, spot: 'e5' });
    expect(await say(0)).toMatchObject({ about: null, spot: null }); // Nobody played the start.
    expect(await say(undefined, 'e5')).toMatchObject({ about: null, spot: null });
    expect(await say(9, 'e5')).toMatchObject({ about: null, spot: null });
    expect(await say(1, 'x'.repeat(21))).toMatchObject({ about: 1, spot: null });
    expect(await say(1, 'e5', 1)).toMatchObject({ about: null, spot: null }); // There is no board in there.
    bo.send({ type: 'history', channel });
    expect((await bo.next('history')).messages.map(({ spot }) => spot)).toEqual(['e4', 'e5', null, null, null, null]);
  });

  it('saves moves that nobody played with a message, but only if they could have been', async () => {
    const { anna, bo, channel, white, black } = await annaAgainstBo();
    white.send({ type: 'move', channel, ply: 0, move: 'f3' });
    await black.next('game');
    const say = async (about: unknown, line: unknown, where = channel) => {
      anna.sendRaw(JSON.stringify({ type: 'say', channel: where, text: 'What if', nonce: crypto.randomUUID(), about, line }));
      const { about: moment, line: moves } = (await anna.next('said')).message;
      return [moment, moves];
    };
    expect(await say(1, ['e5', 'g4', 'Qh4#'])).toEqual([1, ['e5', 'g4', 'Qh4#']]);
    expect(await say(0, ['e4', 'e5'])).toEqual([0, ['e4', 'e5']]); // The game went another way, and that is the point.
    expect(await say(0, ['e5'])).toEqual([null, null]);
    expect(await say(1, ['e5', 'Ke3'])).toEqual([1, null]);
    expect(await say(2, ['e5'])).toEqual([null, null]); // That moment hasn't come yet.
    expect(await say(undefined, ['e5'])).toEqual([null, null]);
    for (const line of [[], 'e5', [5], Array(101).fill('e5')]) expect(await say(1, line)).toEqual([1, null]);
    expect(await say(1, ['e5'], 1)).toEqual([null, null]); // There is no board in there.

    bo.send({ type: 'history', channel });
    expect((await bo.next('history')).messages.map(({ line }) => line).slice(0, 4)).toEqual([['e5', 'g4', 'Qh4#'], ['e4', 'e5'], null, null]);

    anna.send({ type: 'new-game', kind: 'climb', against: [BO] });
    const { channel: mountain } = await anna.next('channel');
    expect(await say(0, ['7 7'], mountain.id)).toEqual([null, null]); // Only the dice know.
  });

  it('ends when a player resigns or leaves the group, and the chat stays open', async () => {
    const { anna, bo, channel, arrive } = await annaAgainstBo();
    bo.send({ type: 'resign', channel });
    expect((await anna.next('game')).game.ended).toEqual({ how: 'resigned', winner: ANNA });
    await anna.say('Well played', channel);

    const second = await startGame(anna, BO);
    bo.send({ type: 'leave', erase: false });
    expect(await anna.next('game')).toMatchObject({ channel: second.channel, game: { ended: { how: 'left', winner: ANNA } } });
    const cia = await arrive('Cia');
    expect(cia.welcome.channels.filter(({ game }) => game)).toHaveLength(2);
  });

  it('tells you on the start page what is waiting, and nobody else', async () => {
    const { id, cookie, anna, bo, channel, white } = await annaAgainstBo();
    const mine = async (who: string) => (await (await post('/api/groups/mine', {}, who)).json<Mine[]>())[0]!;
    await bo.say('Good luck', channel);
    await anna.next('said');
    const annaMoves = white === anna;
    expect(await mine(cookie)).toMatchObject({ id, you: ANNA, unread: 1, turns: annaMoves ? [channel] : [] });
  });
});

describe('climbing with friends', () => {
  const [CIA, DAG] = [3, 4];
  const always = (die: number) => vi.spyOn(Math, 'random').mockReturnValue((die - 0.5) / 6);
  afterEach(() => vi.restoreAllMocks());

  async function onTheMountain() {
    const group = await annasGroup();
    const [{ phone: bo }, { phone: cia }] = [await group.arrive('Bo'), await group.arrive('Cia')];
    group.anna.send({ type: 'new-game', kind: 'climb', against: [BO, CIA] });
    const { channel } = await group.anna.next('channel');
    const { players } = channel.game!;
    const phones = players.map((player) => ({ [ANNA]: group.anna, [BO]: bo, [CIA]: cia })[player]!);
    const act = async (phone: Phone, ply: number, move: string) => {
      phone.send({ type: 'move', channel: channel.id, ply, move });
      return (await phone.next('game')).game;
    };
    return { ...group, channel: channel.id, players, phones, act };
  }

  it('seats everyone who was picked, and throws the dice for them', async () => {
    const { players, phones, act } = await onTheMountain();
    expect(players.toSorted()).toEqual([ANNA, BO, CIA]);
    always(4);
    expect(await act(phones[0]!, 0, 'roll')).toMatchObject({ moves: [], dice: [4, 4, 4, 4] });
    phones[0]!.send({ type: 'move', channel: 2, ply: 0, move: 'roll' }); // No second try for better dice.
    await phones[0]!.next('refused');
    expect(await act(phones[0]!, 0, '8 8')).toMatchObject({ moves: ['8 8/4444'] });
    expect(await act(phones[0]!, 1, 'anchor')).toMatchObject({ moves: ['8 8/4444', 'anchored'] });
  });

  it('plays on without someone who leaves', async () => {
    const { players, phones, channel } = await onTheMountain();
    phones[0]!.send({ type: 'leave', erase: false });
    expect(await phones[1]!.next('game')).toMatchObject({ channel, game: { ended: null, out: [{ player: players[0], ply: 0 }] } });
    phones[1]!.send({ type: 'resign', channel });
    expect((await phones[2]!.next('game')).game.ended).toBeNull();
    expect((await phones[2]!.next('game')).game.ended).toEqual({ how: 'resigned', winner: players[2] });
  });

  it('refuses too many, too few, strangers and doubles', async () => {
    const { anna } = await onTheMountain();
    for (const against of [[], [BO, BO], [BO, CIA, DAG, 5], [ANNA], [DAG]]) {
      anna.send({ type: 'new-game', kind: 'climb', against });
      await anna.next('refused');
    }
    anna.send({ type: 'new-game', kind: 'chess', against: [BO, CIA] });
    await anna.next('refused');
  });
});
