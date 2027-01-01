import type { Color, Move, PieceSymbol, Square } from 'chess.js';
import { useMemo, useState } from 'react';
import { capturesIn, positionAfter } from '../shared/chess';
import type { Game } from '../shared/game';
import type { BoardProps, MiniBoardProps } from './Board';
import { PIECE_SIZE, SETS } from './pieces';
import { useSettings } from './settings';
import { nameFor } from './state';

export type PieceName = PieceSymbol;
export const NAMES: Readonly<Record<PieceSymbol, string>> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Black sees the board from the other side. */
const isFlipped = ({ players }: Game, you: number): boolean => players[1] === you;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const SQUARES = [8, 7, 6, 5, 4, 3, 2, 1].flatMap((rank) => FILES.map((file) => `${file}${rank}` as Square));

type From = { readonly right: number; readonly down: number };

/** The piece you picked on the board as it was after so many moves, and where it goes if it has to become another one there. */
interface Picked {
  readonly ply: number;
  readonly square: Square;
  readonly to?: Square;
}

function Piece({ type, color, from }: { type: PieceSymbol; color: Color; from?: From | undefined }) {
  const { pieces } = useSettings();
  const slide = from && ({ '--right': from.right, '--down': from.down } as React.CSSProperties);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${PIECE_SIZE} ${PIECE_SIZE}`} className={from ? 'piece slides' : 'piece'} style={slide}>
      {SETS[pieces][color][type]}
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

/** Asks about a move in words: "Knight to f3?" */
export function questionOf(san: string): string {
  const [, piece, takes, to, promotion] = /^([NBRQK]?)[a-h]?[1-8]?(x?)([a-h][1-8])=?([NBRQ]?)/.exec(san) ?? [];
  if (!to) return 'Castle?';
  const nameOf = (letter: string | undefined): string => NAMES[(letter?.toLowerCase() || 'p') as PieceSymbol];
  if (promotion) return `New ${nameOf(promotion)} on ${to}?`;
  const name = nameOf(piece);
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${takes ? 'takes' : 'to'} ${to}?`;
}

export const PieceButton = ({ type, pressed, onClick }: { type: PieceName; pressed: boolean; onClick: () => void }) => (
  <button type="button" aria-label={NAMES[type]} aria-pressed={pressed} onClick={onClick}><Piece type={type} color="w" /></button>
);

export function MiniChessBoard({ game, you }: MiniBoardProps) {
  const { moves } = game;
  const settings = useSettings();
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
    <svg className="mini-board" data-board={settings.board} aria-hidden="true" viewBox="0 0 192 192">
      <path className="light" d="M0 0h192v192H0Z" />
      <path className="dark" d={DARK} />
      {last && [last.from, last.to].map((square) => <path key={square} className="last" transform={place(square)} d="M0 0h24v24H0Z" />)}
      {pieces.map(({ square, type, color }) => <g key={square} transform={`${place(square)} scale(${24 / PIECE_SIZE})`}>{SETS[settings.pieces][color][type]}</g>)}
    </svg>
  );
}
const DARK = SQUARES.map((_, index) => [index % 8, Math.floor(index / 8)] as const)
  .filter(([right, down]) => (right + down) % 2 === 1)
  .map(([right, down]) => `M${right * 24} ${down * 24}h24v24h-24Z`)
  .join('');

/** What each side has taken, along the edge of the board: whoever sits below on the left, the other on the right. */
export function Captured({ game, state, ply, past }: BoardProps) {
  const { board, pieces } = useSettings();
  const { taken, lead } = useMemo(() => capturesIn(positionAfter(game.moves.slice(0, ply))), [game.moves, ply]);
  // It stays while you look back to before the first capture, or the arrows below would move under your finger.
  if (!game.moves.some((move) => move.includes('x'))) return null;
  const sides = [{ player: game.players[0]!, types: taken.w, color: 'b', ahead: lead }, { player: game.players[1]!, types: taken.b, color: 'w', ahead: -lead }] as const;
  return (
    <div className={past ? 'captured past' : 'captured'} data-board={board}>
      {(isFlipped(game, state.you) ? sides.toReversed() : sides).map(({ player, types, color, ahead }) => (
        <span key={player} role="img" aria-label={`${nameFor(state, player)} took ${inWords(types)}${ahead > 0 ? `, and leads by ${ahead}` : ''}`}>
          {types.map((type, index) => (
            <svg key={index} viewBox={`0 0 ${PIECE_SIZE} ${PIECE_SIZE}`} className={type === types[index + 1] ? 'close' : undefined}>
              {SETS[pieces][color][type]}
            </svg>
          ))}
          {ahead > 0 && <b>+{ahead}</b>}
        </span>
      ))}
    </div>
  );
}

