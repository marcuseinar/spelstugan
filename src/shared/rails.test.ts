import { describe, expect, it } from 'vitest';
import type { Game } from './game';
import { giveUp, howItEnded, nameOf, newGame, play, playerOf, roundOf, seenBy, stillIn, turnOf, wordsFor } from './game';
import { LIMITS } from './protocol';
import type { Card, Rails } from './rails';
import { CARDS, choicesIn, DECK, isMade, longestOf, nameOfTrack, pileIn, POINTS, railsAt, scoresIn } from './rails';
import { CITIES, TRACKS, TRIPS } from './world';

const [ANNA, BO, CIA, WATCHER] = [1, 2, 3, 9];

const placeOf = (name: string, names: readonly string[]): number => {
  if (!names.includes(name)) throw new Error(`${name} is not on the map`);
  return names.indexOf(name);
};
const track = (name: string): number => placeOf(name, [...TRACKS.keys()].map(nameOfTrack));
const trips = (...names: string[]): number[] => names.map((name) => placeOf(name, TRIPS.map(([from, to]) => `${from}–${to}`)));

const lots = (cards: Partial<Record<Card, number>>): string => CARDS.flatMap((card) => Array<Card>(cards[card] ?? 0).fill(card)).join(' ');
const RICH = lots({ red: 9, yellow: 9, green: 9, blue: 9, black: 9, white: 9 });
const DEALT = [trips('London–Vancouver', 'Istanbul–Tokyo', 'Lima–Cape Town'), trips('Delhi–Sydney', 'Rome–Perth', 'Stockholm–Dakar'), trips('Rio–Honolulu', 'Reykjavik–Yakutsk', 'Moscow–Bangkok')];

/** A game in which Anna, Bo and maybe Cia were dealt these cards, and those trips. */
const table = (...hands: string[]): Game => dealt(DEALT, ...hands);
const dealt = (theirs: readonly (readonly number[])[], ...hands: string[]): Game => ({
  kind: 'rails',
  players: [ANNA, BO, CIA].slice(0, hands.length),
  moves: [],
  ended: null,
  start: ['red blue engine green white', ...hands.map((hand, seat) => `${hand}:${theirs[seat]!.join(' ')}`)].join('/'),
});

const now = (game: Game): Rails => railsAt(game, game.moves.length);
const countOf = (hand: Rails['used']): number => CARDS.reduce((sum, card) => sum + hand[card], 0);

/** Plays for whoever has the turn. After a slash comes the card that chance turns up, and tracks go by their names. */
function after(game: Game, ...steps: string[]): Game {
  return steps.reduce((before, step) => {
    const [move, card] = step.split('/') as [string, Card?];
    const rolls = move.startsWith('take') ? [pileIn(now(before)).indexOf(card ?? 'red') + 1] : [];
    const next = play(before, turnOf(before)!, move.replace(/^lay (.+)/, (_, name) => `lay ${track(name)}`), () => rolls.shift() ?? 1);
    if (!next) throw new Error(`${step} was refused`);
    return next;
  }, game);
}
const KEEP = 'keep 0 1';
const WAIT = ['take', 'take'];

/** Anna lays these, one a turn, while the others only take cards. */
function laying(game: Game, ...names: string[]): Game {
  const others = (before: Game): Game => (turnOf(before) === ANNA || before.ended ? before : others(after(before, ...(now(before).seats[turnOf(before)!]!.least > 0 ? [KEEP] : []), ...WAIT)));
  return names.reduce((before, name) => others(after(before, `lay ${name}`)), now(game).seats[ANNA]!.least > 0 ? after(game, KEEP) : game);
}

