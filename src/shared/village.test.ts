import { describe, expect, it } from 'vitest';
import type { Chance, Game } from './game';
import { giveUp, howItEnded, newGame, partsOf, play, playerOf, roundOf, seenBy, turnOf, wordsFor } from './game';
import type { Ground, Helper, Land } from './land';
import { HELPERS, HEXES, hexNamed, isAtEdge, LANDS, mapOf, nameOfHex, nextTo, stepsFrom, WAYS } from './land';
import { LIMITS } from './protocol';
import { village } from './village';
import type { Goal, Reason, Village } from './village';
import { canStop, FRIENDS, GOALS, groupsOf, helpersNow, housesFor, HOUSES, inAll, mustBuild, pileIn, placesFor, pointsFor, stepsIn, totalOf, turnByChance, villageAt, withStep } from './village';

const [ANNA, BO, CIA, WATCHER] = [1, 2, 3, 9];
const hexes = (names: string): number[] => names.split(' ').filter(Boolean).map((name) => hexNamed(name)!);
const names = (some: readonly number[]): string => some.map(nameOfHex).join(' ');

/** Canyon all over, but for what is said here. It is Anna's turn, her card is the grass, and the helpers she has can start. */
function land(what: Partial<Record<Ground | Helper, string>>, houses: Partial<Record<number, string>> = {}, helpers = ''): Village {
  const ground: Ground[] = HEXES.map(() => 'canyon');
  const help: Record<number, Helper> = {};
  for (const [name, where] of Object.entries(what)) {
    const helper = HELPERS.find((one) => one === name);
    for (const hex of hexes(where)) ground[hex] = helper ? 'helper' : (name as Ground);
    if (helper) for (const hex of hexes(where)) help[hex] = helper;
  }
  const have = hexes(helpers);
  const seat = { left: 20, card: null, helpers: [], had: [] };
  return {
    ...villageAt(newGame('village', [ANNA, BO, CIA]), 0),
    ground,
    help,
    houses: Object.fromEntries(Object.entries(houses).flatMap(([player, where]) => hexes(where!).map((hex) => [hex, Number(player)]))),
    ready: have.map((hex) => help[hex]!),
    seats: { [ANNA]: { left: 20, card: 'grass', helpers: have, had: have }, [BO]: seat, [CIA]: seat },
  };
}
const does = (village: Village, words: string): Village => stepsIn(words.split(' '))!.reduce(withStep, village);

/** Row 1 has a forest at E to G and at M and N. The harbour is at C5, with canyon at B4, C4 and C3. */
const TABLE = 'harbour farm paddock tavern:rows town street';
const table = (...cards: Land[]): Game => ({ kind: 'village', players: [ANNA, BO, CIA].slice(0, cards.length), moves: [], ended: null, start: [TABLE, ...cards].join('/') });
const now = (game: Game): Village => villageAt(game, game.moves.length);

/** Plays for whoever has the turn. After a slash comes the card that they draw. */
const after = (game: Game, ...moves: string[]): Game =>
  moves.reduce((before, one) => {
    const [move, card = 'flowers'] = one.split('/') as [string, Land?];
    const next = play(before, turnOf(before)!, move, (sides) => {
      const { player, seats, used, away } = now(before);
      return Math.min(sides!, pileIn({ ...now(before), used: [...used, seats[player]!.card!], away }).indexOf(card) + 1);
    });
    if (!next) throw new Error(`${one} was refused`);
    return next;
  }, game);

/** Dice that always fall the same way. */
function dice(seed: number): Chance {
  let state = seed;
  return (sides = 6) => {
    state = (state * 48271) % 2147483647;
    return (state % sides) + 1;
  };
}