function inWords(types: readonly PieceSymbol[]): string {
  const kinds = [...new Set(types)].map((type) => [NAMES[type], types.filter((other) => other === type).length] as const);
  return kinds.length === 0 ? 'nothing' : kinds.map(([name, count]) => (count === 1 ? `a ${name}` : `${count} ${name}s`)).join(', ');
}

export function ChessBoard({ game, state: { you }, ply, past, undone: tookBack, onMove, onOther, from }: BoardProps) {
  const { board, dots } = useSettings();
  const flipped = isFlipped(game, you);
  const position = useMemo(() => positionAfter(game.moves.slice(0, ply), game.start), [game.moves, ply]);
  const undone = useMemo(() => (tookBack ? positionAfter(game.moves.slice(0, ply + 1), game.start).history({ verbose: true }).at(-1) : undefined), [game.moves, ply, tookBack]);
  const [pick, setPick] = useState<Picked | null>(null);
  const chosen = onMove && pick?.ply === ply ? pick : null; // It waits while you look back, and is over when a friend plays while you try their moves.
  const picked = (from as Square | undefined) ?? chosen?.square ?? null;
  const turn = position.turn();
  const moves = picked ? position.moves({ square: picked, verbose: true }) : [];
  const played = useMemo(() => position.history({ verbose: true }), [position]);
  const last = played.at(-1);
  const moved = useMemo(() => comingFrom(undone ?? last, undone !== undefined, flipped), [undone, last, flipped]);

  const tap = (square: Square): void => {
    const [move, ...alternatives] = moves.filter(({ to }) => to === square);
    if (!move) {
      const color = position.get(square)?.color;
      setPick(square !== picked && color === turn ? { ply, square } : null);
      if (!picked && color && color !== turn) onOther?.();
    } else if (alternatives.length > 0) {
      setPick({ ply, square: move.from, to: square });
    } else {
      setPick(null);
      onMove?.(move.san);
    }
  };

  return (
    <div className={past ? 'board past' : 'board'} data-board={board} role="group" aria-label={past ? 'Chess board, earlier in the game' : 'Chess board'}>
      {(flipped ? SQUARES.toReversed() : SQUARES).map((square, index) => {
        const piece = position.get(square);
        const dark = (square.charCodeAt(0) + Number(square[1])) % 2 === 0;
        const target = moves.some(({ to }) => to === square);
        const checked = piece?.type === 'k' && piece.color === turn && position.inCheck();
        const className = ['square', dark && 'dark', (square === last?.from || square === last?.to) && 'last', square === picked && 'picked', target && dots && 'target', checked && 'checked'];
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
            {index % 8 === 0 && <span className="rank" aria-hidden="true">{square[1]}</span>}
            {index >= 56 && <span className="file" aria-hidden="true">{square[0]}</span>}
            {piece && <Piece key={moved.has(square) ? `${played.length}${undone ? ' undone' : ''}` : ''} type={piece.type} color={piece.color} from={moved.get(square)} />}
          </button>
        );
      })}
      {chosen?.to && (
        <div className="promotion" role="group" aria-label="Turn the pawn into">
          {moves.filter(({ to }) => to === chosen.to).map(({ san, promotion }) => (
            <button
              key={san}
              type="button"
              aria-label={NAMES[promotion!]}
              onClick={() => {
                setPick(null);
                onMove?.(san);
              }}
            >
              <Piece type={promotion!} color={turn} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
