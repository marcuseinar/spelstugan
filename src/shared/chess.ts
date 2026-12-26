import { Chess } from 'chess.js';

export type Ending = 'checkmate' | 'stalemate' | 'repetition' | 'fifty moves' | 'too few pieces' | 'resigned' | 'left';

export interface Game {
  /** Member numbers. */
  readonly white: number;
  readonly black: number;
  /** In standard notation, such as Nf3. */
  readonly moves: readonly string[];
  /** No winner means a draw. */
  readonly ended: { readonly how: Ending; readonly winner: number | null } | null;
  /** When something last happened in it. Missing in games from before this was kept. */
  readonly at?: number;
}

export const newGame = (white: number, black: number): Game => ({ white, black, moves: [], ended: null });

export const isPlayer = (game: Game, member: number): boolean => game.white === member || game.black === member;
export const opponentOf = (game: Game, member: number): number => (game.white === member ? game.black : game.white);

/** Whose turn it is, or null when the game is over. */
export function turnOf(game: Game): number | null {
  return game.ended ? null : playerOf(game, game.moves.length);
}

/** Who plays this move, counted from 0. */
export const playerOf = (game: Game, move: number): number => (move % 2 === 0 ? game.white : game.black);

/** The number a move has in the log. White and Black share one. */
export const roundOf = (move: number): number => Math.floor(move / 2) + 1;

export function positionAfter(moves: readonly string[]): Chess {
  const position = new Chess();
  for (const move of moves) position.move(move);
  return position;
}

/** The game after this move, or null if it isn't allowed. */
export function play(game: Game, member: number, move: string): Game | null {
  if (turnOf(game) !== member) return null;
  const position = positionAfter(game.moves);
  try {
    const { san } = position.move(move);
    const how = endingOf(position);
    return { ...game, moves: [...game.moves, san], ended: how && { how, winner: how === 'checkmate' ? member : null } };
  } catch {
    return null;
  }
}

/** The game after someone gives up, or null if they can't. */
export function giveUp(game: Game, member: number, how: 'resigned' | 'left'): Game | null {
  if (game.ended || !isPlayer(game, member)) return null;
  return { ...game, ended: { how, winner: opponentOf(game, member) } };
}

function endingOf(position: Chess): Ending | null {
  if (position.isCheckmate()) return 'checkmate';
  if (position.isStalemate()) return 'stalemate';
  if (position.isInsufficientMaterial()) return 'too few pieces';
  if (position.isThreefoldRepetition()) return 'repetition';
  if (position.isDrawByFiftyMoves()) return 'fifty moves';
  return null;
}

/** "played Nf3", or "castled". */
export const wordsFor = (move: string): string => (move.startsWith('O-O') ? 'castled' : `played ${move}`);
