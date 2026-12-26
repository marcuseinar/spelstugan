import { describe, expect, it } from 'vitest';
import type { Game } from '../shared/game';
import type { Mine } from '../shared/protocol';
import type { Phone } from './testing';
import { annasGroup, post } from './testing';

const ANNA = 1;
const BO = 2;

async function startGame(phone: Phone, against: number): Promise<{ channel: number; game: Game }> {
  phone.send({ type: 'new-game', against });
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
