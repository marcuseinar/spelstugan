import type { Chance, Game, Rules } from './game';
import type { City, Track } from './world';
import { COLORS, TRACKS, TRIPS } from './world';

/** Wagons, and an engine that goes with any colour. The pile never runs out, and gives each of them as often. */
export const CARDS = [...COLORS, 'engine'] as const;
export type Card = (typeof CARDS)[number];
export type Hand = Readonly<Record<Card, number>>;

export const WAGONS = 18;
/** What a line gives, by how many spaces it has. */
export const POINTS: readonly number[] = [0, 1, 2, 4, 6, 9];
/** For the first whose lines go all the way around the world. */
export const AROUND = 20;
const THINGS = 2;
const OPEN = 5;
const OFFERED = 3;
/** With this few wagons left after a turn, everyone gets one more turn when the round is over. */
const FEW = 2;

/** What one player has. What it is, only their own phone knows until the game is over: to everyone else it is null. */
export interface Seat {
  readonly wagons: number;
  readonly points: number;
  readonly cards: number;
  readonly hand: Hand | null;
  readonly trips: number;
  readonly kept: readonly number[] | null;
  /** How many of the trips they are offered they have to keep. None when they aren't offered any. */
  readonly least: number;
  readonly offered: readonly number[] | null;
}

/** The table at one moment in a game. */
export interface Rails {
  readonly player: number;
  /** Turns and rounds are counted from 1. In a round, everyone has a turn. */
  readonly turn: number;
  readonly round: number;
  readonly last: number | null;
  /** How many things there are left to do this turn, and whether one of them is half done: the first of two cards. */
  readonly left: number;
  readonly half: boolean;
  readonly open: readonly Card[];
  /** Whose each line is. */
  readonly laid: Readonly<Record<number, number>>;
  /** Who was first around the world. */
  readonly around: number | null;
  readonly seats: Readonly<Record<number, Seat>>;
  readonly gone: readonly number[];
}

// What a move is called in a game. After the slash comes what chance decided, or what it cost:
//   "red 3/blue"      took the red card in that place, and a blue one came there
//   "pile/white"      took a card from the pile
//   "12/3 1"          laid that line for three cards of its colour and one engine
//   "trips/4 17 25"   asked for new trips, and was offered these
//   "kept 2/4 25"     kept these
/** Here what comes after the slash is for the player only. */
const isSecret = (move: string): boolean => /^(pile|trips|kept)/.test(move);
const withoutSecret = (move: string): string => move.split('/')[0]!;
/** The line that a move lays, if it does. */
export const trackOf = (move: string | undefined): number | null => (move && /^\d/.test(move) ? parseInt(move) : null);
/** The card that a move takes, if it does and you may know which. */
export function cardOf(move: string): Card | null {
  const [what, by] = move.split('/') as [string, string?];
  const card = what === 'pile' ? by : what.split(' ')[0];
  return CARDS.find((one) => one === card) ?? null;
}
export const nameOfTrack = (track: number): string => TRACKS[track]!.slice(0, 2).join('–');

function nameOf(move: string): string {
  const track = trackOf(move);
  if (track !== null) return nameOfTrack(track);
  if (move.startsWith('trips')) return 'new trips';
  return move.startsWith('kept') ? withoutSecret(move) : withoutSecret(move).split(' ')[0]!;
}

function wordsFor(move: string): string {
  const name = nameOf(move);
  if (trackOf(move) !== null) return `laid ${name}`;
  if (name === 'new trips') return `asked for ${name}`;
  if (name.startsWith('kept')) return `${name} trip${name === 'kept 1' ? '' : 's'}`;
  if (name === 'pile') return 'took a card from the pile';
  return name === 'engine' ? 'took an engine' : `took a ${name} card`;
}

// ---- Lines and trips ---------------------------------------------------------

