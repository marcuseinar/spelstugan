import type { Move, PieceSymbol, Square } from 'chess.js';
import { useMemo, useState } from 'react';
import { positionAfter } from '../shared/chess';
import type { Game } from '../shared/game';
import type { BoardProps, MiniBoardProps } from './Board';

const DRAWN: Readonly<Record<PieceSymbol, string>> = {
  p: 'M12 5a3 3 0 0 1 1.8 5.4c1.4 2 1.9 4 2.1 6.1H8.1c.2-2.1.7-4.1 2.1-6.1A3 3 0 0 1 12 5ZM7 17.5h10V20H7Z',
  r: 'M7 4h2.4v2h1.4V4h2.4v2h1.4V4H17v4.5l-1.6 1.5v6.5H8.6V10L7 8.5ZM6.5 17.5h11V20h-11Z',
  n: 'M8 16.5c0-3.4 3-4.3 3-6.3-1.2.9-2.6 1.6-3.9 1.7L5.8 9.8l3.5-4.2.2-2.1 2.2 1.4c3.8.2 5.8 3.2 5.8 7 0 1.7-.3 3.2-.7 4.6ZM6.5 17.5h11V20h-11Z',
  b: 'M12 3a1.4 1.4 0 0 1 1 2.4c2 1.4 3.2 3.6 3.2 5.6 0 1.9-.9 3.1-2 3.9l.6 1.6H9.2l.6-1.6c-1.1-.8-2-2-2-3.9 0-2 1.2-4.2 3.2-5.6A1.4 1.4 0 0 1 12 3ZM6.5 17.5h11V20h-11Z',
  q: 'M4.5 6.5l3.2 4.5L9 5l3 5.5L15 5l1.3 6 3.2-4.5-2 10h-11ZM6.5 17.5h11V20h-11Z',
  k: 'M11 2.5h2v1.8h1.8v2H13v1.6c2.6-.8 5.5.4 5.5 3.3 0 2-1.4 3.7-2.2 5.3H7.7c-.8-1.6-2.2-3.3-2.2-5.3 0-2.9 2.9-4.1 5.5-3.3V6.3H9.2v-2H11ZM6.5 17.5h11V20h-11Z',
};
const NAMES: Readonly<Record<PieceSymbol, string>> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Black sees the board from the other side. */
const isFlipped = ({ players }: Game, you: number): boolean => players[1] === you;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const SQUARES = [8, 7, 6, 5, 4, 3, 2, 1].flatMap((rank) => FILES.map((file) => `${file}${rank}` as Square));

type From = { readonly right: number; readonly down: number };

function Piece({ type, white, from }: { type: PieceSymbol; white: boolean; from?: From | undefined }) {
  const slide = from && ({ '--right': from.right, '--down': from.down } as React.CSSProperties);
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`piece${white ? ' white' : ''}${from ? ' slides' : ''}`} style={slide}>
      <path d={DRAWN[type]} />
    </svg>
  );
}

/** How far each piece in a move came, in squares, or has to go back when it is undone. Castling moves two. */
function comingFrom(move: Move | undefined, undone: boolean, flipped: boolean): ReadonlyMap<string, From> {
  if (!move) return new Map();
  const rank = move.from[1];
  const moved: string[][] = [[move.from, move.to]];
  if (move.isKingsideCastle()) moved.push([`h${rank}`, `f${rank}`]);
  if (move.isQueensideCastle()) moved.push([`a${rank}`, `d${rank}`]);
  const way = flipped ? -1 : 1;
  return new Map(moved.map((squares) => (undone ? squares.toReversed() : squares)).map(([from, to]) => [to!, { right: way * (from!.charCodeAt(0) - to!.charCodeAt(0)), down: way * (Number(to![1]) - Number(from![1])) }]));
}

