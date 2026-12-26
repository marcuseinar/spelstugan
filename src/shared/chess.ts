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
  play({ moves }, member, move) {
    const position = positionAfter(moves);
    try {
      const { san } = position.move(move);
      const how = endingOf(position);
      return { moves: [...moves, san], ended: how && { how, winner: how === 'checkmate' ? member : null } };
    } catch {
      return null;
    }
  },
  nameOf: (move) => move,
  wordsFor: (move) => (move.startsWith('O-O') ? 'castled' : `played ${move}`),
  remark: ({ moves }) => (moves.at(-1)?.endsWith('+') ? 'Check' : null),
  givingUp: 'Resign',
  endings: ENDINGS,
};

export function positionAfter(moves: readonly string[]): Chess {
  const position = new Chess();
  for (const move of moves) position.move(move);
  return position;
}

function endingOf(position: Chess): keyof typeof ENDINGS | null {
  if (position.isCheckmate()) return 'checkmate';
  if (position.isStalemate()) return 'stalemate';
  if (position.isInsufficientMaterial()) return 'too few pieces';
  if (position.isThreefoldRepetition()) return 'repetition';
  if (position.isDrawByFiftyMoves()) return 'fifty moves';
  return null;
}
