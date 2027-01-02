import { draw } from './chance';
import type { Chance, Game, Rules } from './game';
import type { Ground, Helper, Land } from './land';
import { HELPERS, HEXES, hexNamed, isAtEdge, LANDS, landscapesIn, mapOf, nameOfHex, nextTo, quarterOf, rowOf, SIDE, stepsFrom, WAYS } from './land';
import { listOf } from './words';

// This plays like Kingdom Builder, with the same kinds of land and of places. The landscapes in this code are our own, and so are the pictures and the words.

/** Everyone's houses, and how many of them a turn is about. */
export const HOUSES = 40;
const EACH = 3;
/** Cards of each land. */
const COPIES = 5;
/** How many friends a helper has room for. */
export const FRIENDS = 2;
const QUARTERS = 4;
const SCORED = 3;

/** Whether they move a house, instead of building one more. */
export const isMover = (helper: Helper): boolean => HELPERS.indexOf(helper) > 4;

/** What can give points. A game has three of these, and always the castles. */
export const GOALS = ['lakeside', 'mountainside', 'neighbours', 'rows', 'street', 'hamlets', 'town', 'roads', 'quarters', 'everywhere'] as const;
export type Goal = (typeof GOALS)[number];
export type Reason = Goal | 'castles';

export interface Seat {
  /** Houses they haven't built yet. */
  readonly left: number;
  /** The land they build on next. Only their own phone knows until the game is over: to everyone else it is null. */
  readonly card: Land | null;
  /** Where they have a helper, and where they ever had one: nobody gets a second one from the same place. */
  readonly helpers: readonly number[];
  readonly had: readonly number[];
}

/** The table at one moment in a game. */
export interface Village {
  readonly ground: readonly Ground[];
  /** What can help you there, for each hex with a helper. */
  readonly help: Readonly<Record<number, Helper>>;
  readonly goals: readonly Goal[];
  /** Whose house stands on a hex. */
  readonly houses: Readonly<Record<number, number>>;
  readonly player: number;
  /** Counted from 1. */
  readonly turn: number;
  /** How many houses their card still asks for. */
  readonly still: number;
  /** The helpers they can still call on in this turn, and where the ones came from who have to wait for the next. */
  readonly ready: readonly Helper[];
  readonly fresh: readonly number[];
  /** Cards that have been played, and those that left the game because their land was full. All others are in the pile. */
  readonly used: readonly Land[];
  readonly away: readonly Land[];
  readonly isOver: boolean;
  readonly seats: Readonly<Record<number, Seat>>;
  readonly gone: readonly number[];
}

/** One thing in a turn: a house for the card, or what a helper does. A helper that moves houses takes one from somewhere. */
export interface Step {
  readonly helper: Helper | null;
  readonly from: number | null;
  readonly to: number;
}

// A move is a whole turn: "forest C12 C13 D13 harbour C12-K3/canyon" builds three houses in the forest, and then the harbour moves one.
// After the slash comes the next card, which is a secret. It is only less than a turn when the land is full before all three
// houses stand. Then the turn goes on with the next card.
const withoutSecret = (move: string): string => move.split('/')[0]!;

export const inWords = ({ helper, from, to }: Step): string => `${helper ? `${helper} ` : ''}${from === null ? '' : `${nameOfHex(from)}-`}${nameOfHex(to)}`;

/** What the words of a turn say, or null if they make no sense. */
export function stepsIn(words: readonly string[]): Step[] | null {
  const steps: Step[] = [];
  let helper: Helper | null = null;
  for (const word of words) {
    const called = HELPERS.find((one) => one === word);
    const hexes = word.split('-').map(hexNamed);
    if (called ? helper !== null : hexes.length > 2 || hexes.includes(null)) return null;
    if (!called) steps.push({ helper, from: hexes.length === 2 ? hexes[0]! : null, to: hexes.at(-1)! });
    helper = called ?? null;
  }
  return helper === null ? steps : null;
}

export const turnIn = (move: string): readonly [land: Land, steps: readonly Step[]] => {
  const [land, ...words] = withoutSecret(move).split(' ');
  return [LANDS.find((one) => one === land)!, stepsIn(words)!];
};

/**
 * What a turn was made of, in the order it was done. As in the original, the houses of the card are one action, and each helper is one.
 * A card that got none at all is the last one, and empty.
 */
export function actionsIn(move: string): readonly (readonly Step[])[] {
  const actions: Step[][] = [];
  for (const step of turnIn(move)[1]) {
    const last = actions.at(-1);
    if (step.helper === null && last?.[0]!.helper === null) last.push(step);
    else actions.push([step]);
  }
  return actions.some(([step]) => step!.helper === null) ? actions : [...actions, []];
}