describe('the countryside', () => {
  it.each(HELPERS)('has a landscape for the %s, with a castle or two', (helper) => {
    const { ground, help } = mapOf(`${helper} ${helper} ${helper} ${helper}`);
    const quarter = ground.filter((_, hex) => hex < 200 && hex % 20 < 10);
    const special = quarter.filter((one) => ['helper', 'castle'].includes(one)).toSorted();
    expect([quarter.length, special.length, special[0], special[2]]).toEqual([100, 3, 'castle', 'helper']);
    expect([...new Set(Object.values(help))]).toEqual([helper]);
  });

  it('has so much of every land that no more than two can ever be full, so that there is always a card to draw', () => {
    for (let some = 0; some < 2 ** HELPERS.length; some++) {
      const four = HELPERS.filter((_, one) => some & (2 ** one));
      if (four.length !== 4) continue;
      const { ground } = mapOf(four.join(' '));
      const [least, next, third] = LANDS.map((one) => ground.filter((other) => other === one).length).toSorted((a, b) => a - b);
      expect(least! + next! + third!).toBeGreaterThan(4 * HOUSES);
    }
  });

  it('can have a landscape turned half around', () => {
    const [straight, turned] = [mapOf('harbour farm paddock tavern'), mapOf('harbour farm-turned paddock tavern')];
    for (const [name, other] of [['K1', 'T10'], ['N2', 'Q9'], ['L7', 'S4'], ['R7', 'M4']]) expect(turned.ground[hexNamed(name!)!]).toBe(straight.ground[hexNamed(other!)!]);
    expect(turned.ground.slice(200)).toEqual(straight.ground.slice(200));
    expect([straight, turned].map(({ help }) => names(HEXES.filter((hex) => help[hex] === 'farm')))).toEqual(['L7 P9', 'O2 S4']);
  });

  it('can be dealt from other landscapes, which the game brings along, but only from a whole set', () => {
    const others = HELPERS.map((helper) => `${helper}=*${'~'.repeat(98)}+`).join(' ');
    const deal = (own?: string): Game => newGame('village', [ANNA, BO], dice(4), own);
    const { ground, help } = now(deal(others));
    expect(ground.filter((one) => one === 'lake')).toHaveLength(4 * 98);
    const [first, last] = [hexes('A1 K1 A11 K11'), hexes('J10 T10 J20 T20')];
    expect(first.map((hex, quarter) => [ground[hex], ground[last[quarter]!]].toSorted())).toEqual(Array(4).fill(['castle', 'helper']));
    expect(new Set(first.map((hex) => ground[hex])).size).toBe(2); // Some lie turned.
    expect(new Set(Object.values(help)).size).toBe(4);
    for (const broken of [others.slice(0, -1), others.replace('~', 'x'), others.replace('farm', 'barn'), '']) expect(deal(broken)).toEqual(deal());
  });

  it('has six hexes around each one that is not at the edge, and the same way back', () => {
    expect(names(nextTo(hexNamed('C3')!)).split(' ').toSorted()).toEqual(['B2', 'B3', 'B4', 'C2', 'C4', 'D3']);
    expect(names(nextTo(hexNamed('C4')!)).split(' ').toSorted()).toEqual(['B4', 'C3', 'C5', 'D3', 'D4', 'D5']);
    expect(['A1', 'T8', 'G20', 'A7'].every((name) => isAtEdge(hexNamed(name)!))).toBe(true);
    expect(['B2', 'S19', 'J10'].some((name) => isAtEdge(hexNamed(name)!))).toBe(false);
    for (const hex of HEXES) for (const way of WAYS) {
      const next = stepsFrom(hex, way, 1);
      if (next !== null) expect(stepsFrom(next, (way + 3) % 6, 1)).toBe(hex);
    }
  });

  it('has a name for every hex that friends can point at', () => {
    for (const hex of HEXES) expect(hexNamed(nameOfHex(hex))).toBe(hex);
    for (const nonsense of ['', 'A0', 'A21', 'U1', 'a1', 'A01', 'A1 ', '7']) expect(hexNamed(nonsense)).toBeNull();
    expect('mountain T20'.length).toBeLessThanOrEqual(LIMITS.spot);
  });
});

