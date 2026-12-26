import type { ComponentType } from 'react';
import type { Game, Kind } from '../shared/game';
import { ChessBoard, MiniChessBoard } from './ChessBoard';

export interface BoardProps {
  readonly game: Game;
  readonly you: number;
  /** The moment to show, as how many moves had been played. */
  readonly ply: number;
  /** Whether that is an earlier moment than now. */
  readonly past: boolean;
  /** Whether you got there by taking back the move after it. */
  readonly undone: boolean;
  /** Left out when it isn't your move to make. */
  readonly onMove: ((move: string) => void) | undefined;
}

export type MiniBoardProps = Pick<BoardProps, 'game' | 'you'>;

/**
 * What each game looks like, on the table and as a small picture to know it by in a list.
 * On the table, every part that friends can point at has a data-place: a short name for it that they will read, such as e4.
 */
const BOARDS: Readonly<Record<Kind, { readonly Board: ComponentType<BoardProps>; readonly Mini: ComponentType<MiniBoardProps> }>> = {
  chess: { Board: ChessBoard, Mini: MiniChessBoard },
};

export function Board(props: BoardProps) {
  const { Board } = BOARDS[props.game.kind];
  return <Board {...props} />;
}

export function MiniBoard(props: MiniBoardProps) {
  const { Mini } = BOARDS[props.game.kind];
  return <Mini {...props} />;
}
