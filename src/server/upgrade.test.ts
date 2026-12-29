import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { positionAfter } from '../shared/chess';
import { playerOf, turnOf } from '../shared/game';
import { annasGroup, groupWith, Phone, post } from './testing';

const [ANNA, BO] = [1, 2];
const BEFORE_PLAYERS = 8; // How many changes to the database there were when games only had a white and a black.
const ADDED_SINCE = ['spot', 'line', 'past']; // What messages have now, and didn't then.

// As they were stored then: one being played, Bo with white, and one that is over.
const RUNNING = { white: BO, black: ANNA, moves: 'e4 e5 Nf3 Nc6 Bb5 a6 O-O'.split(' '), ended: null, at: 1_766_700_000_000 };
const OVER = { white: ANNA, black: BO, moves: 'f3 e5 g4 Qh4#'.split(' '), ended: { how: 'checkmate', winner: BO }, at: 1_766_600_000_000 };

it('keeps the games from before players were listed, with every message at its moment', async () => {
  const { id, cookie, anna, arrive } = await annasGroup();
  const bo = await arrive('Bo');
  const group = groupWith(id);
  await runInDurableObject(group, (_, { storage }) => {
    for (const [channel, game] of [[2, RUNNING], [3, OVER]] as const) {
      storage.sql.exec("INSERT INTO channels (id, name) VALUES (?, '')", channel);
      storage.sql.exec('INSERT INTO games (channel, game) VALUES (?, ?)', channel, JSON.stringify(game));
    }
    const say = (id: number, text: string, ply: number, about: number | null, reply: number | null) =>
      storage.sql.exec('INSERT INTO messages (id, channel, member, text, at, nonce, ply, about, reply) VALUES (?, 2, ?, ?, 0, ?, ?, ?, ?)', id, BO, text, text, ply, about, reply);
    say(1, 'Good luck', 0, null, null);
    say(2, 'The Spanish', 5, null, null);
    say(3, 'Safe now', 7, 7, 2);
    storage.sql.exec('DROP INDEX messages_by_past');
    for (const column of ADDED_SINCE) storage.sql.exec(`ALTER TABLE messages DROP COLUMN ${column}`);
    storage.sql.exec('DROP TABLE pictures');
    storage.kv.put('schema', BEFORE_PLAYERS);
  });
  await evictDurableObject(group, { webSockets: 'close' });
  await Promise.all([anna.closed, bo.phone.closed]);

  const phone = await Phone.open(id, cookie);
  const [running, over] = (await phone.next('welcome')).channels.flatMap(({ game }) => game ?? []);
  expect(running).toEqual({ ...RUNNING, kind: 'chess', players: [BO, ANNA] });
  expect(over).toEqual({ ...OVER, kind: 'chess', players: [ANNA, BO] });
  expect([turnOf(running!), turnOf(over!), playerOf(over!, 3)]).toEqual([ANNA, null, BO]);

  phone.send({ type: 'history', channel: 2 });
  const { messages } = await phone.next('history');
  expect(messages.map(({ text, ply, about, spot, replyTo }) => [text, ply, about, spot, replyTo?.id])).toEqual([
    ['Good luck', 0, null, null, undefined], ['The Spanish', 5, null, null, undefined], ['Safe now', 7, 7, null, 2],
  ]);
  expect(messages.map(({ ply, about }) => positionAfter(running!.moves.slice(0, about ?? ply!)).fen().split(' ')[0])).toEqual([
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
    'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R',
    'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQ1RK1',
  ]);

  phone.send({ type: 'move', channel: 2, ply: 7, move: 'axb5' });
  expect((await phone.next('game')).game).toMatchObject({ moves: [...RUNNING.moves, 'axb5'], players: [BO, ANNA], ended: null });
});

it('works on after a delivery is undone, and leaves what that one stored for when it comes back', async () => {
  const { id, cookie, anna } = await annasGroup();
  const group = groupWith(id);
  const schema = () => runInDurableObject(group, (_, { storage }) => storage.kv.get<number>('schema')!);
  const newer = (await schema()) + 1;
  const stored = [ // What only that one can follow: a game we don't have, moves of another sort, and a game without any.
    { kind: 'unheard of', moves: ['a move'], ended: { how: 'somehow', winner: BO } },
    { kind: 'climb', moves: [{ of: 'another sort' }], ended: null },
    { kind: 'climb', ended: null },
  ].map((game) => JSON.stringify({ ...game, players: [ANNA, BO] }));
  await runInDurableObject(group, (_, { storage }) => {
    storage.kv.put('schema', newer);
    for (const game of stored) {
      const { id: channel } = storage.sql.exec("INSERT INTO channels (name) VALUES ('') RETURNING id").one();
      storage.sql.exec('INSERT INTO games (channel, game) VALUES (?, ?)', channel, game);
    }
  });
  await evictDurableObject(group, { webSockets: 'close' });
  await anna.closed;

  const phone = await Phone.open(id, cookie);
  const { channels } = await phone.next('welcome');
  const table = { name: expect.stringContaining('table'), game: null };
  expect(channels).toMatchObject([{ name: 'general' }, { id: 2, ...table }, { id: 3, ...table }, { id: 4, ...table }]);
  for (const channel of [2, 3, 4]) expect(await phone.say('Where did our game go?', channel)).toMatchObject({ channel, ply: null });
  expect(await (await post('/api/groups/mine', {}, cookie)).json()).toMatchObject([{ id, turns: [] }]);

  expect(await schema()).toBe(newer);
  const kept = await runInDurableObject(group, (_, { storage }) => storage.sql.exec('SELECT game FROM games ORDER BY channel').toArray());
  expect(kept.map(({ game }) => game)).toEqual(stored);
});