describe('a new game', () => {
  it('has four landscapes with a helper each and three goals, all of them different, and a card for everyone', () => {
    const seen = new Set<string>();
    for (const players of [[1, 2], [1, 2, 3], [1, 2, 3, 4]]) {
      const game = newGame('village', players, dice(players.length));
      const { seats, player, help, goals } = now(game);
      expect([new Set(Object.values(help)).size, new Set(goals).size]).toEqual([4, 3]);
      expect(player).toBe(1);
      expect(players.map((one) => [seats[one]!.left, LANDS.includes(seats[one]!.card!)])).toEqual(players.map(() => [40, true]));
      seen.add(game.start!);
    }
    expect(seen.size).toBe(3);
  });
});

describe('a turn', () => {
  it('builds three houses on the land of your card', () => {
    const game = table('forest', 'canyon');
    const built = after(game, 'forest E1 F1 G1/desert');
    expect(built.moves).toEqual(['forest E1 F1 G1/desert']);
    expect([turnOf(built), now(built).seats[ANNA], names(Object.keys(now(built).houses).map(Number))]).toEqual([BO, { left: 37, card: 'desert', helpers: [], had: [] }, 'E1 F1 G1']);
    for (const wrong of ['forest', 'forest E1 F1', 'forest E1 F1 G1 F2', 'forest E1 F1 F1', 'forest F1 G1 H1', 'canyon E1 F1 G1', 'canyon B4 C4 C3', 'forest E1  F1 G1', 'E1 F1 G1', 'forest E1 F1 G1 harbour', 'forest E1 F1 G1 farm E3', 'forest E1-F1 G1 F2', 'forest E1 F1 G99', 'forest E1 F1 G1-', 'forest E1 F1 -G1']) {
      expect(play(game, ANNA, wrong)).toBeNull();
    }
    expect(play(game, BO, 'canyon B4 C4 C3')).toBeNull();
  });

  it('takes nothing in a turn but its words, so nobody can choose their own next card', () => {
    expect(stepsIn(['harbour', 'C3-B3'])).toEqual([{ helper: 'harbour', from: hexNamed('C3'), to: hexNamed('B3') }]);
    for (const odd of ['C3-B3-', 'C3-B3-R9', 'C3-B3-/desert', '-B3', 'C3-', '-', '']) expect(stepsIn(['harbour', odd])).toBeNull();
  });

  it('builds next to your own houses if possible, or else wherever that land is', () => {
    const before = land({ grass: 'C3 D3 K9 K10' }, { [ANNA]: 'C4', [BO]: 'K8' });
    expect(names(placesFor(before, null))).toBe('C3 D3');
    expect(names(placesFor(does(before, 'C3'), null))).toBe('D3');
    expect(names(placesFor(does(before, 'C3 D3'), null))).toBe('K9 K10');
    expect(names(placesFor(does(before, 'C3 D3 K9'), null))).toBe('K10');
    const game = after(table('forest', 'forest'), 'forest E1 F1 G1');
    expect(play(game, BO, 'forest M1 N1 E2')).toBeNull();
    expect(play(game, BO, 'forest M1 N1 M2')).not.toBeNull();
  });

  it('needs no more houses than you have left', () => {
    const before = land({ grass: 'C3 D3 E3' });
    const few = { ...before, seats: { ...before.seats, [ANNA]: { ...before.seats[ANNA]!, left: 2 } } };
    expect([mustBuild(before), mustBuild(few), canStop(few)]).toEqual([3, 2, false]);
    expect([mustBuild(does(few, 'C3 D3')), canStop(does(few, 'C3 D3')), placesFor(does(few, 'C3 D3'), null)]).toEqual([0, true, []]);
  });

  /** Anna and Bo have already filled the forest, three hexes at a time, as far as that goes. */
  function inFullForest(landscapes: string): Game {
    const start = { ...table('forest', 'canyon'), start: `${landscapes}:rows town street/forest/canyon` };
    const forest = HEXES.filter((hex) => now(start).ground[hex] === 'forest');
    const turns = Array.from({ length: Math.floor(forest.length / 3) }, (_, turn) => `${LANDS[turn % 5]} ${names(forest.slice(3 * turn, 3 * turn + 3))}/${turn % 2 === 0 ? 'forest' : 'flowers'}`);
    return { ...start, moves: turns };
  }

  it('goes on with another card when the land is full, and that one never comes back', () => {
    const game = inFullForest('oracle farm tavern paddock');
    const free = placesFor(now(game), null);
    expect([turnOf(game), free.length, now(game).seats[ANNA]!.card]).toEqual([ANNA, 2, 'forest']);
    expect(play(game, ANNA, `forest ${names(free.slice(1))}`)).toBeNull();
    const full = play(game, ANNA, `forest ${names(free)}`, () => 1)!;
    const { card } = now(full).seats[ANNA]!;
    expect(full.moves.at(-1)).toBe(`forest ${names(free)}/${card}`);
    expect([turnOf(full), mustBuild(now(full)), now(full).away, helpersNow(now(full))]).toEqual([ANNA, 1, ['forest'], []]);
    expect(village.toDo!(full)).toMatch(/^Build 1 more house (on|in) the/);
    const done = play(full, ANNA, `${card} ${names(placesFor(now(full), null).slice(0, 1))}`, () => 1)!;
    expect([turnOf(done), [20, 21, 22].map((move) => roundOf(done, move))]).toEqual([BO, [21, 21, 22]]);
    expect(pileIn(now(done))).not.toContain('forest');
  });

  it('starts with another card when there is nowhere to build at all', () => {
    const game = inFullForest('oracle farm oasis barn');
    expect(placesFor(now(game), null)).toEqual([]);
    const next = play(game, ANNA, 'forest', () => 1)!;
    const move = next.moves.length - 1;
    expect([turnOf(next), wordsFor(next, move), partsOf(next, move)]).toEqual([ANNA, 'found no room in the forest', [{ name: 'no forest', words: ['found no room in the forest'] }]]);
    expect([mustBuild(now(next)), now(next).away]).toEqual([3, ['forest']]);
  });
});