describe('the world', () => {
  it('has one track at most between two cities, and lets you travel from anywhere to anywhere', () => {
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
  it('starts from four cards for everyone, five open ones, and three trips that nobody else has', () => {
    for (const players of [[1, 2], [1, 2, 3], [1, 2, 3, 4]]) {
      const { open, seats, player, pile, used } = railsAt(newGame('rails', players), 0);
      expect([open.length, player, pile + countOf(used)]).toEqual([5, 1, 86 - 5 - 4 * players.length]);
      expect(players.map((one) => seats[one]!.cards)).toEqual(players.map(() => 4));
      const offered = players.flatMap((one) => seats[one]!.offered!);
      expect([offered.length, new Set(offered).size]).toEqual([3 * players.length, 3 * players.length]);
    }
  });

  it('begins the first time with the trips you keep, two at least', () => {
    const game = table('red red', 'red');
    for (const move of ['take', 'ask', 'keep 0', 'keep 1 1', 'keep 0 3', 'keep', 'lay 3']) expect(play(game, ANNA, move)).toBeNull();
    expect(now(after(game, 'keep 0 2'))).toMatchObject({ player: ANNA, turn: 1, seats: { [ANNA]: { trips: 2, least: 0, offered: null, kept: trips('London–Vancouver', 'Lima–Cape Town') } } });
  });

  it('is one thing: two cards, or one track, or new trips', () => {
    const game = after(table('red red', 'red'), KEEP);
    const one = after(game, 'take 1/black');
    expect(now(one)).toMatchObject({ player: ANNA, half: true, open: ['red', 'black', 'engine', 'green', 'white'], seats: { [ANNA]: { cards: 3, hand: { red: 2, blue: 1 } } } });
    for (const move of ['ask', `lay ${track('London–Rome')}`]) expect(play(one, ANNA, move)).toBeNull();
    expect(now(after(one, 'take/yellow'))).toMatchObject({ player: BO, turn: 2, half: false, seats: { [ANNA]: { cards: 4, hand: { red: 2, blue: 1, yellow: 1 } } } });
    expect(turnOf(after(game, 'lay London–Rome'))).toBe(BO);
    expect([turnOf(after(game, 'ask')), turnOf(after(game, 'ask', 'keep 0'))]).toEqual([ANNA, BO]);
  });

  it('counts an open engine as both cards, but not one from the pile', () => {
    const game = after(table('red red', 'red'), KEEP);
    expect(now(after(game, 'take 2/blue'))).toMatchObject({ player: BO, seats: { [ANNA]: { hand: { engine: 1 } } } });
    expect(now(after(game, 'take/engine'))).toMatchObject({ player: ANNA, half: true, seats: { [ANNA]: { hand: { engine: 1 } } } });
    expect(now(after(game, 'take/engine', 'take/engine'))).toMatchObject({ player: BO, seats: { [ANNA]: { hand: { engine: 2 } } } });
    expect(play(after(game, 'take'), ANNA, 'take 2')).toBeNull();
    expect(play(after(game, 'take 0/engine'), ANNA, 'take 0')).toBeNull();
  });

  it('lets you lay a track for cards of its colour, with engines for those you miss', () => {
    const laid = after(table('green green engine engine', 'red'), KEEP, 'lay Cairo–Nairobi');
    expect(laid.moves.at(-1)).toBe(`${track('Cairo–Nairobi')}/2 1`);
    expect(now(laid)).toMatchObject({ player: BO, laid: { [track('Cairo–Nairobi')]: ANNA }, used: { green: 2, engine: 1 }, seats: { [ANNA]: { pieces: 15, points: 4, cards: 1, hand: { green: 0, engine: 1 } } } });
  });

  it('refuses what the rules or the moment do not allow', () => {
    const game = after(table('red red green black', 'red'), KEEP);
    const refused = (from: Game, name: string): void => expect(play(from, turnOf(from)!, `lay ${track(name)}`)).toBeNull();
    refused(game, 'Rome–Istanbul'); // No yellow card.
    refused(after(game, 'lay London–Rome', KEEP), 'London–Rome'); // Someone has it.
    expect(play(game, BO, KEEP)).toBeNull();
    for (const move of ['', 'roll', 'take 5', 'take x', 'take 1 2', 'take 01', 'lay', 'lay -1', 'lay 99', 'keep 0', 'constructor']) expect(play(game, ANNA, move)).toBeNull();
  });
});

describe('the cards', () => {
  it('make way for five new ones when three of the open ones are engines', () => {
    const game = after(table('red red', 'red'), KEEP, 'take 0/engine', 'take', KEEP);
    expect(now(game).open).toEqual(['engine', 'blue', 'engine', 'green', 'white']);
    const cleared = after(game, 'take 1/engine');
    expect(cleared.moves.at(-1)).toMatch(/^blue 1\/engine( red){5}$/);
    expect(now(cleared)).toMatchObject({ player: BO, half: true, open: Array(5).fill('red'), used: { engine: 3, green: 1, white: 1 }, pile: now(game).pile - 6 });
    for (let count = 0; count < 300; count++) expect(railsAt(newGame('rails', [1, 2]), 0).open.filter((card) => card === 'engine').length).toBeLessThan(3);
  });

  it('are shuffled once the pile is empty, and a place stays empty when none are left', () => {
    const rest = { red: 1, yellow: 3, green: 2, blue: 2, black: 3, white: 2, engine: 12 };
    const game = after(table(RICH, lots(rest)), KEEP); // Only one more engine is in the pile, and one more red card.
    expect([now(game).pile, pileIn(now(game))]).toEqual([2, ['red', 'engine']]);
    const empty = after(game, 'take/red', 'take/engine', KEEP);
    expect(choicesIn(now(empty)).filter((choice) => choice.startsWith('take'))).toEqual(['take 0', 'take 1', 'take 2', 'take 3', 'take 4']);
    const one = after(empty, 'take 1');
    expect([one.moves.at(-1), now(one).open, now(one).half]).toEqual(['blue 1/', ['red', null, 'engine', 'green', 'white'], true]);
    const paid = after(one, 'take 0', 'lay New York–Mexico');
    expect(paid.moves.at(-1)).toBe(`${track('New York–Mexico')}/3 0 white white`);
    expect(now(paid)).toMatchObject({ player: BO, open: ['white', 'white', 'engine', 'green', 'white'], pile: 1, used: { white: 0 } });
  });
});

describe('new trips', () => {
  it('are three that nobody has, and one at least has to be kept', () => {
    const asked = after(table('red red', 'red'), KEEP, 'ask');
    const { offered } = now(asked).seats[ANNA]!;
    const held = [...DEALT[0]!, ...DEALT[1]!];
    expect([offered!.length, offered!.some((one) => held.includes(one))]).toEqual([3, false]);
    for (const move of ['take', 'lay 3', 'keep']) expect(play(asked, ANNA, move)).toBeNull();
    expect(now(after(asked, 'keep 1'))).toMatchObject({ player: BO, seats: { [ANNA]: { trips: 3, kept: [...held.slice(0, 2), offered![1]] } } });
  });

  it('only bring back what someone handed back when all the others have been out', () => {
    let game = after(table('red red', 'red'), KEEP);
    const seen: number[] = [];
    while (seen.length < 30) {
      game = after(game, 'ask');
      seen.push(...now(game).seats[turnOf(game)!]!.offered!);
      game = after(game, 'keep 2');
      if (now(game).seats[turnOf(game)!]!.least > 0) game = after(game, KEEP);
    }
    const [annas, bos] = [DEALT[0]![2]!, DEALT[1]![2]!];
    expect([new Set(seen).size, seen.includes(annas), seen.includes(bos)]).toEqual([30, false, false]);
    expect(now(after(game, 'ask')).seats[turnOf(game)!]!.offered).toEqual([annas, seen[0], seen[1]]); // Anna handed hers back first, and Bo his after her next turn.
  });
});

describe('the points', () => {
  it('go up at once, and more for each space of a longer track', () => {
    const game = after(table(RICH, 'red'), KEEP);
    const gives = (name: string): number => now(after(game, `lay ${name}`)).seats[ANNA]!.points;
    expect(['London–Rome', 'Rome–Cairo', 'Istanbul–Beijing', 'New York–Rome', 'Bangkok–Sydney'].map(gives)).toEqual([1, 2, 4, 7, 10]);
    expect(TRACKS.every(([, , , spaces]) => POINTS[spaces])).toBe(true);
  });

  it('come from trips when it is over, and go down for those that are not made', () => {
    const game = laying(table(RICH, 'red'), 'Beijing–Tokyo', 'Istanbul–Beijing');
    const [vancouver, tokyo] = trips('London–Vancouver', 'Istanbul–Tokyo') as [number, number];
    expect([isMade(now(game), ANNA, tokyo), isMade(now(game), ANNA, vancouver), isMade(now(game), BO, tokyo)]).toEqual([true, false, false]);
    expect(scoresIn(now(game))[ANNA]).toEqual({ tracks: 1 + 4, longest: 10, trips: 4 - 7, made: 1, total: 5 + 10 - 3 });
  });

  it('come from the longest path too, which may cross itself but never uses a track twice', () => {
    const star = laying(table(RICH, 'red'), 'London–Rome', 'Rome–Istanbul', 'Rome–Cairo');
    expect(longestOf(now(star), ANNA)).toBe(3); // Three tracks from Rome, and only two of them can be on one path.
    const ring = laying(star, 'Istanbul–Cairo');
    expect(longestOf(now(ring), ANNA)).toBe(5); // From London to Rome, around by Cairo and Istanbul, and back to Rome.
    expect(longestOf(now(laying(ring, 'Lima–Rio', 'Rio–Cape Town')), ANNA)).toBe(5); // As long, but somewhere else.
    expect([scoresIn(now(ring))[ANNA]!.longest, scoresIn(now(ring))[BO]!.longest]).toEqual([10, 0]);
  });

  it('for the longest path go to everyone who shares it', () => {
    const game = after(table('red', 'white', 'red'), KEEP, 'lay London–Rome', KEEP, 'lay Lima–Rio');
    expect(Object.values(scoresIn(now(game))).map(({ longest }) => longest)).toEqual([10, 10, 0]);
    expect(Object.values(scoresIn(now(giveUp(game, BO, 'left')!))).map(({ longest }) => longest)).toEqual([10, 0, 0]);
  });
});

describe('the end', () => {
  const NEARLY = ['Bangkok–Perth', 'Nairobi–Perth', 'Reykjavik–Vancouver']; // 15 of the 18 pieces.

  it('comes when everyone has had one more turn after someone had two pieces left, and that one is the last', () => {
    const three = laying(table(RICH, 'red', 'red'), ...NEARLY);
    expect([now(three).seats[ANNA]!.pieces, now(three).last, turnOf(three)]).toEqual([3, null, ANNA]);
    const last = after(three, 'lay London–Rome');
    expect([now(last).last, turnOf(last)]).toEqual([ANNA, BO]);
    const hers = after(last, ...WAIT, ...WAIT);
    expect([hers.ended, turnOf(hers)]).toEqual([null, ANNA]);
    const over = after(hers, 'lay Lima–Rio');
    expect([over.ended, howItEnded(over, over.ended!)]).toEqual([{ how: 'points', winner: ANNA }, 'on points']);
  });

  it('gives those in the middle of a round no more turns than the others', () => {
    const bos = after(table('red', lots({ blue: 5, white: 5, red: 5, green: 1 }), 'red'), KEEP, ...WAIT, KEEP, 'lay Bangkok–Perth', KEEP, ...WAIT);
    const last = after(bos, ...WAIT, 'lay Nairobi–Perth', ...WAIT, ...WAIT, 'lay Reykjavik–Vancouver', ...WAIT, ...WAIT, 'lay Perth–Sydney');
    expect([now(last).last, turnOf(last)]).toEqual([BO, CIA]);
    expect(turnOf(after(last, ...WAIT, ...WAIT))).toBe(BO);
    expect(after(last, ...WAIT, ...WAIT, ...WAIT).ended).not.toBeNull();
  });

  it('is won by whoever made the most trips when the best have the same, then by the longest path, and shared after that', () => {
    const cost = (names: string[]): string => names.flatMap((name) => Array<Card>(TRACKS[track(name)]![3]).fill(TRACKS[track(name)]![2])).join(' ');
    /** They lay four tracks each, and keep two trips. */
    const ending = (annas: string[], annasTrips: string[], bos: string[], bosTrips: string[]): [Rails, Game['ended']] => {
      const start = dealt([trips(...annasTrips), trips(...bosTrips)], cost(annas), cost(bos));
      const over = after(annas.reduce((before, name, index) => after(before, ...(index === 0 ? [KEEP] : []), `lay ${name}`, ...(index === 0 ? [KEEP] : []), `lay ${bos[index]}`), start), ...WAIT);
      return [now(over), over.ended];
    };
    const [made, one] = ending(
      ['Cape Town–Perth', 'Nairobi–Perth', 'Nairobi–Bangkok', 'Bangkok–Sydney'], ['Stockholm–Dakar', 'New York–Stockholm'],
      ['Rio–Dakar', 'Rio–Cape Town', 'Rome–Dakar', 'Dakar–Nairobi'], ['Rio–Rome', 'Reykjavik–Nairobi'],
    );
    expect([scoresIn(made), one]).toMatchObject([{ [ANNA]: { total: 28, made: 0, longest: 10 }, [BO]: { total: 28, made: 1, longest: 0 } }, { winner: BO }]);
    const [longest, two] = ending(
      ['Rio–Dakar', 'Lima–Dakar', 'Rome–Dakar', 'New York–Rome'], ['Rio–Rome', 'Reykjavik–Yakutsk'],
      ['Reykjavik–Vancouver', 'New York–Vancouver', 'New York–Reykjavik', 'Reykjavik–Stockholm'], ['New York–Stockholm', 'Reykjavik–Nairobi'],
    );
    expect([scoresIn(longest), two]).toMatchObject([{ [ANNA]: { total: 29, made: 1, longest: 0 }, [BO]: { total: 29, made: 1, longest: 10 } }, { winner: BO }]);
    const [same, three] = ending(
      ['Tokyo–Bangkok', 'Yakutsk–Tokyo', 'Bangkok–Perth', 'Bangkok–Sydney'], ['Nairobi–Tokyo', 'Yakutsk–Bangkok'],
      ['Lima–Dakar', 'Rio–Dakar', 'Rome–Dakar', 'New York–Rome'], ['Rio–Rome', 'Moscow–Delhi'],
    );
    expect([scoresIn(same), three]).toMatchObject([{ [ANNA]: { total: 41, made: 1, longest: 10 }, [BO]: { total: 41, made: 1, longest: 10 } }, { how: 'points', winner: null }]);
  });

  it('also comes when whoever had the last turn leaves instead, and they win nothing', () => {
    const last = after(laying(table(RICH, 'red', 'red'), ...NEARLY), 'lay London–Rome');
    const hers = after(last, ...WAIT, ...WAIT);
    expect([hers.ended, turnOf(hers)]).toEqual([null, ANNA]);
    expect(giveUp(hers, ANNA, 'left')!.ended).toMatchObject({ how: 'points' });
    expect(giveUp(hers, ANNA, 'left')!.ended!.winner).not.toBe(ANNA);
    const early = giveUp(last, ANNA, 'resigned')!;
    expect([early.ended, turnOf(early)]).toEqual([null, BO]);
    expect([after(early, ...WAIT).ended, after(early, ...WAIT, ...WAIT).ended]).toMatchObject([null, { how: 'points' }]);
  });

  it('does not come because someone leaves early: their tracks stay, and the others go on', () => {
    const game = after(table('red red', 'red', 'red'), KEEP, 'lay London–Rome', KEEP, ...WAIT, KEEP, ...WAIT, 'take');
    const without = giveUp(game, ANNA, 'resigned')!;
    expect([turnOf(without), stillIn(without), now(without).laid, now(without).half]).toEqual([BO, [BO, CIA], { [track('London–Rome')]: ANNA }, false]);
    expect(turnOf(after(without, ...WAIT, ...WAIT))).toBe(BO);
    expect(giveUp(without, BO, 'left')!.ended).toEqual({ how: 'left', winner: CIA });
    const choosing = giveUp(after(table('red red', 'red', 'red'), KEEP, 'ask'), ANNA, 'left')!;
    expect(now(choosing)).toMatchObject({ player: BO, seats: { [ANNA]: { trips: 2, least: 0, offered: null } } });
  });
});

describe('the log', () => {
  it('tells what everyone could see, and the whole game can be told again from it', () => {
    const game = after(table('red red', 'red'), KEEP, 'take 2/blue', KEEP, 'lay London–Rome', 'take 0', 'take/white', 'ask', 'keep 2');
    expect(game.moves.map((_, move) => [playerOf(game, move), roundOf(game, move), nameOf(game, move), wordsFor(game, move)])).toEqual([
      [ANNA, 1, 'kept 2', 'kept 2 trips'], [ANNA, 1, 'engine', 'took an engine'],
      [BO, 2, 'kept 2', 'kept 2 trips'], [BO, 2, 'London–Rome', 'laid London–Rome'],
      [ANNA, 3, 'red', 'took a red card'], [ANNA, 3, 'pile', 'took a card from the pile'],
      [BO, 4, 'new trips', 'asked for new trips'], [BO, 4, 'kept 1', 'kept 1 trip'],
    ]);
    expect(now(JSON.parse(JSON.stringify(game)))).toEqual(now(game));
    expect(railsAt(game, 5).seats[ANNA]!.hand).toMatchObject({ red: 3, white: 0, engine: 1 });
  });
});

describe('what a friend may see', () => {
  /** A whole game by chance, in which tracks are laid as soon as someone can. */
  function anyGame(players: readonly number[]): Game[] {
    const games = [newGame('rails', players)];
    while (!games.at(-1)!.ended) {
      const [game, choices] = [games.at(-1)!, choicesIn(now(games.at(-1)!))];
      const tracks = choices.filter((choice) => choice.startsWith('lay'));
      const some = tracks.length > 0 && Math.random() < 0.8 ? tracks : choices.filter((choice) => choice !== 'ask' || Math.random() < 0.1);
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
        for (const { cards, hand, pieces, kept, trips } of Object.values(truth.seats)) {
          expect([cards, trips]).toEqual([countOf(hand!), kept!.length]);
          expect(Math.min(pieces, ...Object.values(hand!))).toBeGreaterThanOrEqual(0);
        }
        const [pile, out] = [pileIn(truth), [...truth.open, ...Object.values(truth.seats).flatMap(({ hand }) => CARDS.flatMap((card) => Array<Card>(hand![card]).fill(card)))]];
        const all = [...out, ...(truth.pile > 0 ? pile : []), ...CARDS.flatMap((card) => Array<Card>(truth.used[card]).fill(card))];
        expect([truth.pile > 0 ? pile.length : 0, ...CARDS.map((card) => all.filter((one) => one === card).length)]).toEqual([truth.pile, ...CARDS.map((card) => DECK[card])]);
        for (const viewer of [...players, WATCHER]) {
          const seats = Object.fromEntries(Object.entries(truth.seats).map(([player, seat]) => [player, Number(player) === viewer ? seat : { ...seat, hand: null, kept: null, offered: null }]));
          expect(now(seenBy(game, viewer))).toEqual({ ...truth, seats });
        }
      }
    }
  });

  it('is the same whatever the others hide', () => {
    const hidden = (hand: string, theirs: readonly number[], card: Card, keep: string): Game => {
      const game = dealt([[0, 1, 2], theirs], 'red red', hand);
      const asked = after(game, KEEP, ...WAIT, keep, `take/${card}`, 'take 0/blue', ...WAIT, 'ask');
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