// ---- What can be done --------------------------------------------------------

const isLand = (ground: Ground | undefined): boolean => LANDS.some((land) => land === ground);
/** How many houses they have to build before their turn can be over. */
export const mustBuild = ({ player, seats, still }: Village): number => Math.min(still, seats[player]!.left);

/** Where whoever's turn it is can build a house, for their card or with a helper, or where a helper can move the one that stands on `from`. */
export function placesFor({ ground, houses, player, seats }: Village, helper: Helper | null, from: number | null = null): number[] {
  const { card, left } = seats[player]!;
  if (from === null && left === 0) return [];
  const isOwn = (hex: number | null): boolean => hex !== null && hex !== from && houses[hex] === player; // A house on the move isn't its own neighbour.
  /** The free hexes that will do: those next to a house of their own if there are any, or else all of them. */
  const room = (willDo: (hex: number) => boolean): number[] => {
    const free = HEXES.filter((hex) => !(hex in houses) && willDo(hex));
    const beside = free.filter((hex) => nextTo(hex).some(isOwn));
    return beside.length > 0 ? beside : free;
  };
  const on = (what: Ground | null): number[] => room((hex) => ground[hex] === what);
  switch (helper) {
    case 'farm': return on('grass');
    case 'oasis': return on('desert');
    case 'harbour': return on('lake');
    case 'tower': return room((hex) => isAtEdge(hex) && isLand(ground[hex]));
    case 'tavern': return room((hex) => isLand(ground[hex]) && WAYS.some((way) => [1, 2, 3].every((steps) => isOwn(stepsFrom(hex, way, steps)))));
    case 'paddock': return WAYS.map((way) => stepsFrom(from!, way, 2)).filter((hex) => hex !== null).filter((hex) => isLand(ground[hex]) && !(hex in houses));
    default: return on(card);
  }
}

/** Their houses that a helper can move somewhere. */
export const housesFor = (village: Village, helper: Helper): number[] =>
  HEXES.filter((hex) => village.houses[hex] === village.player && placesFor(village, helper, hex).length > 0);

/** The helpers who can do something right now. They come before or after the houses of the card, never in between. */
export function helpersNow(village: Village): Helper[] {
  if (village.still < EACH && mustBuild(village) > 0) return [];
  return HELPERS.filter((helper) => village.ready.includes(helper) && (isMover(helper) ? housesFor : placesFor)(village, helper).length > 0);
}

function allows(village: Village, { helper, from, to }: Step): boolean {
  if (helper === null) return from === null && mustBuild(village) > 0 && placesFor(village, null).includes(to);
  if (isMover(helper) ? village.houses[from ?? -1] !== village.player : from !== null) return false;
  return helpersNow(village).includes(helper) && placesFor(village, helper, from).includes(to);
}

/** Whether their turn can stop here: all houses stand, or there is no room for the next one. */
export const canStop = (village: Village): boolean => mustBuild(village) === 0 || placesFor(village, null).length === 0;

/** All the cards that can come up now, when the one who has the turn has put theirs away. Only the server can tell, since that takes everyone's card. */
export function pileIn({ used, away, seats, player }: Village): Land[] {
  const out = [...used, ...away, ...Object.entries(seats).map(([seat, { card }]) => (Number(seat) === player ? null : card))];
  const pile = LANDS.flatMap((land) => Array<Land>(COPIES - out.filter((one) => one === land).length).fill(land));
  return pile.length > 0 ? pile : [...used];
}

/** A whole turn, as a friend would play it who leaves everything to chance. */
export function turnByChance(before: Village, roll: Chance): string {
  const any = <T>(choices: readonly T[]): T => choices[roll(choices.length) - 1]!;
  const words: string[] = [before.seats[before.player]!.card!];
  for (let village = before; ; ) {
    const helper = any([null, ...helpersNow(village)]);
    if (helper === null && canStop(village)) return words.join(' ');
    const from = helper !== null && isMover(helper) ? any(housesFor(village, helper)) : null;
    const step = { helper, from, to: any(placesFor(village, helper, from)) };
    words.push(inWords(step));
    village = withStep(village, step);
  }
}

// ---- What has been done ------------------------------------------------------

