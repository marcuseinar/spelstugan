import type { Chance, Game, Rules } from './game';
import type { City, Track } from './world';
import { CITIES, COLORS, TRACKS, TRIPS } from './world';

// These are the rules of Ticket to Ride, as its rulebook has them. Only the map is ours, with six colours and fewer
// pieces of track. And since friends play hours apart, everyone chooses their first trips when their first turn comes.

/** Wagons, and an engine that goes with any colour. */
export const CARDS = [...COLORS, 'engine'] as const;
export type Card = (typeof CARDS)[number];
export type Hand = Readonly<Record<Card, number>>;

const handOf = (count: (card: Card) => number): Hand => Object.fromEntries(CARDS.map((card) => [card, count(card)])) as Hand;
const countOf = (hand: Hand): number => CARDS.reduce((sum, card) => sum + hand[card], 0);
const cardsIn = (hand: Hand): Card[] => CARDS.flatMap((card) => Array<Card>(hand[card]).fill(card));
const NONE = handOf(() => 0);
/** All the cards there are. */
export const DECK = handOf((card) => (card === 'engine' ? 14 : 12));

export const PIECES = 18;
/** What a track gives, by how many spaces it has. */
export const POINTS: readonly number[] = [0, 1, 2, 4, 7, 10];
/** For the longest path. Whoever shares it gets all of it. */
const LONGEST = 10;
const DEALT = 4;
const OPEN = 5;
/** So many open engines make way for five new cards. */
const ENGINES = 3;
const OFFERED = 3;
/** With this few pieces left after a turn, everyone gets one more. */
const FEW = 2;

/** What one player has. What it is, only their own phone knows until the game is over: to everyone else it is null. */
export interface Seat {
  readonly pieces: number;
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
  /** Counted from 1. */
  readonly turn: number;
  /** Whether they took the first of two cards. Everything else they can do ends their turn. */
  readonly half: boolean;
  /** A place stays empty when there is no card left for it. */
  readonly open: readonly (Card | null)[];
  /** How many cards are in the pile. When it is empty, the used ones are shuffled and become a new pile. */
  readonly pile: number;
  readonly used: Hand;
  /** Whose each track is. */
  readonly laid: Readonly<Record<number, number>>;
  /** Who was the first to have few pieces left. The last turn of all is theirs. */
  readonly last: number | null;
  readonly isOver: boolean;
  readonly seats: Readonly<Record<number, Seat>>;
  readonly gone: readonly number[];
}

// What a move is called in a game. After the slash comes what chance decided, or what it cost:
//   "red 3/blue"      took the red card in that place, and a blue one came there. If that made too many engines, five new cards follow
//   "pile/white"      took a card from the pile
//   "12/3 1"          laid that track for three cards of its colour and one engine
//   "trips/4 17 25"   asked for new trips, and was offered these
//   "kept 2/4 25"     kept these
/** Here what comes after the slash is for the player only. */
const isSecret = (move: string): boolean => /^(pile|trips|kept)/.test(move);
const withoutSecret = (move: string): string => move.split('/')[0]!;
/** The track that a move lays, if it does. */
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

// ---- Tracks and trips --------------------------------------------------------

const tracksOf = ({ laid }: Rails, player: number): number[] => [...TRACKS.keys()].filter((track) => laid[track] === player);
/** The city at the other end of a track, or null if it doesn't go to this one. */
function across(track: number, city: City): City | null {
  const [from, to] = TRACKS[track]!;
  return from === city ? to : to === city ? from : null;
}

/** Whether someone's tracks link the two cities of a trip. */
export function isMade(rails: Rails, player: number, trip: number): boolean {
  const [from, to] = TRIPS[trip]!;
  const own = tracksOf(rails, player);
  const reached = new Set<City>([from]);
  for (const city of reached) for (const track of own) reached.add(across(track, city) ?? city);
  return reached.has(to);
}

/** How many spaces there are on the longest path along someone's tracks. It may come back to a city, but never use a track twice. */
export function longestOf(rails: Rails, player: number): number {
  const from = (city: City, left: readonly number[]): number =>
    Math.max(0, ...left.map((track) => {
      const next = across(track, city);
      return next === null ? 0 : TRACKS[track]![3] + from(next, left.filter((other) => other !== track));
    }));
  return Math.max(...CITIES.map((city) => from(city, tracksOf(rails, player))));
}

export interface Score {
  readonly tracks: number;
  readonly longest: number;
  /** Less than nothing if they lost more for the trips they didn't make than they got for the others. */
  readonly trips: number;
  readonly made: number;
  readonly total: number;
}