describe('helpers', () => {
  it('come when you build next to where they are, and can start in your next turn', () => {
    const before = land({ grass: 'D3 C4 K9 K10 K11', harbour: 'C3', lake: 'H8' });
    const built = does(before, 'D3 C4 K9');
    expect(built.seats[ANNA]).toMatchObject({ helpers: hexes('C3'), had: hexes('C3') }); // One, though two houses are next to it.
    expect([built.ready, helpersNow(built)]).toEqual([[], []]);
    const game = after(table('canyon', 'forest'), 'canyon B4 C4 C3');
    expect(now(game).seats[ANNA]!.helpers).toEqual(hexes('C5'));
    expect(now(after(game, 'forest E1 F1 G1')).ready).toEqual(['harbour']);
  });

  it('have time for two friends in each place', () => {
    const before = land({ grass: 'D3', harbour: 'C3 L9' }, {}, '');
    const had = { ...before.seats[BO]!, had: hexes('C3') };
    expect(does({ ...before, seats: { ...before.seats, [BO]: had } }, 'D3').seats[ANNA]!.helpers).toEqual(hexes('C3'));
    expect(does({ ...before, seats: { ...before.seats, [BO]: had, [CIA]: had } }, 'D3').seats[ANNA]!.helpers).toEqual([]);
    expect(FRIENDS).toBe(2);
  });

  it('help once a turn, before or after your three houses but not in between', () => {
    const before = land({ grass: 'D3 E3 F3 G3 H3 I3', oracle: 'C3 P9' }, { [ANNA]: 'B3 O9' }, 'C3 P9');
    expect(helpersNow(before)).toEqual(['oracle']);
    const [one, both] = [does(before, 'oracle D3'), does(before, 'oracle D3 oracle E3')];
    expect([one.still, one.ready, one.seats[ANNA]!.left, helpersNow(one)]).toEqual([3, ['oracle'], 19, ['oracle']]);
    expect([both.ready, helpersNow(both)]).toEqual([[], []]);
    expect(['D3', 'D3 E3'].map((words) => helpersNow(does(before, words)))).toEqual([[], []]);
    expect(helpersNow(does(before, 'D3 E3 F3'))).toEqual(['oracle']);
  });

  it('leave when you move your last house away from them, and never come back to you', () => {
    const before = land({ grass: 'D3 H9', paddock: 'C3', barn: 'P9', desert: 'D4 F3' }, { [ANNA]: 'D3 O9 H8' }, 'C3 P9');
    const away = does(before, 'paddock D3-F3');
    expect([away.seats[ANNA]!.helpers, away.ready]).toEqual([hexes('P9'), ['barn']]);
    expect(does(away, 'barn F3-D3').seats[ANNA]!.helpers).toEqual(hexes('P9'));
    const lost = does(before, 'barn D3-H9'); // The paddock hadn't done anything yet.
    expect([lost.seats[ANNA]!.helpers, lost.ready]).toEqual([hexes('P9'), []]);
    expect(does(before, 'barn D3-C4').seats[ANNA]!.helpers).toEqual(hexes('C3 P9')); // It stays with the paddock.
  });

  it('of the same kind: the one who has done their part leaves first', () => {
    const before = land({ grass: 'D3 H9 H10 H11', barn: 'C3 P9' }, { [ANNA]: 'D3 O9 H8' }, 'C3 P9');
    const once = does(before, 'barn D3-H9');
    expect([once.seats[ANNA]!.helpers, once.ready]).toEqual([hexes('P9'), ['barn']]);
  });

  it('that you just got wait, also when you already had one of the kind', () => {
    const before = land({ grass: 'D3 O9 E3 F3', oracle: 'C3 P9' }, { [ANNA]: 'B3' }, 'C3');
    const built = does(before, 'D3 E3 O9');
    expect([built.seats[ANNA]!.helpers, built.ready]).toEqual([hexes('C3 P9'), ['oracle']]);
    expect(does(built, 'oracle F3').ready).toEqual([]);
  });

  const HOUSE = { [ANNA]: 'C3 K9' };
  it.each<[Helper, string, Partial<Record<Ground, string>>, Partial<Record<number, string>>, string]>([
    ['oracle', 'on the land of your card', { grass: 'D3 R9', desert: 'B3' }, HOUSE, 'D3'],
    ['farm', 'on a grass', { grass: 'D3 R9', desert: 'B3' }, HOUSE, 'D3'],
    ['oasis', 'in a desert', { grass: 'D3 R9', desert: 'B3' }, HOUSE, 'B3'],
    ['tower', 'at the edge', { lake: 'A2', mountain: 'A1' }, { [ANNA]: 'B2 B3' }, 'B1 C1 A3 A4'],
    ['tavern', 'at both ends of a row of three', { lake: 'L9' }, { [ANNA]: 'C3 D3 E3 I9 J9 K9 A20 C20' }, 'B3 F3 H9'],
    ['tavern', 'at both ends of a slanting row', {}, { [ANNA]: 'E5 E6 F7 C15 D15' }, 'D4 F8'],
  ])('%s: builds one more house %s', (helper, _, what, houses, places) => {
    const before = land({ ...what, [helper]: 'P18' }, houses, 'P18');
    expect(names(placesFor(before, helper))).toBe(places);
    expect(does(before, `${helper} ${places.split(' ')[0]}`).seats[ANNA]!.left).toBe(19);
  });

  it('that build have nothing to do without houses left, or room for one', () => {
    const before = land({ grass: 'D3', farm: 'P18', tavern: 'P3' }, { [ANNA]: 'C3', [BO]: 'D3' }, 'P18 P3');
    expect(helpersNow(before)).toEqual([]);
    const none = land({ grass: 'D3', farm: 'P18' }, { [ANNA]: 'C3' }, 'P18');
    expect(helpersNow({ ...none, seats: { ...none.seats, [ANNA]: { ...none.seats[ANNA]!, left: 0 } } })).toEqual([]);
  });

  it('barn: moves a house to the land of your card, next to the others if possible', () => {
    const before = land({ grass: 'D3 C4 R9', barn: 'P18' }, { [ANNA]: 'C3 K9' }, 'P18');
    expect(names(placesFor(before, 'barn', hexNamed('K9')))).toBe('D3 C4');
    expect(names(placesFor(before, 'barn', hexNamed('C3')))).toBe('D3 C4 R9'); // It isn't its own neighbour.
    expect(does(before, 'barn K9-D3')).toMatchObject({ houses: Object.fromEntries(hexes('C3 D3').map((hex) => [hex, ANNA])), seats: { [ANNA]: { left: 20 } } });
    expect(names(housesFor(before, 'barn'))).toBe('C3 K9');
  });

  it('harbour: moves a house out onto a lake, the only way to get there', () => {
    const before = land({ grass: 'D3', lake: 'B3 R9 R10', harbour: 'P18' }, { [ANNA]: 'C3 K9', [BO]: 'R10' }, 'P18');
    expect(names(placesFor(before, 'harbour', hexNamed('K9')))).toBe('B3');
    expect(names(placesFor(before, 'harbour', hexNamed('C3')))).toBe('B3 R9');
    expect([null, 'oracle', 'tower', 'tavern'].some((helper) => placesFor(before, helper as Helper | null).some((hex) => before.ground[hex] === 'lake'))).toBe(false);
  });

  it('paddock: lifts a house two steps straight, over anything, to where you can build', () => {
    const before = land({ lake: 'C7 E7', mountain: 'F5', paddock: 'P18' }, { [ANNA]: 'D5', [BO]: 'E5 E3' }, 'P18');
    expect(names(placesFor(before, 'paddock', hexNamed('D5')))).toBe('B5 C3');
    expect(names(placesFor(land({ paddock: 'P18' }, { [ANNA]: 'A1' }, 'P18'), 'paddock', 0))).toBe('C1 B3');
  });
});