/** The table before the first move: "harbour farm paddock-turned tavern:rows town street/forest/canyon" has the map and the goals, and then everyone's first card. */
function laidOut({ start, players }: Game): Village {
  const [table, ...cards] = start!.split('/');
  const [landscapes, goals] = table!.split(':');
  const seats = players.map((player, seat): [number, Seat] => [player, { left: HOUSES, card: (cards[seat] || null) as Land | null, helpers: [], had: [] }]);
  return { ...mapOf(landscapes!), goals: goals!.split(' ') as Goal[], houses: {}, player: players[0]!, turn: 1, still: EACH, ready: [], fresh: [], used: [], away: [], isOver: false, seats: Object.fromEntries(seats), gone: [] };
}

/** The table after one step. Whether it was allowed is up to whoever asks. */
export function withStep(village: Village, { helper, from, to }: Step): Village {
  const { help, player, seats, still } = village;
  const { left, helpers, had, card } = seats[player]!;
  const houses: Record<number, number> = { ...village.houses, [to]: player };
  if (from !== null) delete houses[from];

  // Whoever has no house beside a place any more loses the helper from there. Of two who do the same, that is one who has done their part.
  const kept = helpers.filter((place) => nextTo(place).some((hex) => houses[hex] === player));
  const waiting = (one: Helper): number => kept.filter((place) => help[place] === one && !village.fresh.includes(place)).length;
  const ready = HELPERS.flatMap((one) => {
    const times = village.ready.filter((other) => other === one).length - (one === helper ? 1 : 0);
    return Array<Helper>(Math.min(times, waiting(one))).fill(one);
  });
  const came = nextTo(to).filter((place) => place in help && !had.includes(place) && Object.values(seats).filter((seat) => seat.had.includes(place)).length < FRIENDS);
  const seat = { card, left: from === null ? left - 1 : left, helpers: [...kept, ...came], had: [...had, ...came] };
  return { ...village, houses, still: helper === null ? still - 1 : still, ready, fresh: [...village.fresh, ...came], seats: { ...seats, [player]: seat } };
}

/** What a turn has brought and cost whoever's it is: the helpers they got, and those they lost for good. */
export function changedIn(before: Village, now: Village): { readonly got: readonly Helper[]; readonly lost: readonly Helper[] } {
  const [then, seat] = [before.seats[before.player]!, now.seats[before.player]!];
  const got = seat.had.filter((place) => !then.had.includes(place));
  const lost = [...then.helpers, ...got].filter((place) => !seat.helpers.includes(place));
  return { got: got.map((place) => before.help[place]!), lost: lost.map((place) => before.help[place]!) };
}

/** "a farm and two oases": every map has two places of each kind. */
export const inAll = (helpers: readonly Helper[]): string =>
  listOf([...new Set(helpers)].map((one) => (helpers.filter((other) => other === one).length > 1 ? `two ${one.replace(/is$/, 'e')}s` : `${one.startsWith('o') ? 'an' : 'a'} ${one}`)));

const hasBuiltAll = ({ seats }: Village): boolean => Object.values(seats).some(({ left }) => left === 0);

/** On to the next player who is still there. When a round is over and someone has built all their houses, so is the game. */
function pass(village: Village, players: readonly number[]): Village {
  const { gone, help, seats } = village;
  const at = players.indexOf(village.player);
  const player = [...players.slice(at + 1), ...players.slice(0, at)].find((one) => !gone.includes(one)) ?? village.player;
  const isOver = players.indexOf(player) <= at && hasBuiltAll(village);
  return { ...village, player, turn: village.turn + 1, still: EACH, ready: seats[player]!.helpers.map((place) => help[place]!), fresh: [], isOver };
}

/** The card of a turn that is over has been used. One that found its land full leaves the game. */
const putAway = (village: Village, land: Land): Village =>
  mustBuild(village) === 0 ? { ...village, used: [...village.used, land] } : { ...village, away: [...village.away, land] };

function after(village: Village, move: string, players: readonly number[]): Village {
  const [land, steps] = turnIn(move);
  const now = putAway(steps.reduce(withStep, village), land);
  const { player, seats, used, away } = now;
  const isPileEmpty = used.length + away.length + players.length - 1 === COPIES * LANDS.length;
  const card = (move.split('/')[1] ?? null) as Land | null;
  const next = { ...now, ...(isPileEmpty && { used: [] }), seats: { ...seats, [player]: { ...seats[player]!, card } } };
  return mustBuild(next) === 0 ? pass(next, players) : next;
}

/** Their houses stay where they are. */
function without(village: Village, player: number, players: readonly number[]): Village {
  const left = { ...village, gone: [...village.gone, player] };
  return village.player === player ? pass(left, players) : left;
}

/** Working out a game takes a while, and the log asks about every move in it. */
const known = new WeakMap<Game, readonly Village[]>();

