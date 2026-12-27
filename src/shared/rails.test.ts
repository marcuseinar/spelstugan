import { describe, expect, it } from 'vitest';
import type { Game } from './game';
import { giveUp, howItEnded, nameOf, newGame, play, playerOf, roundOf, seenBy, stillIn, turnOf, wordsFor } from './game';
import { LIMITS } from './protocol';
import type { Card, Rails } from './rails';
import { CARDS, choicesIn, isMade, nameOfTrack, railsAt, totalOf } from './rails';
import { CITIES, TRACKS, TRIPS } from './world';

const [ANNA, BO, CIA, WATCHER] = [1, 2, 3, 9];

const line = (name: string): number => [...TRACKS.keys()].findIndex((track) => nameOfTrack(track) === name);
const trips = (...names: string[]): number[] => names.map((name) => TRIPS.findIndex(([from, to]) => `${from}–${to}` === name));

const lots = (cards: Partial<Record<Card, number>>): string => CARDS.flatMap((card) => Array<Card>(cards[card] ?? 0).fill(card)).join(' ');
const RICH = lots({ red: 9, yellow: 9, green: 9, blue: 9, black: 9, white: 9 });
const DEALT = [trips('London–Vancouver', 'Istanbul–Honolulu', 'Mexico–Tokyo'), trips('London–Sydney', 'Rome–Perth', 'Nairobi–Sydney'), trips('Rio–Delhi', 'Dakar–Yakutsk', 'Lima–Tokyo')];

/** A game in which Anna, Bo and maybe Cia were dealt these cards, and those trips. */
const table = (...hands: string[]): Game => ({
  kind: 'rails',
  players: [ANNA, BO, CIA].slice(0, hands.length),
  moves: [],
  ended: null,
  start: ['red blue engine green white', ...hands.map((hand, seat) => `${hand}:${DEALT[seat]!.join(' ')}`)].join('/'),
});

/** Plays for whoever has the turn. After a slash comes the card that chance brings, and lines go by their names. */
function after(game: Game, ...steps: string[]): Game {
  return steps.reduce((before, step) => {
    const [move, card] = step.split('/') as [string, Card?];
    const next = play(before, turnOf(before)!, move.replace(/^lay (.+)/, (_, name) => `lay ${line(name)}`), () => CARDS.indexOf(card ?? 'red') + 1);
    if (!next) throw new Error(`${step} was refused`);
    return next;
  }, game);
}
const now = (game: Game): Rails => railsAt(game, game.moves.length);
const KEEP = 'keep 0 1';
const WAIT = ['take', 'take', 'take', 'take'];

/** Anna lays these, two a turn, while the others only take cards. */
function laying(game: Game, ...names: string[]): Game {
  const others = (before: Game): Game => (turnOf(before) === ANNA || before.ended ? before : others(after(before, ...(now(before).seats[turnOf(before)!]!.least > 0 ? [KEEP] : []), ...WAIT)));
  return names.reduce((before, name) => others(after(before, `lay ${name}`)), now(game).seats[ANNA]!.least > 0 ? after(game, KEEP) : game);
}

describe('the world', () => {
  it('has one line at most between two cities, and lets you travel from anywhere to anywhere', () => {
    expect(new Set(TRACKS.map(([from, to]) => [from, to].sort().join())).size).toBe(TRACKS.length);
    const reached = new Set<string>([CITIES[0]]);
    for (const city of reached) for (const [from, to] of TRACKS) if (from === city || to === city) reached.add(from).add(to);
    expect(reached.size).toBe(CITIES.length);
  });

  it('has cities that friends can point at', () => {
    for (const city of CITIES) expect(city.length).toBeLessThanOrEqual(LIMITS.spot);
  });
});

