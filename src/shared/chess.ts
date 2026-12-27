import type { Color, PieceSymbol } from 'chess.js';
import { Chess } from 'chess.js';
import type { Rules } from './game';

const ENDINGS = {
  checkmate: 'by checkmate',
  stalemate: 'by stalemate',
  repetition: 'by repetition',
  'fifty moves': 'after fifty quiet moves',
  'too few pieces': 'with too few pieces left',
} as const;

/** White is the first player. Moves are in standard notation, such as Nf3. */
export const chess: Rules = {
  title: 'Chess',
  pitch: 'For two.',
  seats: [2, 2],
  turnIsRound: false,
  playerOf: ({ players }, move) => players[move % 2]!,
  roundOf: (_, move) => Math.floor(move / 2) + 1,
  play({ moves, start }, member, move) {
    const position = positionAfter(moves, start);
    try {
      const san = moveIn(position, move);
      const how = endingOf(position);
      return { moves: [...moves, san], ended: how && { how, winner: how === 'checkmate' ? member : null } };
    } catch {
      return null;
    }
  },
  tryOut(before, moves) {
    const position = positionAfter(before);
    try {
      return moves.map((move) => moveIn(position, move));
    } catch {
      return null;
    }
  },
  nameOf: (move) => move,
  wordsFor: (move) => (move.startsWith('O-O') ? 'castled' : `played ${move}`),
  remark: ({ moves }) => (moves.at(-1)?.endsWith('+') ? 'Check' : null),
  canWin: ({ moves, players, start }, member) => positionAfter(moves, start).board().flat().some((piece) => piece && piece.type !== 'k' && players[piece.color === 'w' ? 0 : 1] === member),
  givingUp: 'Resign',
  endings: ENDINGS,
};

export function positionAfter(moves: readonly string[], start?: string): Chess {
  const position = new Chess(start);
  for (const move of moves) position.move(move);
  return position;
}

/** Makes a move and gives its name. chess.js also takes "--", a turn without one, and nobody may do that here. */
function moveIn(position: Chess, move: string): string {
  const { san } = position.move(move);
  if (san === '--') throw new Error('That is no move.');
  return san;
}

/** What a piece counts for. A king is never taken. */
const WORTH: Readonly<Record<PieceSymbol, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const BY_WORTH: readonly PieceSymbol[] = ['p', 'n', 'b', 'r', 'q'];

export interface Captures {
  /** What White and Black have taken, the smallest first. */
  readonly taken: Readonly<Record<Color, readonly PieceSymbol[]>>;
  /** How much more White's pieces on the board are worth than Black's, so a pawn that became a queen counts too. */
  readonly lead: number;
}

export function capturesIn(position: Chess): Captures {
  const captures = position.history({ verbose: true }).filter(({ captured }) => captured !== undefined);
  const takenBy = (side: Color): PieceSymbol[] => BY_WORTH.flatMap((type) => captures.filter(({ color, captured }) => color === side && captured === type).map(() => type));
  const pieces = position.board().flat().filter((piece) => piece !== null);
  const worthOf = (side: Color): number => pieces.reduce((sum, { type, color }) => (color === side ? sum + WORTH[type] : sum), 0);
  return { taken: { w: takenBy('w'), b: takenBy('b') }, lead: worthOf('w') - worthOf('b') };
}

function endingOf(position: Chess): keyof typeof ENDINGS | null {
  if (position.isCheckmate()) return 'checkmate';
  if (position.isStalemate()) return 'stalemate';
  if (position.isInsufficientMaterial()) return 'too few pieces';
  if (position.isThreefoldRepetition()) return 'repetition';
  if (position.isDrawByFiftyMoves()) return 'fifty moves';
  return null;
}