/** What everyone has when the game is over, and for what. The longest path is that of someone who is still there. */
export function scoresIn(rails: Rails): Readonly<Record<number, Score>> {
  const lengths = new Map(Object.keys(rails.seats).map(Number).filter((player) => !rails.gone.includes(player)).map((player) => [player, longestOf(rails, player)]));
  const best = Math.max(1, ...lengths.values());
  return Object.fromEntries(Object.entries(rails.seats).map(([seat, { points: tracks, kept }]) => {
    const player = Number(seat);
    const longest = lengths.get(player) === best ? LONGEST : 0;
    const made = (kept ?? []).filter((trip) => isMade(rails, player, trip));
    const trips = (kept ?? []).reduce((sum, trip) => sum + (made.includes(trip) ? 1 : -1) * TRIPS[trip]![2], 0);
    return [player, { tracks, longest, trips, made: made.length, total: tracks + longest + trips }];
  }));
}

/** What a track costs someone: their cards of its colour first, and engines for the rest. Null if they don't have enough. */
export function priceOf(hand: Hand, [, , color, spaces]: Track): readonly [cards: number, engines: number] | null {
  const cards = Math.min(spaces, hand[color]);
  return hand.engine >= spaces - cards ? [cards, spaces - cards] : null;
}

// ---- What can be done --------------------------------------------------------

const KEEPING = [[0, 1, 2], [0, 1], [0, 2], [1, 2], [0], [1], [2]];

/** How many cards can still come up. */
const leftIn = ({ pile, used }: Rails): number => pile + countOf(used);

/** The cards that whoever's turn it is can take. */
function cardsToTake(rails: Rails): string[] {
  const places = rails.open.flatMap((card, place) => (card === null || (rails.half && card === 'engine') ? [] : [`take ${place}`]));
  return leftIn(rails) > 0 ? ['take', ...places] : places;
}

/** All that whoever's turn it is can do, as their phone asks for it: "take" or "take 3", "lay 12", "ask", "keep 0 2". */
export function choicesIn(rails: Rails): string[] {
  const { player, seats, laid, half } = rails;
  const { hand, pieces, least, offered } = seats[player]!;
  if (least > 0) return KEEPING.filter((places) => places.length >= least && places.every((place) => offered?.[place] !== undefined)).map((places) => `keep ${places.join(' ')}`);
  if (half) return cardsToTake(rails);
  const tracks = TRACKS.flatMap((track, index) => (hand && !(index in laid) && pieces >= track[3] && priceOf(hand, track) ? [`lay ${index}`] : []));
  const given = Object.values(seats).reduce((sum, { trips }) => sum + trips, 0);
  return [...cardsToTake(rails), ...tracks, ...(given < TRIPS.length ? ['ask'] : [])];
}

/** Draws some of them by chance, as long as there are any. */
function draw<T>(from: readonly T[], count: number, roll: Chance): T[] {
  const left = [...from];
  return Array.from({ length: Math.min(count, left.length) }, () => left.splice(roll(left.length) - 1, 1)[0]!);
}

/** What is in the pile now. Only the server can tell, since that takes everyone's hand. */
export function pileIn({ pile, used, open, seats }: Rails): Card[] {
  const out = (card: Card): number => used[card] + open.filter((one) => one === card).length + Object.values(seats).reduce((sum, { hand }) => sum + hand![card], 0);
  return cardsIn(pile > 0 ? handOf((card) => DECK[card] - out(card)) : used);
}

/** Three trips that nobody has. The ones that were handed back lie at the bottom: they only come again when no others are left. */
function newTrips(game: Game, roll: Chance): readonly number[] {
  const { seats } = railsAt(game, game.moves.length);
  const held = Object.values(seats).flatMap(({ kept }) => kept!);
  const back = game.moves.flatMap((move, ply) => {
    const { player, seats: before } = railsAt(game, ply);
    return move.startsWith('kept') ? before[player]!.offered!.filter((trip) => !railsAt(game, ply + 1).seats[player]!.kept!.includes(trip)) : [];
  });
  const offered = Object.values(seats).flatMap((seat) => seat.offered ?? []);
  const never = [...TRIPS.keys()].filter((trip) => ![...held, ...back, ...offered].includes(trip));
  const bottom = [...new Set(back.toReversed())].toReversed().filter((trip) => !held.includes(trip));
  return [...draw(never, OFFERED, roll), ...bottom].slice(0, OFFERED);
}

// ---- What has been done ------------------------------------------------------