/** Follows someone's lines from a city. Whoever comes back to a city after another number of times over the edge of the map has been around the world. */
function follow(laid: Rails['laid'], player: number, start: City): { readonly reached: ReadonlyMap<City, number>; readonly around: boolean } {
  const crossings = new Map([[start, 0]]);
  let around = false;
  for (const [city, before] of crossings) {
    for (const [index, [from, to, , , crosses]] of TRACKS.entries()) {
      if (laid[index] !== player || (from !== city && to !== city)) continue;
      const next = from === city ? to : from;
      const after = before + (crosses ? (from === city ? 1 : -1) : 0);
      if (!crossings.has(next)) crossings.set(next, after);
      around ||= crossings.get(next) !== after;
    }
  }
  return { reached: crossings, around };
}

/** Whether someone's lines link the two cities of a trip. */
export function isMade({ laid }: Rails, player: number, trip: number): boolean {
  const [from, to] = TRIPS[trip]!;
  return follow(laid, player, from).reached.has(to);
}

/** Their points when the game is over. A trip that isn't made costs as much as it would have given. */
export const totalOf = (rails: Rails, player: number): number =>
  (rails.seats[player]!.kept ?? []).reduce((total, trip) => total + (isMade(rails, player, trip) ? 1 : -1) * TRIPS[trip]![2], rails.seats[player]!.points);

/** What a line costs someone: their cards of its colour first, and engines for the rest. Null if they don't have enough. */
export function priceOf(hand: Hand, [, , color, spaces]: Track): readonly [cards: number, engines: number] | null {
  const cards = Math.min(spaces, hand[color]);
  return hand.engine >= spaces - cards ? [cards, spaces - cards] : null;
}

// ---- What can be done --------------------------------------------------------

const heldBy = (rails: Rails): number[] => Object.values(rails.seats).flatMap(({ kept, offered }) => [...(kept ?? []), ...(offered ?? [])]);
const KEEPING = [[0, 1, 2], [0, 1], [0, 2], [1, 2], [0], [1], [2]];

/** All that whoever's turn it is can do, as their phone asks for it: "take" or "take 3", "lay 12", "ask", "keep 0 2". */
export function choicesIn({ player, seats, open, laid, half }: Rails): string[] {
  const { hand, wagons, least, offered } = seats[player]!;
  if (least > 0) return KEEPING.filter((places) => places.length >= least && places.every((place) => offered?.[place] !== undefined)).map((places) => `keep ${places.join(' ')}`);
  const cards = ['take', ...open.flatMap((card, place) => (half && card === 'engine' ? [] : [`take ${place}`]))];
  if (half) return cards;
  const lines = TRACKS.flatMap((track, index) => (hand && !(index in laid) && wagons >= track[3] && priceOf(hand, track) ? [`lay ${index}`] : []));
  const given = Object.values(seats).reduce((sum, { trips }) => sum + trips, 0);
  return [...cards, ...lines, ...(given < TRIPS.length ? ['ask'] : [])];
}

/** Some of the trips that nobody has. */
function draw(held: readonly number[], count: number, roll: Chance): number[] {
  const free = [...TRIPS.keys()].filter((trip) => !held.includes(trip));
  return Array.from({ length: Math.min(count, free.length) }, () => free.splice(roll(free.length) - 1, 1)[0]!);
}

const cardBy = (roll: Chance): Card => CARDS[roll(CARDS.length) - 1]!;

// ---- What has been done ------------------------------------------------------

const EMPTY = Object.fromEntries(CARDS.map((card) => [card, 0])) as Hand;
const withCard = (hand: Hand, card: Card): Hand => ({ ...hand, [card]: hand[card] + 1 });
const countOf = (hand: Hand): number => CARDS.reduce((sum, card) => sum + hand[card], 0);
const withSeat = (rails: Rails, player: number, change: Partial<Seat>): Rails => ({ ...rails, seats: { ...rails.seats, [player]: { ...rails.seats[player]!, ...change } } });

/** Whoever sits later starts with more cards, since going first helps. */
const cardsFor = (seat: number): number => 4 + seat;

