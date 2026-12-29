import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../shared/game';
import type { Command, Mine } from '../shared/protocol';
import type { Time } from '../shared/time';
import { TIMES } from '../shared/time';
import { annasGroup, groupWith, Phone, post } from './testing';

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

describe('a rematch', () => {
  /** Anna and Bo have a table, with a message about the first move. */
  async function atTheTable() {
    const group = await annasGroup();
    const { phone: bo } = await group.arrive('Bo');
    const { channel, game } = await startGame(group.anna, BO);
    const phones = { [ANNA]: group.anna, [BO]: bo } as Record<number, Phone>;
    phones[game.players[0]!]!.send({ type: 'move', channel, ply: 0, move: 'e4' });
    await group.anna.next('game');
    group.anna.send({ type: 'say', channel, text: 'Bold', nonce: 'bold', about: 1, spot: 'e4' });
    const { message } = await group.anna.next('said');
    const send = async (phone: Phone, command: Command): Promise<Game> => {
      phone.send(command);
      phone.send({ type: 'history', channel });
      await phone.next('history'); // By now the one before it is done.
      return stored(channel);
    };
    const stored = (id: number): Promise<Game> =>
      runInDurableObject(groupWith(group.id), (_, { storage }) => JSON.parse(storage.sql.exec<{ game: string }>('SELECT game FROM games WHERE channel = ?', id).one().game) as Game);
    const messagesIn = async (id: number) => {
      group.anna.send({ type: 'history', channel: id });
      return (await group.anna.next('history')).messages;
    };
    return { ...group, bo, channel, game, message, send, stored, messagesIn };
  }

  it('begins when both have asked for it, at the same table and with the other one first', async () => {
    const { anna, bo, channel, game, send } = await atTheTable();
    expect(await send(anna, { type: 'rematch', channel })).toMatchObject({ ended: null, moves: ['e4'] }); // Not while they play.
    await send(bo, { type: 'resign', channel });
    const asked = await send(anna, { type: 'rematch', channel });
    expect(asked).toMatchObject({ ended: { winner: ANNA }, wants: [ANNA] });
    expect(await send(anna, { type: 'rematch', channel })).toEqual(asked);
    const next = await send(bo, { type: 'rematch', channel });
    expect(next).toMatchObject({ kind: 'chess', ended: null, moves: [], round: 1, players: game.players.toReversed() });
    expect(next.wants).toBeUndefined();
  });

  it('begins at once when both have auto rematch on, every time, until one turns it off', async () => {
    const { anna, bo, channel, send } = await atTheTable();
    await send(anna, { type: 'auto-rematch', channel, on: true });
    expect(await send(bo, { type: 'auto-rematch', channel, on: true })).toMatchObject({ ended: null, moves: ['e4'] });
    expect(await send(bo, { type: 'resign', channel, round: 0 })).toMatchObject({ ended: null, round: 1, auto: [ANNA, BO] });
    expect(await send(anna, { type: 'resign', channel, round: 0 })).toMatchObject({ ended: null, round: 1 }); // Meant for the game before.
    expect(await send(anna, { type: 'resign', channel, round: 1 })).toMatchObject({ ended: null, round: 2 });
    await send(anna, { type: 'auto-rematch', channel, on: false });
    expect(await send(anna, { type: 'resign', channel })).toMatchObject({ ended: { winner: BO }, round: 2, auto: [BO] });
    expect(await send(anna, { type: 'rematch', channel })).toMatchObject({ ended: null, round: 3 }); // Bo had asked already.
  });

  it('keeps the chat at the table, and the game before it with its comments in a place of its own', async () => {
    const { anna, bo, channel, message, send, stored, messagesIn } = await atTheTable();
    await send(bo, { type: 'resign', channel });
    await send(anna, { type: 'rematch', channel });
    bo.send({ type: 'rematch', channel });
    const { channel: past } = await anna.next('channel');
    expect(past.game).toMatchObject({ moves: ['e4'], ended: { winner: ANNA }, next: channel });
    await anna.say('Once more', channel);
    expect((await messagesIn(channel)).map(({ text, ply, about, spot }) => [text, ply, about, spot])).toEqual([['Bold', null, null, null], ['Once more', 0, null, null]]);
    expect(await messagesIn(past.id)).toEqual([{ ...message, channel: past.id }]);

    await anna.say('It was', past.id, 'answer', message.id);
    expect((await messagesIn(past.id)).at(-1)?.replyTo?.text).toBe('Bold');
    anna.send({ type: 'rematch', channel: past.id }); // Its table has gone on already.
    expect((await messagesIn(past.id)).length).toBe(2);
    expect((await stored(past.id)).wants).toBeUndefined();

    // It is one message in two places.
    bo.send({ type: 'react', message: message.id, emoji: '🔥' });
    expect([(await anna.next('reacted')).channel, (await anna.next('reacted')).channel]).toEqual([channel, past.id]);
    anna.send({ type: 'delete', message: message.id });
    expect([(await bo.next('deleted')).channel, (await bo.next('deleted')).channel]).toEqual([channel, past.id]);
    expect((await messagesIn(past.id)).map(({ text }) => text)).toEqual(['It was']);
  });

  it('never begins without someone, or for those who only watch', async () => {
    const { anna, bo, arrive, channel, send, stored } = await atTheTable();
    const { phone: carin } = await arrive('Carin');
    expect((await send(carin, { type: 'auto-rematch', channel, on: true })).auto).toBeUndefined();
    await send(anna, { type: 'auto-rematch', channel, on: true });
    await send(bo, { type: 'auto-rematch', channel, on: true });
    bo.send({ type: 'leave', erase: false });
    await bo.closed;
    expect(await stored(channel)).toMatchObject({ ended: { how: 'left', winner: ANNA } });
    expect(await send(anna, { type: 'rematch', channel })).toMatchObject({ ended: { how: 'left' } });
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

describe('a game with secrets', () => {
  const [CARIN, DAVID] = [3, 4];

  /** Anna, Bo and Carin travel, and David watches. */
  async function travelling() {
    const { id, anna, cookie, arrive } = await annasGroup();
    const [bo, carin, david] = [await arrive('Bo'), await arrive('Carin'), await arrive('David')];
    const phones: Readonly<Record<number, Phone>> = { [ANNA]: anna, [BO]: bo.phone, [CARIN]: carin.phone, [DAVID]: david.phone };
    const cookies: Readonly<Record<number, string>> = { [ANNA]: cookie, [BO]: bo.cookie, [CARIN]: carin.cookie, [DAVID]: david.cookie };
    anna.send({ type: 'new-game', kind: 'rails', against: [BO, CARIN] });
    const seen = await Promise.all(Object.values(phones).map(async (phone) => (await phone.next('channel')).channel));
    const { id: channel, game } = seen[0]!;
    const plays = async (ply: number, move: string): Promise<Game[]> => {
      phones[game!.players[0]!]!.send({ type: 'move', channel, ply, move });
      return Promise.all(Object.values(phones).map(async (phone) => (await phone.next('game')).game));
    };
    return { id, channel, phones, cookies, players: game!.players, plays, dealt: seen.map((one) => one.game!) };
  }
  /** Which players' cards and trips a phone was told when they were dealt. */
  const known = ({ start, players }: Game): number[] => start!.split('/').slice(1).flatMap((part, seat) => (part === '' ? [] : [players[seat]!]));

  it('deals everyone cards that only their own phone is told', async () => {
    const { dealt } = await travelling();
    expect(dealt.map(known)).toEqual([[ANNA], [BO], [CARIN], []]);
    expect(new Set(dealt.map(({ start }) => start!.split('/')[0])).size).toBe(1); // The open cards are for all to see.
  });

  it('tells the others that something was taken or kept, but not what', async () => {
    const { players, plays, dealt } = await travelling();
    const first = players[0]!;
    await plays(0, 'keep 0 2');
    for (const [index, { moves }] of (await plays(1, 'take')).entries()) {
      if (index + 1 === first) expect(moves).toEqual([expect.stringMatching(/^kept 2\/\d+ \d+$/), expect.stringMatching(/^pile\/\w+$/)]);
      else expect(moves).toEqual(['kept 2', 'pile']);
    }
    const wagon = dealt[0]!.start!.split('/')[0]!.split(' ').slice(-5).findIndex((card) => card !== 'engine'); // An engine can't be the second card.
    const taken = (await plays(2, `take ${wagon}`)).map(({ moves }) => moves[2]);
    expect(new Set(taken).size).toBe(1); // What lies open is no secret.
  });

  it('hides as much from someone who comes back or only just joined, until it is over', async () => {
    const { id, channel, phones, cookies, players, plays } = await travelling();
    await plays(0, 'keep 0 1');
    const [first, second, third] = players as [number, number, number];
    const comesBack = async (member: number): Promise<Game> => {
      const { channels } = await (await Phone.open(id, cookies[member]!)).next('welcome');
      return channels.find((one) => one.id === channel)!.game!;
    };
    expect([known(await comesBack(first)), known(await comesBack(second)), known(await comesBack(DAVID))]).toEqual([[first], [second], []]);
    expect((await comesBack(second)).moves).toEqual(['kept 2']);

    phones[second]!.send({ type: 'resign', channel });
    expect((await phones[third]!.next('game')).game.start!.split('/').slice(1).filter(Boolean)).toHaveLength(1);
    phones[first]!.send({ type: 'resign', channel });
    const { game } = await phones[DAVID]!.next('game').then(() => phones[DAVID]!.next('game'));
    expect([game.ended, known(game), game.moves[0]]).toEqual([{ how: 'resigned', winner: third }, players, expect.stringMatching(/^kept 2\//)]);
    expect(known(await comesBack(DAVID))).toEqual(players);
  });
});

describe('a limit on time', () => {
  afterEach(() => vi.restoreAllMocks());
  const [DAY, MINUTE] = [86_400_000, 60_000];
  const [A_DAY, FIVE] = [{ each: DAY }, { each: 5 * MINUTE, back: 5_000 }];
  const STRICT = { ...FIVE, back: 0 };

  /** Anna always begins, and time passes when we say so. */
  async function withLimit(time: Time, kind: 'chess' | 'climb' = 'chess') {
    const group = await annasGroup();
    const { phone: bo } = await group.arrive('Bo');
    const { phone: carin } = await group.arrive('Carin');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    group.anna.send({ type: 'new-game', kind, against: kind === 'chess' ? [BO] : [BO, 3], time });
    const { id: channel, game } = (await group.anna.next('channel')).channel;
    const stored = (): Promise<Game> =>
      runInDurableObject(groupWith(group.id), (_, { storage }) => JSON.parse(storage.sql.exec<{ game: string }>('SELECT game FROM games WHERE channel = ?', channel).one().game) as Game);
    const send = async (phone: Phone, command: Command): Promise<Game> => {
      phone.send(command);
      phone.send({ type: 'history', channel });
      await phone.next('history'); // By now the one before it is done.
      return stored();
    };
    const moves = async (...played: string[]): Promise<Game> => {
      for (const [ply, move] of played.entries()) await send([group.anna, bo][ply % 2]!, { type: 'move', channel, ply, move });
      return stored();
    };
    const decides = (phone: Phone, type: 'more-time' | 'time-out'): Promise<Game> => send(phone, { type, channel });
    const pass = (ms: number): void => void (now += ms);
    const ring = (): Promise<boolean> => runDurableObjectAlarm(groupWith(group.id));
    return { ...group, bo, carin, channel, game: game!, stored, moves, decides, pass, ring, began: now };
  }

  it('is one of those you can choose from', async () => {
    const { anna, arrive } = await annasGroup();
    await arrive('Bo');
    for (const time of [null, 5, {}, { each: 1 }, { each: DAY, back: 0 }, { each: 5 * MINUTE }, { each: 5 * MINUTE, back: 99 }]) {
      anna.sendRaw(JSON.stringify({ type: 'new-game', kind: 'chess', against: [BO], time }));
      await anna.next('refused');
    }
    for (const time of [...TIMES.map((one) => one.time), STRICT]) {
      anna.send({ type: 'new-game', kind: 'chess', against: [BO], time });
      expect((await anna.next('channel')).channel.game!.time).toEqual(time);
    }
  });

  it('starts over with every turn, and nobody is out before the others say so', async () => {
    const { anna, bo, carin, moves, decides, pass, ring, began, game } = await withLimit(A_DAY);
    expect(game.since).toBe(began);
    pass(DAY / 2);
    const playing = await moves('e4');
    expect(playing.since).toBe(began + DAY / 2);
    expect(await decides(anna, 'time-out')).toEqual(playing); // Bo has time left.
    pass(DAY);
    expect(await ring()).toBe(true);
    expect(await decides(bo, 'more-time')).toEqual(playing); // Not for the one who is late,
    expect(await decides(carin, 'time-out')).toEqual(playing); // nor for those who only watch.
    const longer = await decides(anna, 'more-time');
    expect(longer).toMatchObject({ ended: null, since: began + 1.5 * DAY });
    expect(await decides(anna, 'time-out')).toEqual(longer);
    pass(DAY);
    expect((await decides(anna, 'time-out')).ended).toEqual({ how: 'time', winner: ANNA });
  });

  it('lets a late move count for as long as nobody has said anything', async () => {
    const { anna, moves, decides, pass } = await withLimit(FIVE);
    await moves('e4', 'e5');
    pass(6 * MINUTE);
    const late = await moves('e4', 'e5', 'Nf3');
    expect(late).toMatchObject({ ended: null, left: { [ANNA]: 5_000 } });
    expect(await decides(anna, 'time-out')).toEqual(late); // Now it's Bo's turn, and he has time.
    pass(6 * MINUTE);
    expect((await decides(anna, 'more-time')).left).toEqual({ [ANNA]: 5_000, [BO]: MINUTE });
  });

  it('ends by itself on a strict clock', async () => {
    const { moves, stored, pass, ring } = await withLimit(STRICT);
    expect(await ring()).toBe(false); // Nothing runs yet.
    expect((await moves('e4', 'e5')).left).toEqual({ [ANNA]: 5 * MINUTE, [BO]: 5 * MINUTE });
    pass(5 * MINUTE);
    expect(await ring()).toBe(true);
    expect((await stored()).ended).toEqual({ how: 'time', winner: BO });
  });

  it.each(['move', 'more-time'] as const)('ends on a strict clock even when a %s comes before the alarm', async (type) => {
    const { anna, bo, channel, moves, stored, pass } = await withLimit(STRICT);
    await moves('e4', 'e5');
    pass(5 * MINUTE);
    if (type === 'move') anna.send({ type, channel, ply: 2, move: 'Nf3' });
    else bo.send({ type, channel });
    while (!(await stored()).ended);
    expect(await stored()).toMatchObject({ ended: { how: 'time', winner: BO }, moves: ['e4', 'e5'] });
  });

  it('goes on without someone when several play', async () => {
    const { bo, decides, pass, began } = await withLimit(A_DAY, 'climb');
    pass(DAY);
    const next = await decides(bo, 'time-out');
    expect(next).toMatchObject({ ended: null, out: [{ player: ANNA, ply: 0 }], since: began + DAY });
    expect(await decides(bo, 'time-out')).toEqual(next); // Now it's Bo's own turn, and he has a day.
  });

  it('looks after several games with one alarm', async () => {
    const { anna, stored, moves, pass, ring } = await withLimit(STRICT);
    anna.send({ type: 'new-game', kind: 'chess', against: [3], time: A_DAY });
    await anna.next('channel');
    await moves('e4', 'e5');
    pass(5 * MINUTE);
    await ring();
    expect((await stored()).ended).toEqual({ how: 'time', winner: BO });
    expect(await ring()).toBe(true); // Set again, for the other one.
  });
});