const withCard = (hand: Hand, card: Card): Hand => ({ ...hand, [card]: hand[card] + 1 });
const withSeat = (rails: Rails, player: number, change: Partial<Seat>): Rails => ({ ...rails, seats: { ...rails.seats, [player]: { ...rails.seats[player]!, ...change } } });

/**
 * The table before the first move: "red blue white engine green/red red blue green:1 5 9/…" has the open cards, and then the cards and trips of each player.
 * If five others were open before those, because they had too many engines, they come first.
 */
function dealt({ start, players }: Game): Rails {
  const [table, ...parts] = start!.split('/');
  const up = table!.split(' ') as Card[];
  const seats = players.map((player, index): [number, Seat] => {
    const [cards, trips] = parts[index]?.split(':') ?? [];
    const hand = cards ? (cards.split(' ') as Card[]).reduce(withCard, NONE) : null;
    return [player, { pieces: PIECES, points: 0, cards: hand ? countOf(hand) : DEALT, hand, trips: 0, kept: hand && [], least: 2, offered: trips ? trips.split(' ').map(Number) : null }];
  });
  const pile = countOf(DECK) - up.length - seats.reduce((sum, [, { cards }]) => sum + cards, 0);
  return { player: players[0]!, turn: 1, half: false, open: up.slice(-OPEN), pile, used: up.slice(0, -OPEN).reduce(withCard, NONE), laid: {}, last: null, isOver: false, seats: Object.fromEntries(seats), gone: [] };
}

/** On to the next player who is still there. Going past whoever was the first with few pieces left ends the game, unless that just happened. */
function pass(rails: Rails, players: readonly number[]): Rails {
  const at = players.indexOf(rails.player);
  const others = [...players.slice(at + 1), ...players.slice(0, at)];
  const next = others.findIndex((player) => !rails.gone.includes(player));
  const isOver = rails.last !== null && [rails.player, ...others.slice(0, Math.max(0, next))].includes(rails.last);
  const last = rails.last ?? (rails.seats[rails.player]!.pieces <= FEW ? rails.player : null);
  return { ...rails, player: others[next] ?? rails.player, turn: rails.turn + 1, half: false, last, isOver };
}

/** Turns over the top card of the pile. The server lets chance decide what it is, and everyone else reads it in the move, unless it is a secret. */
type Next = (rails: Rails) => Card | undefined;

const drawn = (rails: Rails): Rails => (rails.pile > 0 ? { ...rails, pile: rails.pile - 1 } : { ...rails, pile: countOf(rails.used) - 1, used: NONE });

/** Fills the empty places on the table, as long as there are cards. */
function filled(rails: Rails, next: Next): Rails {
  return rails.open.reduce<Rails>((now, card, place) => (card !== null || leftIn(now) === 0 ? now : { ...drawn(now), open: now.open.with(place, next(now) ?? null) }), rails);
}

const hasManyEngines = (open: Rails['open']): boolean => open.filter((card) => card === 'engine').length >= ENGINES;

/** Fills the table, and once more from the start whenever there are too many engines on it. But not forever, in case there is little else left. */
function turnedUp(rails: Rails, next: Next): Rails {
  let now = filled(rails, next);
  for (let times = 0; times < 9 && hasManyEngines(now.open) && leftIn(now) > 0; times++) {
    const used = now.open.reduce((sum, card) => (card ? withCard(sum, card) : sum), now.used);
    now = filled({ ...now, used, open: now.open.map(() => null) }, next);
  }
  return now;
}

function take(rails: Rails, from: string, place: number, next: Next): Rails {
  const { player, half } = rails;
  const { hand, cards } = rails.seats[player]!;
  const card = from === 'pile' ? next(rails) : (from as Card);
  const taken = withSeat(rails, player, { cards: cards + 1, hand: hand && card ? withCard(hand, card) : hand });
  const now = from === 'pile' ? drawn(taken) : turnedUp({ ...taken, open: taken.open.with(place, null) }, next);
  // An open engine counts as both cards.
  return { ...now, half: !half && from !== 'engine' && cardsToTake({ ...now, half: true }).length > 0 };
}

function lay(rails: Rails, track: number, [own, engines]: readonly number[], next: Next): Rails {
  const { player, used } = rails;
  const { hand, cards, pieces, points } = rails.seats[player]!;
  const [, , color, spaces] = TRACKS[track]!;
  const change: Partial<Seat> = {
    pieces: pieces - spaces,
    points: points + POINTS[spaces]!,
    cards: cards - spaces,
    hand: hand && { ...hand, [color]: hand[color] - own!, engine: hand.engine - engines! },
  };
  const paid = { ...used, [color]: used[color] + own!, engine: used.engine + engines! };
  return turnedUp({ ...withSeat(rails, player, change), laid: { ...rails.laid, [track]: player }, used: paid }, next); // Someone may have waited for cards.
}

