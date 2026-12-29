import { diceOf, hasFallen } from '../shared/climb';
import type { Game, Kind } from '../shared/game';
import type { PieceName } from './ChessBoard';

/** One rule in a few words, and the moves that show it on a board. */
export interface Lesson {
  readonly title: string;
  readonly text: string;
  /** How the board got there. The reader moves first. */
  readonly before: readonly string[];
  readonly then: readonly string[];
  readonly start?: string;
  /** A place to show all possible moves from, or two corners of the part of a map to look at. */
  readonly from?: string;
}

interface Lessons {
  /** The game's name in the middle of a sentence. */
  readonly name: string;
  readonly rules: readonly Lesson[];
  /** An ordinary turn, to see your settings on, if there are any. */
  readonly example?: Lesson;
  /** How each piece moves, if there are pieces. */
  readonly pieces?: Readonly<Record<PieceName, Lesson>>;
}

const CLIMBED = ['6 8/2435', 'anchored', '7 7/3434', 'anchored', '6 8/2435', '7/3412', 'anchored', '8 8/4435', 'anchored'];
const HALFWAY = ['6 6/3333', '8 8/4444', '8 8/4435', 'anchored', '7 7/3434', '7 7/3434', 'anchored', '6 6/3333', '6 6/3333', '8 8/4444', 'anchored', '6 7/2434', 'anchored', '5 5/2323', '7 7/3434', 'anchored', '6 8/2435', 'anchored'];
const NEARLY_UP = [...Array<string>(4).fill('7 7/3434'), '4 7/1334', '4 4/2222', 'anchored', '6 6/3333', 'anchored', '4 4/2222'];

// A made-up game where the reader has just the cards that it takes to go from San Francisco to Honolulu the long way.
const HANDS = '/green green green engine white white white yellow yellow yellow yellow yellow yellow yellow red red black black:19 11 14/black black black black green green green green green white blue blue blue red:10 28 2';
const TICKETS = `green red blue white yellow${HANDS}`;
const SET_OUT = ['kept 2/19 11', '37/3 1', 'kept 2/10 28', '38/4 0'];
const IN_BEIJING = [...SET_OUT, '23/3 0', '36/4 0', '2/1 0', '1/1 0'];
const IN_TOKYO = [...IN_BEIJING, '5/1 0', '4/1 0'];

/** The map and the goals that the lessons of Bygden are about. The cards after it are what the reader and the other one begin with. */
const VILLAGE = 'harbour farm paddock tavern:rows town street';

const piece = (text: string, start: string, from: string): Lesson => ({ title: '', text, before: [], then: [], start: `${start} w - - 0 1`, from });