/** The table before the first move: "red blue white engine green/red red blue green:1 5 9/…" has the open cards, and then the cards and trips of each player. */
function dealt({ start, players }: Game): Rails {
  const [table, ...parts] = start!.split('/');
  const seats = players.map((player, index): [number, Seat] => {
    const [cards, trips] = parts[index]?.split(':') ?? [];
    const hand = cards ? (cards.split(' ') as Card[]).reduce(withCard, EMPTY) : null;
    return [player, { wagons: WAGONS, points: 0, cards: hand ? countOf(hand) : cardsFor(index), hand, trips: 0, kept: hand && [], least: 2, offered: trips ? trips.split(' ').map(Number) : null }];
  });
  return { player: players[0]!, turn: 1, round: 1, last: null, left: THINGS, half: false, open: table!.split(' ') as Card[], laid: {}, around: null, seats: Object.fromEntries(seats), gone: [] };
}

/** On to the next player who is still there. */
function pass(rails: Rails, players: readonly number[]): Rails {
  const at = players.indexOf(rails.player);
  const next = [...players.slice(at + 1), ...players.slice(0, at + 1)].findIndex((player) => !rails.gone.includes(player)) + at + 1;
  const last = rails.last ?? (rails.seats[rails.player]!.wagons <= FEW ? rails.round + 1 : null);
  return { ...rails, player: players[next % players.length]!, turn: rails.turn + 1, round: rails.round + Math.floor(next / players.length), last, left: THINGS, half: false };
}

function take(rails: Rails, from: string, place: number, came: Card | undefined): Rails {
  const { player, open, half, left } = rails;
  const { hand, cards } = rails.seats[player]!;
  const card = from === 'pile' ? came : (from as Card);
  const isDone = half || from === 'engine'; // An open engine counts as both cards.
  return {
    ...withSeat(rails, player, { cards: cards + 1, hand: hand && card ? withCard(hand, card) : hand }),
    open: from === 'pile' ? open : open.with(place, came!),
    half: !isDone,
    left: isDone ? left - 1 : left,
  };
}

function lay(rails: Rails, track: number, [own, engines]: readonly number[]): Rails {
  const { player, left } = rails;
  const { hand, cards, wagons, points } = rails.seats[player]!;
  const [from, , color, spaces] = TRACKS[track]!;
  const laid = { ...rails.laid, [track]: player };
  const isFirst = rails.around === null && follow(laid, player, from).around;
  const change: Partial<Seat> = {
    wagons: wagons - spaces,
    points: points + POINTS[spaces]! + (isFirst ? AROUND : 0),
    cards: cards - spaces,
    hand: hand && { ...hand, [color]: hand[color] - own!, engine: hand.engine - engines! },
  };
  return { ...withSeat(rails, player, change), laid, around: isFirst ? player : rails.around, left: left - 1 };
}

function after(rails: Rails, move: string, players: readonly number[]): Rails {
  const { player, left } = rails;
  const { trips, kept } = rails.seats[player]!;
  const [what, by] = move.split('/') as [string, string?];
  const [name, count] = what.split(' ') as [string, string?];
  const numbers = by?.split(' ').map(Number) ?? null;
  const track = trackOf(move);
  const now =
    track !== null ? lay(rails, track, numbers!)
    : name === 'trips' ? { ...withSeat(rails, player, { least: 1, offered: numbers }), left: left - 1 }
    : name === 'kept' ? withSeat(rails, player, { least: 0, offered: null, trips: trips + Number(count), kept: kept && numbers && [...kept, ...numbers] })
    : take(rails, name, Number(count), by as Card | undefined);
  return now.left === 0 && now.seats[player]!.least === 0 ? pass(now, players) : now;
}

/** The lines they laid stay. Nobody gets their trips. */
function without(rails: Rails, player: number, players: readonly number[]): Rails {
  const left = { ...rails, gone: [...rails.gone, player] };
  return rails.player === player ? pass(left, players) : left;
}