function after(rails: Rails, move: string, players: readonly number[]): Rails {
  const { player } = rails;
  const { trips, kept, least } = rails.seats[player]!;
  const [what, by] = move.split('/') as [string, string?];
  const [name, count] = what.split(' ') as [string, string?];
  const numbers = by?.split(' ').map(Number) ?? null;
  const came = (by?.split(' ') ?? []).flatMap((one) => CARDS.find((card) => card === one) ?? []);
  const next = (): Card | undefined => came.shift();
  const track = trackOf(move);
  if (track !== null) return pass(lay(rails, track, numbers!, next), players);
  if (name === 'trips') return withSeat(rails, player, { least: 1, offered: numbers });
  if (name === 'kept') {
    const now = withSeat(rails, player, { least: 0, offered: null, trips: trips + Number(count), kept: kept && numbers && [...kept, ...numbers] });
    return least === 1 ? pass(now, players) : now; // Two of the first ones, and then their turn begins.
  }
  const now = take(rails, name, Number(count), next);
  return now.half ? now : pass(now, players);
}

/** The tracks they laid stay, and nobody gets their cards or trips. Only what they were just offered goes back. */
function without(rails: Rails, player: number, players: readonly number[]): Rails {
  const left = { ...withSeat(rails, player, { least: 0, offered: null }), gone: [...rails.gone, player] };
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

/** Collect cards, lay tracks between the cities for them, and link the cities on your trips. Only you know which those are. */
export const rails: Rules = {
  title: 'Tågluff',
  pitch: 'Lay train tracks around the world, and link the cities on your secret trips. The most points win. For two to four.',
  seats: [2, 4],
  turnIsRound: true,
  deal(players, roll) {
    const deck = draw(cardsIn(DECK), countOf(DECK), roll);
    const trips = draw([...TRIPS.keys()], players * OFFERED, roll);
    const parts = Array.from({ length: players }, () => `${deck.splice(0, DEALT).join(' ')}:${trips.splice(0, OFFERED).join(' ')}`);
    const up = deck.splice(0, OPEN);
    while (hasManyEngines(up.slice(-OPEN))) up.push(...deck.splice(0, OPEN));
    return [up.join(' '), ...parts].join('/');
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
    const [at = 0] = places;
    const add = (written: string, ...more: readonly (string | number)[]) => ({ moves: [...game.moves, `${written}/${more.join(' ')}`] });
    if (what === 'ask') return add('trips', ...newTrips(game, roll));
    if (what === 'keep') return add(`kept ${places.length}`, ...places.map((place) => offered![place]!));
    const came: Card[] = [];
    const next: Next = (rails) => {
      const [card] = draw(pileIn(rails), 1, roll);
      came.push(card!);
      return card;
    };
    if (what === 'lay') {
      const price = priceOf(hand!, TRACKS[at]!)!;
      lay(now, at, price, next);
      return add(`${at}`, ...price, ...came);
    }
    const from = places.length > 0 ? now.open[at]! : 'pile';
    take(now, from, at, next);
    return add(from === 'pile' ? from : `${from} ${at}`, ...came);
  },
  over(game) {
    const now = railsAt(game, game.moves.length);
    if (!now.isOver) return null;
    // As many points? Then the most trips made count, and after that the longest path.
    const scores = scoresIn(now);
    const compare = (one: number, other: number): number => (['total', 'made', 'longest'] as const).map((what) => scores[other]![what] - scores[one]![what]).find((more) => more !== 0) ?? 0;
    const [winner, second] = game.players.filter((player) => !now.gone.includes(player)).toSorted(compare) as [number, number];
    return { how: 'points', winner: compare(winner, second) === 0 ? null : winner };
  },
  nameOf,
  wordsFor,
  remark: (game) => (railsAt(game, game.moves.length).last === null ? null : 'Last round'),
  toDo(game) {
    const { player, seats, half } = railsAt(game, game.moves.length);
    const { least } = seats[player]!;
    if (least > 0) return least === 1 ? 'Keep at least one trip' : 'Keep at least two trips';
    return half ? 'Take one more card' : 'Take cards or lay a track';
  },
  givingUp: 'Give up',
  endings: { points: 'on points', resigned: 'as the last one travelling', left: 'as the last one travelling' },
};