describe('points', () => {
  const FAR = { castle: 'C3 M13', harbour: 'F3', tavern: 'K3' };
  it.each<[Reason, string, Partial<Record<Ground | Helper, string>>, string, number]>([
    ['castles', '3 for each one you have a house beside, however many', FAR, 'B3 D3 L13', 6],
    ['lakeside', '1 for each house beside a lake, but not on it', { lake: 'C3 C4 K9' }, 'B3 C3 F3 K10', 2],
    ['mountainside', '1 for each house beside a mountain', { mountain: 'C3' }, 'B3 D3 F3', 2],
    ['neighbours', '1 for each house beside a helper or a castle', FAR, 'B3 D3 G3 E9', 3],
    ['rows', '1 for each row that has a house', {}, 'A1 T1 A5 C20', 3],
    ['street', '2 for each house in your fullest row', {}, 'A1 C1 F1 A2 B2', 6],
    ['hamlets', '1 for each group of houses', {}, 'A1 B1 D1 A5 A6 B7', 3],
    ['town', '1 for every two houses in your largest group', {}, 'A1 B1 C1 A2 B2 H9 H10', 2],
    ['roads', '4 for each place that your houses link to another', FAR, 'D3 E3 J3', 8],
    ['roads', '4 for one that two groups meet at only once', FAR, 'D3 E3 G3 H3 I3 J3 L13', 12],
    ['everywhere', '3 for each house in the quarter where you have fewest', {}, 'A1 B1 C1 K1 L1 A11 B11 K11 L11 M11', 6],
    ['everywhere', 'nothing with a quarter left empty', {}, 'A1 B1 K1 L1 A11 B11', 0],
  ])('%s: %s', (reason, _, what, houses, points) => {
    expect(pointsFor(reason, land(what, { [ANNA]: houses, [BO]: 'T20 T19' }), ANNA)).toBe(points);
  });

  it('quarters: 12 for the most houses in each and 6 for the next most, in full for whoever shares it', () => {
    const before = land({}, { [ANNA]: 'A1 B1 C1 K1 A11 K11 L11', [BO]: 'A5 B5 K5 A15 B15 K15 L15', [CIA]: 'A9 B9 A19 B19 K19' });
    expect([ANNA, BO, CIA].map((player) => pointsFor('quarters', before, player))).toEqual([12 + 12 + 6 + 12, 6 + 12 + 12 + 12, 6 + 0 + 12 + 6]);
    expect(pointsFor('quarters', { ...before, gone: [BO] }, CIA)).toBe(6 + 0 + 12 + 6);
    expect(pointsFor('quarters', { ...before, gone: [ANNA] }, CIA)).toBe(12 + 0 + 12 + 6);
  });

  it('add up for the goals of the game and the castles', () => {
    const goals: Goal[] = ['rows', 'street', 'hamlets'];
    expect(totalOf({ ...land({ castle: 'C3' }, { [ANNA]: 'B3 A3 T9' }), goals }, ANNA)).toBe(2 + 4 + 2 + 3);
    expect(groupsOf(land({}, { [ANNA]: 'B3 A3 T9' }), ANNA).map(names)).toEqual(['A3 B3', 'T9']);
    expect(GOALS).toHaveLength(10);
  });
});

