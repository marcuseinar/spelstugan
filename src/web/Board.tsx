import type { ComponentType } from 'react';
import type { Game, Kind } from '../shared/game';
import { ChessBoard, MiniChessBoard } from './ChessBoard';
import { ClimbControls, MiniMountain, Mountain, ropeOf } from './Mountain';
import type { GroupState } from './state';

export interface BoardProps {
  readonly game: Game;
  readonly state: GroupState;
  /** The moment to show, as how many moves had been played. */
  readonly ply: number;
  /** Whether that is an earlier moment than now. */
  readonly past: boolean;
  /** Whether you got there by taking back the move after it. */
  readonly undone: boolean;
  /** Left out when it isn't your move to make. */
  readonly onMove: ((move: string) => void) | undefined;
}

export interface MiniBoardProps {
  readonly game: Game;
  readonly you: number;
}

/** What a game looks like on the table. Every part of its board that friends can point at has a data-place: a short name for it that they will read, such as e4. */
interface Look {
  readonly Board: ComponentType<BoardProps>;
  /** A small picture, to know a game by in a list. */
  readonly Mini: ComponentType<MiniBoardProps>;
  /** What you play with, when that isn't the board itself. */
  readonly Controls?: ComponentType<BoardProps>;
  /** The colour each player has in it, if they get one. */
  readonly colorOf?: (players: readonly number[], member: number) => string | undefined;
}

const LOOKS: Readonly<Record<Kind, Look>> = {
  chess: { Board: ChessBoard, Mini: MiniChessBoard },
  climb: { Board: Mountain, Mini: MiniMountain, Controls: ClimbControls, colorOf: ropeOf },
};

export function Board(props: BoardProps) {
  const { Board } = LOOKS[props.game.kind];
  return <Board {...props} />;
}

export function Controls(props: BoardProps) {
  const { Controls } = LOOKS[props.game.kind];
  return Controls ? <Controls {...props} /> : null;
}

export function MiniBoard(props: MiniBoardProps) {
  const { Mini } = LOOKS[props.game.kind];
  return <Mini {...props} />;
}

/** The colour someone has in a game, if the game gives them one. */
export const colorIn = (game: Game | null, member: number): string | undefined => (game ? LOOKS[game.kind].colorOf?.(game.players, member) : undefined);