export function MiniChessBoard({ game, you }: MiniBoardProps) {
  const { moves } = game;
  const flipped = isFlipped(game, you);
  const { pieces, last } = useMemo(() => {
    const [position, move] = [positionAfter(moves.slice(0, -1)), moves.at(-1)];
    const last = move === undefined ? null : position.move(move);
    return { last, pieces: position.board().flat().filter((piece) => piece !== null) };
  }, [moves]);
  const place = (square: Square): string => {
    const [right, down] = [square.charCodeAt(0) - 97, 8 - Number(square[1])];
    return `translate(${24 * (flipped ? 7 - right : right)} ${24 * (flipped ? 7 - down : down)})`;
  };
  return (
    <svg className="mini-board" aria-hidden="true" viewBox="0 0 192 192">
      <path className="light" d="M0 0h192v192H0Z" />
      <path className="dark" d={DARK} />
      {last && [last.from, last.to].map((square) => <path key={square} className="last" transform={place(square)} d="M0 0h24v24H0Z" />)}
      {pieces.map(({ square, type, color }) => <path key={square} className={color === 'w' ? 'white' : 'black'} transform={place(square)} d={DRAWN[type]} />)}
    </svg>
  );
}
const DARK = SQUARES.map((_, index) => [index % 8, Math.floor(index / 8)] as const)
  .filter(([right, down]) => (right + down) % 2 === 1)
  .map(([right, down]) => `M${right * 24} ${down * 24}h24v24h-24Z`)
  .join('');

export function ChessBoard({ game, state: { you }, ply, past, undone: tookBack, onMove }: BoardProps) {
  const flipped = isFlipped(game, you);
  const position = useMemo(() => positionAfter(game.moves.slice(0, ply)), [game.moves, ply]);
  const undone = useMemo(() => (tookBack ? positionAfter(game.moves.slice(0, ply + 1)).history({ verbose: true }).at(-1) : undefined), [game.moves, ply, tookBack]);
  const [chosen, setPicked] = useState<Square | null>(null);
  const [promoting, setPromoting] = useState<Square | null>(null);
  const picked = onMove ? chosen : null; // What you picked waits while you look back.
  const turn = position.turn();
  const moves = picked ? position.moves({ square: picked, verbose: true }) : [];
  const played = useMemo(() => position.history({ verbose: true }), [position]);
  const last = played.at(-1);
  const moved = useMemo(() => comingFrom(undone ?? last, undone !== undefined, flipped), [undone, last, flipped]);

  const clear = (): void => {
    setPicked(null);
    setPromoting(null);
  };
  const tap = (square: Square): void => {
    const [move, ...alternatives] = moves.filter(({ to }) => to === square);
    if (!move) {
      setPromoting(null);
      setPicked(square !== picked && position.get(square)?.color === turn ? square : null);
    } else if (alternatives.length > 0) {
      setPromoting(square);
    } else {
      clear();
      onMove?.(move.san);
    }
  };

  return (
    <div className={past ? 'board past' : 'board'} role="group" aria-label={past ? 'Chess board, earlier in the game' : 'Chess board'}>
      {(flipped ? SQUARES.toReversed() : SQUARES).map((square) => {
        const piece = position.get(square);
        const dark = (square.charCodeAt(0) + Number(square[1])) % 2 === 0;
        const target = moves.some(({ to }) => to === square);
        const checked = piece?.type === 'k' && piece.color === turn && position.inCheck();
        const className = ['square', dark && 'dark', (square === last?.from || square === last?.to) && 'last', square === picked && 'picked', target && 'target', checked && 'checked'];
        const label = [square, piece && `${piece.color === 'w' ? 'white' : 'black'} ${NAMES[piece.type]}`, checked && 'in check', target && 'can move here'];
        return (
          <button
            key={square}
            type="button"
            className={className.filter(Boolean).join(' ')}
            data-place={square}
            aria-label={label.filter(Boolean).join(', ')}
            aria-pressed={square === picked}
            disabled={!onMove}
            onClick={() => tap(square)}
          >
            {piece && <Piece key={moved.has(square) ? `${played.length}${undone ? ' undone' : ''}` : ''} type={piece.type} white={piece.color === 'w'} from={moved.get(square)} />}
          </button>
        );
      })}
      {onMove && promoting && (
        <div className="promotion" role="group" aria-label="Turn the pawn into">
          {moves.filter(({ to }) => to === promoting).map(({ san, promotion }) => (
            <button
              key={san}
              type="button"
              aria-label={NAMES[promotion!]}
              onClick={() => {
                clear();
                onMove(san);
              }}
            >
              <Piece type={promotion!} white={turn === 'w'} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
