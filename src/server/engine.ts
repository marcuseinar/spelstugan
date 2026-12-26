import { positionAfter } from '../shared/chess';

/**
 * A small chess player that costs nothing to run. It looks three moves ahead, then follows
 * captures. Beyond the first move it ignores castling and en passant, which it rarely misses.
 */
const [PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING] = [1, 2, 3, 4, 5, 6] as const;
const WORTH = [0, 100, 320, 330, 500, 900, 0];
const KIND = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING } as const;

const DEPTH = 3;
const LONGEST_EXCHANGE = -6;
const WIN = 100_000;
/** Moves this close in value are equally good, so games don't repeat themselves. */
const WHIM = 12;

const STRAIGHT = [1, -1, 16, -16];
const DIAGONAL = [15, -15, 17, -17];
const ALL = [...STRAIGHT, ...DIAGONAL];
const STEPS = [[], [], [14, -14, 18, -18, 31, -31, 33, -33], DIAGONAL, STRAIGHT, ALL, ALL];

/** 16 × 8, so that stepping off the board always sets a bit in 0x88. White is positive, black negative. */
type Board = Int8Array;
type Side = 1 | -1;

const squareOf = (name: string): number => (8 - Number(name[1])) * 16 + name.charCodeAt(0) - 97;

export function chooseMove(moves: readonly string[], random: () => number = Math.random): string {
  const position = positionAfter(moves);
  const side: Side = position.turn() === 'w' ? 1 : -1;
  const board: Board = new Int8Array(128);
  for (const piece of position.board().flat()) {
    if (piece) board[squareOf(piece.square)] = KIND[piece.type] * (piece.color === 'w' ? 1 : -1);
  }

  let best = { move: '', score: -Infinity, rating: -Infinity };
  for (const { san, from, to, promotion, flags } of position.moves({ verbose: true })) {
    position.move(san);
    const mate = position.isCheckmate();
    const draw = !mate && position.isDraw();
    position.undo();
    if (mate) return san;

    let score = 0;
    if (!draw) {
      const next = board.slice();
      next[squareOf(to)] = promotion ? KIND[promotion] * side : next[squareOf(from)]!;
      next[squareOf(from)] = 0;
      if (flags.includes('e')) next[squareOf(to[0]! + from[1]!)] = 0;
      if (flags.includes('k')) moveRook(next, `h${from[1]}`, `f${from[1]}`);
      if (flags.includes('q')) moveRook(next, `a${from[1]}`, `d${from[1]}`);
      score = -search(next, -side as Side, DEPTH - 1, -WIN * 2, WHIM - Math.max(best.score, -WIN * 2));
      if (flags.includes('k') || flags.includes('q')) score += 40;
    }
    const rating = score + random() * WHIM;
    if (rating > best.rating) best = { move: san, score: Math.max(score, best.score), rating };
  }
  return best.move;
}

function moveRook(board: Board, from: string, to: string): void {
  board[squareOf(to)] = board[squareOf(from)]!;
  board[squareOf(from)] = 0;
}

/** How good the position is for the side to move. Losing the king counts as losing the game. */
function search(board: Board, side: Side, depth: number, alpha: number, beta: number): number {
  let best = -WIN * 2;
  if (depth <= 0) {
    best = side * evaluate(board);
    if (best >= beta || depth === LONGEST_EXCHANGE) return best;
    alpha = Math.max(alpha, best);
  }
  for (const move of movesOf(board, side, depth <= 0)) {
    const from = move >> 8;
    const to = move & 0xff;
    const taken = board[to]!;
    if (Math.abs(taken) === KING) return WIN + depth;

    const piece = board[from]!;
    const promotes = Math.abs(piece) === PAWN && (to >> 4 === 0 || to >> 4 === 7);
    board[to] = promotes ? QUEEN * side : piece;
    board[from] = 0;
    const score = -search(board, -side as Side, depth - 1, -beta, -alpha);
    board[from] = piece;
    board[to] = taken;

    if (score > best) best = score;
    if (best >= beta) return best;
    alpha = Math.max(alpha, best);
  }
  return best === -WIN * 2 ? 0 : best;
}

/** Every move, legal or not, with the most valuable captures first. */
function movesOf(board: Board, side: Side, capturesOnly: boolean): number[] {
  const captures: number[] = [];
  const quiet: number[] = [];
  for (let from = 0; from < 128; from += 1) {
    if (from & 0x88) from += 8;
    const kind = (board[from] ?? 0) * side;
    if (kind <= 0) continue;

    if (kind === PAWN) {
      const ahead = from - 16 * side;
      for (const to of [ahead - 1, ahead + 1]) {
        if (!(to & 0x88) && board[to]! * side < 0) captures.push((from << 8) | to);
      }
      if (!(ahead & 0x88) && board[ahead] === 0) {
        quiet.push((from << 8) | ahead);
        const further = ahead - 16 * side;
        if (from >> 4 === (side === 1 ? 6 : 1) && board[further] === 0) quiet.push((from << 8) | further);
      }
      continue;
    }

    const slides = kind === BISHOP || kind === ROOK || kind === QUEEN;
    for (const step of STEPS[kind]!) {
      for (let to = from + step; !(to & 0x88); to += step) {
        const met = board[to]! * side;
        if (met < 0) captures.push((from << 8) | to);
        else if (met === 0) quiet.push((from << 8) | to);
        if (met !== 0 || !slides) break;
      }
    }
  }
  const taken = (move: number): number => {
    const kind = Math.abs(board[move & 0xff]!);
    return (kind === KING ? WIN : WORTH[kind]! * 10) - Math.abs(board[move >> 8]!);
  };
  captures.sort((a, b) => taken(b) - taken(a));
  return capturesOnly ? captures : captures.concat(quiet);
}

/** What the pieces are worth, and a little for standing well. Positive is good for white. */
function evaluate(board: Board): number {
  let score = 0;
  let strength = 0;
  const kings: [number, number][] = [];
  for (let square = 0; square < 128; square += 1) {
    if (square & 0x88) square += 8;
    const piece = board[square] ?? 0;
    if (piece === 0) continue;
    const side = Math.sign(piece);
    const kind = Math.abs(piece);
    const row = square >> 4;
    const central = 3.5 - Math.max(Math.abs((square & 7) - 3.5), Math.abs(row - 3.5));
    if (kind === KING) {
      kings.push([side, central]);
      continue;
    }
    if (kind !== PAWN) strength += WORTH[kind]!;
    const placed = kind === PAWN ? (side === 1 ? 6 - row : row - 1) * 6 + central * 6 : kind === ROOK ? 0 : central * (kind === QUEEN ? 2 : 11);
    score += side * (WORTH[kind]! + placed);
  }
  // Kings hide while there are many pieces left, and walk out to help once there are few.
  for (const [side, central] of kings) score += side * central * (strength > 2600 ? -14 : 12);
  return score;
}