describe('a whole game', () => {
  const playedOut = (players: readonly number[], seed: number): Game => {
    const roll = dice(seed);
    let game = newGame('village', players, roll);
    while (!game.ended) game = play(game, turnOf(game)!, turnByChance(now(game), roll), roll)!;
    return game;
  };

  it.each([[[ANNA, BO], 11], [[CIA, ANNA, BO], 12], [[4, 3, 2, 1], 13]] as const)('ends after the round in which someone builds their last house, for %j', (players, seed) => {
    const game = playedOut(players, seed);
    const { seats, isOver } = now(game);
    const turns = players.map((player) => new Set(game.moves.flatMap((_, move) => (playerOf(game, move) === player ? [roundOf(game, move)] : []))).size);
    expect([isOver, new Set(turns).size]).toEqual([true, 1]);
    expect(Math.min(...players.map((player) => seats[player]!.left))).toBe(0);
    expect(turns[0]).toBeLessThanOrEqual(Math.ceil(HOUSES / 3));
    const before = villageAt(game, game.moves.findIndex((_, move) => roundOf(game, move) > (turns[0]! - 1) * players.length));
    expect(Math.min(...players.map((player) => before.seats[player]!.left))).toBeGreaterThan(0);
    for (const player of players) expect(Object.values(now(game).houses).filter((one) => one === player).length + seats[player]!.left).toBe(HOUSES);
    const totals = players.map((player) => totalOf(now(game), player));
    const best = players.filter((_, index) => totals[index] === Math.max(...totals));
    expect(game.ended).toEqual({ how: 'points', winner: best.length === 1 ? best[0] : null });
    expect(howItEnded(game, game.ended!)).toBe('on points');
    expect(Math.max(...game.moves.map((move) => move.length))).toBeLessThanOrEqual(LIMITS.move);
  });

  it('never has more than five cards of a land', () => {
    const game = playedOut([1, 2, 3, 4], 5);
    for (const [ply] of game.moves.entries()) {
      const { used, away, seats } = villageAt(game, ply);
      const seen = [...used, ...away, ...Object.values(seats).map(({ card }) => card)];
      for (const one of LANDS) expect(seen.filter((card) => card === one).length).toBeLessThanOrEqual(5);
    }
  });

  it('keeps everyone’s next card to themselves until it is over', () => {
    const over = playedOut([ANNA, BO, CIA], 7);
    const game = { ...over, moves: over.moves.slice(0, 20), ended: null };
    for (const member of [ANNA, BO, CIA, WATCHER]) {
      const seen = seenBy(game, member);
      for (let ply = 0; ply <= 20; ply++) {
        const [all, own] = [villageAt(game, ply), villageAt(seen, ply)];
        const theirs = Object.fromEntries(Object.entries(all.seats).map(([player, seat]) => [player, { ...seat, card: Number(player) === member ? seat.card : null }]));
        expect(own).toEqual({ ...all, seats: theirs });
      }
    }
    expect(seenBy(over, WATCHER)).toBe(over);
  });

  it('goes on without someone who gives up, whose houses stay', () => {
    const game = after(table('forest', 'canyon', 'desert'), 'forest E1 F1 G1');
    const left = giveUp(game, BO, 'resigned')!;
    expect([turnOf(left), Object.keys(now(left).houses).length]).toEqual([CIA, 3]);
    const next = after(left, 'desert H6 I6 J6');
    expect(turnOf(next)).toBe(ANNA);
    expect(giveUp(next, CIA, 'resigned')!.ended).toEqual({ how: 'resigned', winner: ANNA });
  });

  // Her last house beside the harbour leaves with it. Later she builds beside it again, which brings nothing.
  const told = after(table('canyon', 'forest'), 'canyon C4 C3 D3', 'forest E1 F1 G1', 'flowers harbour C4-C2 I1 J1 K1/canyon', 'flowers H1 H2 I2', 'canyon C4 B4 D2');

  it('says what happened in a few words', () => {
    expect(told.moves.map((_, move) => wordsFor(told, move))).toEqual([
      'built in the canyon and got a harbour',
      'built in the forest',
      'built in the flowers, used a harbour and lost it',
      'built in the flowers',
      'built in the canyon',
    ]);
    expect(wordsFor({ ...told, moves: ['canyon/desert'] }, 0)).toBe('found no room in the canyon');
    expect(inAll(['farm', 'oasis', 'farm'])).toBe('two farms and an oasis');
    expect(village.toDo!(table('forest', 'canyon'))).toBe('Build 3 houses in the forest');
  });

  it('knows what a turn was made of, in the order it was done', () => {
    const named = (game: Game, move: number): string[] => partsOf(game, move).map(({ name }) => name);
    expect(partsOf(told, 0)).toEqual([{ name: 'canyon', words: ['built in the canyon', 'got a harbour'] }]);
    expect(partsOf(told, 2)).toEqual([{ name: 'harbour', words: ['used a harbour', 'lost it'] }, { name: 'flowers', words: ['built in the flowers'] }]);
    expect(named({ ...told, moves: [...told.moves.slice(0, 2), 'flowers harbour C4-C2/canyon'] }, 2)).toEqual(['harbour', 'no flowers']);
    expect(named(playedOut([ANNA, BO], 30), 22)).toEqual(['oasis']); // That took their last house, so it isn't that the card found no room.
  });

  it('can show the table in the middle of a turn', () => {
    const { houses, player, seats } = villageAt(told, 3, 1);
    expect([player, seats[ANNA]!.helpers, names(HEXES.filter((hex) => houses[hex] === ANNA))]).toEqual([ANNA, [], 'C2 C3 D3']);
    const game = playedOut([ANNA, BO, CIA], 12);
    for (const [move] of game.moves.entries()) {
      const [all, whole] = [villageAt(game, move + 1, partsOf(game, move).length), villageAt(game, move + 1)];
      expect([all.houses, all.seats[all.player]!.helpers]).toEqual([whole.houses, whole.seats[playerOf(game, move)]!.helpers]);
    }
  });
});