describe('a turn', () => {
  it('starts from cards for everyone, one more for each later seat, and three trips that nobody else has', () => {
    for (const players of [[1, 2], [1, 2, 3], [1, 2, 3, 4]]) {
      const { open, seats, player, left } = railsAt(newGame('rails', players), 0);
      expect([open.length, player, left]).toEqual([5, 1, 2]);
      expect(players.map((one) => seats[one]!.cards)).toEqual(players.map((one) => 3 + one));
      const offered = players.flatMap((one) => seats[one]!.offered!);
      expect([offered.length, new Set(offered).size]).toEqual([3 * players.length, 3 * players.length]);
    }
  });

  it('begins the first time with the trips you keep, two at least', () => {
    const game = table('red red', 'red');
    for (const move of ['take', 'ask', 'keep 0', 'keep 1 1', 'keep 0 3', 'keep', 'lay 3']) expect(play(game, ANNA, move)).toBeNull();
    expect(now(after(game, 'keep 0 2'))).toMatchObject({ player: ANNA, left: 2, seats: { [ANNA]: { trips: 2, least: 0, offered: null, kept: trips('London–Vancouver', 'Mexico–Tokyo') } } });
  });

  it('has two things in it, and two cards are one of them', () => {
    const one = after(table('red red', 'red'), KEEP, 'take 1/black', 'take/yellow');
    expect(now(one)).toMatchObject({ player: ANNA, left: 1, half: false, open: ['red', 'black', 'engine', 'green', 'white'], seats: { [ANNA]: { cards: 4, hand: { red: 2, blue: 1, yellow: 1 } } } });
    expect(now(after(one, 'take')).half).toBe(true);
    expect(now(after(one, 'take', 'take'))).toMatchObject({ player: BO, turn: 2, left: 2, half: false });
  });

  it('counts an open engine as both cards, but not one from the pile', () => {
    const game = after(table('red red', 'red'), KEEP);
    expect(now(after(game, 'take 2/blue'))).toMatchObject({ left: 1, half: false, seats: { [ANNA]: { hand: { engine: 1 } } } });
    expect(now(after(game, 'take/engine'))).toMatchObject({ left: 2, half: true, seats: { [ANNA]: { hand: { engine: 1 } } } });
    expect(play(after(game, 'take'), ANNA, 'take 2')).toBeNull();
  });

  it('lets you lay a line for cards of its colour, with engines for those you miss', () => {
    const laid = after(table('green green engine engine', 'red'), KEEP, 'lay San Francisco–New York');
    expect(laid.moves.at(-1)).toBe(`${line('San Francisco–New York')}/2 1`);
    expect(now(laid)).toMatchObject({ left: 1, laid: { [line('San Francisco–New York')]: ANNA }, seats: { [ANNA]: { wagons: 15, points: 4, cards: 1, hand: { green: 0, engine: 1 } } } });
  });

  it('refuses what the rules or the moment do not allow', () => {
    const game = after(table('red red green black', 'red'), KEEP);
    const refused = (from: Game, name: string): void => expect(play(from, turnOf(from)!, `lay ${line(name)}`)).toBeNull();
    refused(game, 'Rome–Istanbul'); // No blue card.
    refused(after(game, 'take/blue'), 'Rome–Istanbul'); // Halfway through taking two.
    refused(after(game, 'lay London–Rome', 'take', 'take', KEEP), 'London–Rome'); // Someone has it.
    expect(play(game, BO, KEEP)).toBeNull();
    for (const move of ['', 'roll', 'take 5', 'take x', 'take 1 2', 'take 01', 'lay', 'lay -1', 'lay 99', 'keep 0', 'constructor']) expect(play(game, ANNA, move)).toBeNull();
  });

  it('offers new trips that nobody has, and one at least has to be kept', () => {
    const asked = after(table('red red', 'red'), KEEP, 'ask');
    const { offered } = now(asked).seats[ANNA]!;
    const held = [...DEALT[0]!.slice(0, 2), ...DEALT[1]!];
    expect([offered!.length, offered!.some((one) => held.includes(one))]).toEqual([3, false]);
    for (const move of ['take', 'lay 3', 'keep']) expect(play(asked, ANNA, move)).toBeNull();
    expect(now(after(asked, 'keep 1'))).toMatchObject({ player: ANNA, left: 1, seats: { [ANNA]: { trips: 3, kept: [...held.slice(0, 2), offered![1]] } } });
    expect(turnOf(after(asked, 'keep 1', 'ask'))).toBe(ANNA);
    expect(turnOf(after(asked, 'keep 1', 'ask', 'keep 0'))).toBe(BO);
  });
});