/** The table at every moment, from before the first move to after the last. */
function momentsOf(game: Game): readonly Village[] {
  const found = known.get(game);
  if (found) return found;
  const { players, moves, out = [] } = game;
  const leaving = (village: Village, ply: number): Village => out.filter((one) => one.ply === ply).reduce((now, { player }) => without(now, player, players), village);
  const moments = [leaving(laidOut(game), 0)];
  for (const [index, move] of moves.entries()) moments.push(leaving(after(moments[index]!, move, players), index + 1));
  known.set(game, moments);
  return moments;
}

/** The table after so many moves. With `part`, in the last of them only so many actions have been done. */
export function villageAt(game: Game, ply: number, part?: number): Village {
  const moments = momentsOf(game);
  return part === undefined ? moments[ply]! : actionsIn(game.moves[ply - 1]!).slice(0, part).flat().reduce(withStep, moments[ply - 1]!);
}

// ---- Points -------------------------------------------------------------------

const housesOf = ({ houses }: Village, player: number): number[] => HEXES.filter((hex) => houses[hex] === player);
const most = (counts: readonly number[]): number => Math.max(0, ...counts);

/** How many of their houses there are in each of these. */
const countIn = (houses: readonly number[], of: (hex: number) => number, many: number): number[] =>
  Array.from({ length: many }, (_, one) => houses.filter((hex) => of(hex) === one).length);

/** Their houses, those that stand next to each other together. */
export function groupsOf(village: Village, player: number): number[][] {
  const left = new Set(housesOf(village, player));
  return [...left].flatMap((first) => {
    if (!left.delete(first)) return [];
    const group = [first];
    for (const hex of group) group.push(...nextTo(hex).filter((next) => left.delete(next)));
    return [group];
  });
}

/** For each quarter: twelve points for the most houses there, and six for the next most. Whoever shares a place gets all of it. */
function forQuarters(village: Village, player: number): number {
  const rivals = Object.keys(village.seats).map(Number).filter((one) => one === player || !village.gone.includes(one));
  const counts = rivals.map((one) => countIn(housesOf(village, one), quarterOf, QUARTERS));
  const own = countIn(housesOf(village, player), quarterOf, QUARTERS);
  return own.reduce((sum, count, quarter) => {
    const [first, second] = [...new Set(counts.map((theirs) => theirs[quarter]!))].sort((a, b) => b - a);
    return sum + (count === 0 ? 0 : count === first ? 12 : count === second ? 6 : 0);
  }, 0);
}

/** What someone has got for one thing by now. */
export function pointsFor(reason: Reason, village: Village, player: number): number {
  const { ground } = village;
  const houses = housesOf(village, player);
  const isBeside = (hex: number, ...what: readonly Ground[]): boolean => nextTo(hex).some((next) => what.includes(ground[next]!));
  switch (reason) {
    case 'castles': return 3 * HEXES.filter((hex) => ground[hex] === 'castle' && nextTo(hex).some((next) => houses.includes(next))).length;
    case 'lakeside': return houses.filter((hex) => ground[hex] !== 'lake' && isBeside(hex, 'lake')).length;
    case 'mountainside': return houses.filter((hex) => isBeside(hex, 'mountain')).length;
    case 'neighbours': return houses.filter((hex) => isBeside(hex, 'helper', 'castle')).length;
    case 'rows': return new Set(houses.map(rowOf)).size;
    case 'street': return 2 * most(countIn(houses, rowOf, SIDE));
    case 'hamlets': return groupsOf(village, player).length;
    case 'town': return Math.floor(most(groupsOf(village, player).map(({ length }) => length)) / 2);
    case 'roads': {
      const reached = groupsOf(village, player).map((group) => new Set(group.flatMap(nextTo).filter((hex) => ['helper', 'castle'].includes(ground[hex]!))));
      return 4 * new Set(reached.flatMap((places) => (places.size > 1 ? [...places] : []))).size;
    }
    case 'quarters': return forQuarters(village, player);
    case 'everywhere': return 3 * Math.min(...countIn(houses, quarterOf, QUARTERS));
  }
}

export const reasonsIn = ({ goals }: Village): readonly Reason[] => [...goals, 'castles'];
export const totalOf = (village: Village, player: number): number => reasonsIn(village).reduce((sum, reason) => sum + pointsFor(reason, village, player), 0);

// ---- The game ------------------------------------------------------------------