/** Working out a game takes a while, and the log asks about every move in it. */
const known = new WeakMap<Game, readonly Rails[]>();

/** The table at every moment, from before the first move to after the last. */
function momentsOf(game: Game): readonly Rails[] {
  const found = known.get(game);
  if (found) return found;
  const { players, moves, out = [] } = game;
  const leaving = (rails: Rails, ply: number): Rails => out.filter((one) => one.ply === ply).reduce((now, { player }) => without(now, player, players), rails);
  const moments = [leaving(dealt(game), 0)];
  for (const [index, move] of moves.entries()) moments.push(leaving(after(moments[index]!, move, players), index + 1));
  known.set(game, moments);
  return moments;
}

export const railsAt = (game: Game, ply: number): Rails => momentsOf(game)[ply]!;

// ---- The game ------------------------------------------------------------------

/** Collect cards, lay lines between the cities for them, and link the cities on your trips. Only you know which those are. */
export const rails: Rules = {
  title: 'Tågluff',
  pitch: 'Lay train lines around the world, and link the cities on your secret trips. The most points win. For two to four.',
  seats: [2, 4],
  turnIsRound: true,
  deal(players, roll) {
    const cards = (count: number): string => Array.from({ length: count }, () => cardBy(roll)).join(' ');
    const [table, trips] = [cards(OPEN), draw([], players * OFFERED, roll)];
    const parts = Array.from({ length: players }, (_, seat) => `${cards(cardsFor(seat))}:${trips.slice(seat * OFFERED, (seat + 1) * OFFERED).join(' ')}`);
    return [table, ...parts].join('/');
  },
  seenBy(game, member) {
    const [table, ...parts] = game.start!.split('/');
    const start = [table, ...parts.map((part, seat) => (game.players[seat] === member ? part : ''))].join('/');
    return { ...game, start, moves: game.moves.map((move, index) => (isSecret(move) && railsAt(game, index).player !== member ? withoutSecret(move) : move)) };
  },
  playerOf: (game, move) => railsAt(game, move).player,
  roundOf: (game, move) => railsAt(game, move).turn,
  play(game, member, move, roll) {
    const now = railsAt(game, game.moves.length);
    if (!choicesIn(now).includes(move)) return null;
    const { hand, offered } = now.seats[member]!;
    const [what, ...rest] = move.split(' ');
    const places = rest.map(Number);
    const [at] = places as [number];
    const written =
      what === 'lay' ? `${at}/${priceOf(hand!, TRACKS[at]!)!.join(' ')}`
      : what === 'ask' ? `trips/${draw(heldBy(now), OFFERED, roll).join(' ')}`
      : what === 'keep' ? `kept ${places.length}/${places.map((place) => offered![place]).join(' ')}`
      : `${places.length > 0 ? `${now.open[at]} ${at}` : 'pile'}/${cardBy(roll)}`;
    return { moves: [...game.moves, written] };
  },
  over(game) {
    const now = railsAt(game, game.moves.length);
    if (now.last === null || now.round <= now.last) return null;
    const totals = game.players.filter((player) => !now.gone.includes(player)).map((player) => ({ player, total: totalOf(now, player) }));
    const best = totals.filter(({ total }) => total === Math.max(...totals.map((one) => one.total)));
    return { how: 'points', winner: best.length === 1 ? best[0]!.player : null };
  },
  nameOf,
  wordsFor,
  remark: (game) => (railsAt(game, game.moves.length).last === null ? null : 'Last round'),
  toDo(game) {
    const { player, seats, left, half } = railsAt(game, game.moves.length);
    const { least } = seats[player]!;
    if (least > 0) return least === 1 ? 'Keep at least one trip' : 'Keep at least two trips';
    if (half) return 'Take one more card';
    return left === THINGS ? 'Two things to do' : 'One more thing to do';
  },
  givingUp: 'Give up',
  endings: { points: 'on points', resigned: 'as the last one travelling', left: 'as the last one travelling' },
};