describe('the points', () => {
  const WORLD = ['Honolulu–Tokyo', 'Beijing–Tokyo', 'Istanbul–Beijing', 'Rome–Istanbul', 'New York–Rome', 'San Francisco–New York', 'San Francisco–Honolulu'];

  it('go up by twenty for the first who gets all the way around the world', () => {
    const nearly = laying(table(RICH, 'red'), ...WORLD.slice(0, -1));
    expect(now(nearly)).toMatchObject({ around: null, seats: { [ANNA]: { points: 2 + 1 + 2 + 1 + 6 + 4 } } });
    expect(now(laying(nearly, WORLD.at(-1)!))).toMatchObject({ around: ANNA, seats: { [ANNA]: { points: 16 + 2 + 20 } } });
  });

  it('do not go up for a ring that comes back the same way', () => {
    const ring = laying(table(RICH, 'red'), 'Honolulu–Tokyo', 'Tokyo–Bangkok', 'Bangkok–Perth', 'Perth–Sydney', 'Honolulu–Sydney');
    expect(now(ring)).toMatchObject({ around: null, seats: { [ANNA]: { wagons: 3 } } });
  });

  it('come from trips when it is over, and go down for those that are not made', () => {
    const game = laying(table(RICH, 'red'), 'Honolulu–Tokyo', 'Beijing–Tokyo', 'Istanbul–Beijing');
    const [vancouver, honolulu] = trips('London–Vancouver', 'Istanbul–Honolulu') as [number, number];
    expect([isMade(now(game), ANNA, honolulu), isMade(now(game), ANNA, vancouver), isMade(now(game), BO, honolulu)]).toEqual([true, false, false]);
    expect(totalOf(now(game), ANNA)).toBe(2 + 1 + 2 + 5 - 6);
  });
});

describe('the end', () => {
  const NEARLY = ['Honolulu–Sydney', 'Lima–Sydney', 'Rio–Nairobi']; // 15 of the 18 wagons.

  it('comes when everyone has had one more turn after the round in which someone had two wagons left', () => {
    const three = laying(table(RICH, RICH, RICH), ...NEARLY);
    expect([now(three).last, turnOf(three)]).toEqual([null, ANNA]);
    const last = after(three, 'lay London–Rome');
    expect([now(last).round, now(last).last, turnOf(last)]).toEqual([2, 3, BO]);
    const done = after(last, ...WAIT, ...WAIT, ...WAIT, ...WAIT, 'take', 'take', 'take');
    expect([done.ended, turnOf(done)]).toEqual([null, CIA]);
    const over = after(done, 'take');
    expect([over.ended, howItEnded(over, over.ended!)]).toEqual([{ how: 'points', winner: ANNA }, 'on points']);
  });

  it('is a draw when the best have the same', () => {
    const [annas, bos] = [trips('Mexico–Tokyo', 'Nairobi–Sydney', 'Lima–Tokyo'), trips('Stockholm–Bangkok', 'New York–Delhi', 'Lima–Cape Town')]; // Both keep 5 and 6.
    const game = { ...table(RICH, RICH), start: `red blue engine green white/${RICH}:${annas.join(' ')}/${RICH}:${bos.join(' ')}` };
    const same = after(game, KEEP, 'lay Honolulu–Sydney', 'lay Rio–Nairobi', KEEP, 'lay Lima–Sydney', 'lay Nairobi–Perth', 'lay New York–Rome', 'lay Istanbul–Beijing', 'lay Bangkok–Perth', 'lay Cairo–Nairobi');
    const over = after(same, ...WAIT, ...WAIT);
    expect([ANNA, BO].map((player) => totalOf(now(over), player))).toEqual([9 + 9 + 6 + 2 - 11, 9 + 9 + 6 + 2 - 11]);
    expect(over.ended).toEqual({ how: 'points', winner: null });
  });

  it('also comes when whoever had the last turn leaves instead, and they win nothing', () => {
    const last = after(laying(table(RICH, 'red', RICH), ...NEARLY), 'lay London–Rome', ...WAIT, ...WAIT, ...WAIT, ...WAIT);
    expect([last.ended, turnOf(last)]).toEqual([null, CIA]);
    expect(giveUp(last, CIA, 'left')!.ended).toEqual({ how: 'points', winner: ANNA });
    expect(giveUp(last, ANNA, 'resigned')!.ended).toBeNull();
  });

  it('does not come because someone leaves early: their lines stay, and the others go on', () => {
    const game = after(table(RICH, RICH, RICH), KEEP, 'lay London–Rome', 'take');
    const without = giveUp(game, ANNA, 'resigned')!;
    expect([turnOf(without), stillIn(without), now(without).laid, now(without).half]).toEqual([BO, [BO, CIA], { [line('London–Rome')]: ANNA }, false]);
    const round = after(without, KEEP, ...WAIT, KEEP, ...WAIT);
    expect([turnOf(round), now(round).round]).toEqual([BO, 2]);
    expect(giveUp(round, BO, 'left')!.ended).toEqual({ how: 'left', winner: CIA });
  });
});