export const WHERE: Readonly<Record<Land, string>> = { grass: 'on the grass', forest: 'in the forest', desert: 'in the desert', flowers: 'in the flowers', canyon: 'in the canyon' };
/** What the card of whoever's turn it is still asks for: "2 more houses in the desert". */
export function askedBy(village: Village): string {
  const count = mustBuild(village);
  return `${count} ${village.still < EACH ? 'more ' : ''}house${count === 1 ? '' : 's'} ${WHERE[village.seats[village.player]!.card!]}`;
}

/** What came of these steps, apart from the houses of the card: "used a farm", "lost it", "got an oasis". */
function wordsOn(steps: readonly Step[], before: Village, now: Village): string[] {
  const used = steps.flatMap(({ helper }) => helper ?? []);
  const { got, lost } = changedIn(before, now);
  const isSame = used.length === 1 && lost.length === 1 && used[0] === lost[0];
  return [used.length > 0 && `used ${inAll(used)}`, lost.length > 0 && `lost ${isSame ? 'it' : inAll(lost)}`, got.length > 0 && `got ${inAll(got)}`].filter((one) => one !== false);
}
const builtOn = (land: Land): string => `built ${WHERE[land]}`;
const foundNoRoom = (land: Land): string => `found no room ${WHERE[land]}`;

/** Build houses on the land of the card you drew, next to your others, and get helpers. Three goals decide what gives points. */
export const village: Rules = {
  title: 'Bygden',
  pitch: 'Build houses in a countryside that is new every time. Three goals decide what gives points, and they change too. For two to four.',
  seats: [2, 4],
  turnIsRound: true,
  deal(players, roll, own) {
    const landscapes = draw(landscapesIn(own), QUARTERS, roll).map((one) => `${one}${roll(2) === 1 ? '' : '-turned'}`);
    const table = [landscapes, draw(GOALS, SCORED, roll)].map((part) => part.join(' ')).join(':');
    return [table, ...draw(LANDS.flatMap((land) => Array<Land>(COPIES).fill(land)), players, roll)].join('/');
  },
  seenBy(game, member) {
    const [table, ...cards] = game.start!.split('/');
    const start = [table, ...cards.map((card, seat) => (game.players[seat] === member ? card : ''))].join('/');
    return { ...game, start, moves: game.moves.map((move, index) => (villageAt(game, index).player === member ? move : withoutSecret(move))) };
  },
  playerOf: (game, move) => villageAt(game, move).player,
  roundOf: (game, move) => villageAt(game, move).turn,
  play(game, member, move, roll) {
    let now = villageAt(game, game.moves.length);
    const [land, ...words] = move.split(' ');
    const steps = stepsIn(words);
    const { card } = now.seats[member]!;
    if (!steps || !card || land !== card) return null;
    for (const step of steps) {
      if (!allows(now, step)) return null;
      now = withStep(now, step);
    }
    if (!canStop(now)) return null;
    const pile = pileIn(putAway(now, card));
    return { moves: [...game.moves, `${move}/${pile[roll(pile.length) - 1]!}`] };
  },
  over(game) {
    const now = villageAt(game, game.moves.length);
    if (!now.isOver) return null;
    const totals = game.players.filter((player) => !now.gone.includes(player)).map((player) => [player, totalOf(now, player)] as const);
    const best = totals.filter(([, total]) => total === Math.max(...totals.map(([, one]) => one)));
    return { how: 'points', winner: best.length === 1 ? best[0]![0] : null };
  },
  nameOf: (move) => turnIn(move)[0],
  partsOf(game, move) {
    const text = game.moves[move]!;
    const [land] = turnIn(text);
    let now = villageAt(game, move);
    return actionsIn(text).flatMap((steps) => {
      const before = now;
      now = steps.reduce(withStep, before);
      if (steps.length === 0) return mustBuild(now) > 0 ? { name: `no ${land}`, words: [foundNoRoom(land)] } : []; // Or a helper took their last house.
      const [{ helper }] = steps as [Step];
      const words = wordsOn(steps, before, now);
      return helper ? { name: helper, words } : { name: land, words: [builtOn(land), ...words] };
    });
  },
  wordsFor(text, game, move) {
    const [land, steps] = turnIn(text);
    const built = steps.some(({ helper }) => helper === null) ? [builtOn(land)] : [];
    return listOf([...built, ...wordsOn(steps, villageAt(game, move), villageAt(game, move + 1))]) || foundNoRoom(land);
  },
  remark: (game) => (hasBuiltAll(villageAt(game, game.moves.length)) ? 'Last round' : null),
  toDo: (game) => `Build ${askedBy(villageAt(game, game.moves.length))}`,
  givingUp: 'Give up',
  endings: { points: 'on points', resigned: 'as the last one in the village', left: 'as the last one in the village' },
};