/** What the page How to play has for each game. Every move in here is allowed: a test plays them all. */
export const LESSONS: Readonly<Record<Kind, Lessons>> = {
  climb: {
    name: 'Toppstugan',
    example: { title: '', text: '', before: HALFWAY, then: ['7 8/3534', '7 7/2534', 'anchored'] },
    rules: [
      {
        title: 'Roll and climb',
        text: 'Pair up the four dice. Each pair is a step up the trail with that number, on three trails a turn at most.',
        before: CLIMBED,
        then: ['7 7/2534', '7 8/3534'],
      },
      {
        title: 'Anchor in time',
        text: 'Roll as often as you dare. Anchor to end your turn and keep the steps you took.',
        before: [...CLIMBED, '7 7/2534', '7 8/3534'],
        then: ['7 7/1625', 'anchored'],
      },
      {
        title: 'Or fall',
        text: 'If no trail fits the dice, you fall back to your last anchor, and your turn is over.',
        before: [...CLIMBED, '7 7/2534', '8 8/3535', '5 8/1435'],
        then: ['fell/1121'],
      },
      {
        title: 'Three summits win',
        text: 'Anchor at the top, and that trail is yours. Nobody else can climb it.',
        before: NEARLY_UP,
        then: ['4 4/2222', 'anchored'],
      },
    ],
  },
  rails: {
    name: 'Tågluff',
    rules: [
      {
        title: 'One thing a turn',
        text: 'Take two cards, lay one track, or ask for new trips. A card is an open one, or comes from the pile where nobody else sees it. An open engine counts as both.',
        start: TICKETS,
        before: SET_OUT,
        then: ['red 1/green', 'pile/white'],
      },
      {
        title: 'Lay a track',
        text: 'It costs as many cards as it has spaces, in its colour, and an engine goes with any colour. On your turn, an orange line shows what you can pay for. One to five spaces give 1, 2, 4, 7 and 10 points.',
        start: TICKETS,
        before: SET_OUT.slice(0, 1),
        then: SET_OUT.slice(1, 2),
      },
      {
        title: 'Make your trips',
        text: 'Only you know your trips. If your tracks link the two cities when the game is over, you get the points. If they don’t, you lose as many. Of three new trips, you keep at least one.',
        start: TICKETS,
        before: IN_BEIJING,
        then: ['5/1 0'],
      },
      {
        title: 'The longest path',
        text: 'Whoever can go the longest way along their own tracks when the game is over gets 10 more points. No track counts twice.',
        start: TICKETS,
        before: IN_TOKYO,
        then: ['19/2 0'],
      },
      {
        title: 'Three engines',
        text: 'When three of the open cards are engines, all five make way for new ones.',
        start: `green engine blue engine yellow${HANDS}`,
        before: SET_OUT,
        then: ['blue 2/engine red white green yellow black', 'white 1/blue'],
      },
      {
        title: 'The last round',
        text: 'Once someone has two pieces of track left, or fewer, everyone gets one more turn. Then all trips are opened, and the most points win.',
        start: TICKETS,
        before: [...IN_TOKYO, '19/2 0', 'green 0/red', 'pile/blue', '31/4 0', 'blue 2/black', 'pile/white'],
        then: ['8/1 0'],
      },
    ],
  },
  village: {
    name: 'Bygden',
    rules: [
      {
        title: 'Three houses a turn',
        text: 'Your card says on which land. After your turn you draw the next one, and nobody else sees it. If that land is full, you get another card.',
        start: `${VILLAGE}/desert/forest`,
        before: [],
        then: ['desert I5 J5 J6/flowers'],
        from: 'H4 K7',
      },
      {
        title: 'Beside your own',
        text: 'Every house has to stand beside one of yours. Only if that land is nowhere beside them can you begin somewhere new.',
        start: `${VILLAGE}/desert/forest`,
        before: ['desert I5 J5 J6/flowers', 'forest E1 F1 G1/canyon'],
        then: ['flowers J4 J3 I3/canyon'],
        from: 'H3 K6',
      },
      {
        title: 'Get help',
        text: 'Build beside a landmark, such as the harbour, and it helps you once every turn after that, before or after your three houses. With some you build one more house, and with others you move one. Each has room for two friends, and only helps while you have a house beside it.',
        start: `${VILLAGE}/grass/forest`,
        before: [],
        then: ['grass D5 D4 E4/flowers', 'forest E1 F1 G1/canyon', 'flowers C6 D6 D7 harbour E4-B6/grass'],
        from: 'B4 E7',
      },
      {
        title: 'What gives points',
        text: 'Three goals, not the same in every game, and 3 points for each castle you have a house beside. Pull down the points above the map to see what they ask for. Once someone has built all 40 houses, the round is played to its end, and the most points win.',
        start: `${VILLAGE}/flowers/forest`,
        before: ['flowers I2 J2 K2/forest', 'forest E1 F1 G1/desert'],
        then: ['forest L2 M2 N1/grass'],
        from: 'H1 N3',
      },
    ],
  },
  chess: {
    name: 'chess',
    example: { title: '', text: '', before: [], then: ['Ng5'], start: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', from: 'f3' },
    pieces: {
      p: piece('One step ahead, or two from where it starts. It takes at an angle.', '4k3/8/8/8/8/3p1p2/4P3/4K3', 'e2'),
      n: piece('Two steps and then one to the side. It jumps over the others.', '4k3/8/8/4P3/3NP3/2P5/8/4K3', 'd4'),
      b: piece('As far as it likes, at an angle.', '4k3/8/8/8/3B4/8/8/4K3', 'd4'),
      r: piece('As far as it likes, straight.', '4k3/8/8/8/3R4/8/8/5K2', 'd4'),
      q: piece('As far as it likes, straight or at an angle.', '6k1/8/8/8/3Q4/8/8/5K2', 'd4'),
      k: piece('One step, any way. Never to where it would be attacked.', '4k3/8/8/8/3K4/8/8/8', 'd4'),
    },
    rules: [
      {
        title: 'Mate wins',
        text: 'Attack the king so that it can’t get away. When yours is attacked, you have to answer that first.',
        before: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6'],
        then: ['Qxf7#'],
      },
      {
        title: 'Castling',
        text: 'The king goes two squares towards a rook, and the rook jumps over it. Neither may have moved, nothing may stand between them, and the king may not start on, cross or reach a square that is attacked.',
        before: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
        then: ['O-O'],
      },
      {
        title: 'En passant',
        text: 'A pawn that just took two steps can be taken as if it took one, but only by a pawn, and only right away.',
        before: ['e4', 'a6', 'e5'],
        then: ['d5', 'exd6'],
      },
      {
        title: 'A new queen',
        text: 'A pawn that gets all the way across becomes a queen, or another piece you choose.',
        start: '4k3/P7/8/8/8/8/5PPP/6K1 w - - 0 1',
        before: [],
        then: ['a8=Q+'],
      },
      {
        title: 'A draw',
        text: 'Nobody wins when someone can’t move but isn’t attacked, when the same board comes back a third time, after fifty quiet moves, or with too few pieces left.',
        start: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1',
        before: [],
        then: ['Qf7'],
      },
    ],
  },
};

/** The game at every moment that a lesson shows. Dice wait a moment for you to see what they allow. */
export function momentsOf(kind: Kind, { start, before, then }: Lesson, players: readonly number[]): Game[] {
  const now = (moves: readonly string[], dice?: readonly number[]): Game => ({ kind, players, moves, ended: null, ...(start && { start }), ...(dice && { dice }) });
  const moments = [now(before)];
  for (const [index, move] of then.entries()) {
    const played = [...before, ...then.slice(0, index)];
    const dice = kind === 'climb' ? diceOf(move) : [];
    if (dice.length > 0 && !hasFallen(move)) moments.push(now(played, dice));
    moments.push(now([...played, move]));
  }
  return moments;
}