describe('the log', () => {
  it('tells what everyone could see, and the whole game can be told again from it', () => {
    const game = after(table('red red', 'red'), KEEP, 'take 2/blue', 'take 0', 'take/white', KEEP, 'lay London–Rome', 'ask', 'keep 2');
    expect(game.moves.map((_, move) => [playerOf(game, move), roundOf(game, move), nameOf(game, move), wordsFor(game, move)])).toEqual([
      [ANNA, 1, 'kept 2', 'kept 2 trips'], [ANNA, 1, 'engine', 'took an engine'], [ANNA, 1, 'red', 'took a red card'], [ANNA, 1, 'pile', 'took a card from the pile'],
      [BO, 2, 'kept 2', 'kept 2 trips'], [BO, 2, 'London–Rome', 'laid London–Rome'], [BO, 2, 'new trips', 'asked for new trips'], [BO, 2, 'kept 1', 'kept 1 trip'],
    ]);
    expect(now(JSON.parse(JSON.stringify(game)))).toEqual(now(game));
    expect(railsAt(game, 3).seats[ANNA]!.hand).toMatchObject({ red: 3, white: 0, engine: 1 });
  });
});

describe('what a friend may see', () => {
  /** A whole game by chance, in which lines are laid as soon as someone can. */
  function anyGame(players: readonly number[]): Game[] {
    const games = [newGame('rails', players)];
    while (!games.at(-1)!.ended) {
      const [game, choices] = [games.at(-1)!, choicesIn(now(games.at(-1)!))];
      const lines = choices.filter((choice) => choice.startsWith('lay'));
      const some = lines.length > 0 && Math.random() < 0.8 ? lines : choices.filter((choice) => choice !== 'ask' || Math.random() < 0.1);
      games.push(play(game, turnOf(game)!, some[Math.floor(Math.random() * some.length)]!)!);
    }
    return games;
  }

  it('is all but the cards and trips that only someone else knows, at every moment of any game', () => {
    for (let count = 0; count < 12; count++) {
      const players = [ANNA, BO, CIA, 4].slice(0, 2 + (count % 3));
      const games = anyGame(players);
      expect(games.length).toBeGreaterThan(20);
      for (const game of games.slice(0, -1)) {
        const truth = now(game);
        for (const { cards, hand, wagons, kept, trips } of Object.values(truth.seats)) {
          expect([cards, trips]).toEqual([CARDS.reduce((sum, card) => sum + hand![card], 0), kept!.length]);
          expect(Math.min(wagons, ...Object.values(hand!))).toBeGreaterThanOrEqual(0);
        }
        for (const viewer of [...players, WATCHER]) {
          const seats = Object.fromEntries(Object.entries(truth.seats).map(([player, seat]) => [player, Number(player) === viewer ? seat : { ...seat, hand: null, kept: null, offered: null }]));
          expect(now(seenBy(game, viewer))).toEqual({ ...truth, seats });
        }
      }
    }
  });

  it('is the same whatever the others hide', () => {
    const hidden = (hand: string, dealt: readonly number[], card: Card, keep: string): Game => {
      const game = { ...table('red red', hand), start: `red blue engine green white/red red:0 1 2/${hand}:${dealt.join(' ')}` };
      const asked = after(game, KEEP, ...WAIT, keep, `take/${card}`, 'take 0/blue', 'ask');
      return after(asked, card === 'red' ? 'keep 0' : 'keep 2');
    };
    const [one, other] = [hidden('red blue green white black', [3, 4, 5], 'red', 'keep 0 1'), hidden('black engine black black red', [9, 8, 7], 'engine', 'keep 1 2')];
    expect(one).not.toEqual(other);
    for (const viewer of [ANNA, WATCHER]) expect(JSON.stringify(seenBy(one, viewer))).toBe(JSON.stringify(seenBy(other, viewer)));
    expect(seenBy(one, BO).start).toBe('red blue engine green white//red blue green white black:3 4 5');
  });

  it('is everything once it is over', () => {
    const game = giveUp(after(table('red red', 'red'), KEEP, 'take/blue'), ANNA, 'resigned')!;
    expect(seenBy(game, WATCHER)).toEqual(game);
  });
});
