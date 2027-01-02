import type { ComponentType, ReactNode } from 'react';
import type { Game, Kind } from '../shared/game';
import { aboutPicked, RailsControls } from './Cards';
import { Captured, ChessBoard, MiniChessBoard, questionOf } from './ChessBoard';
import { ClimbControls } from './Dice';
import { aboutTurn, Tally, VillageControls } from './Helpers';
import { aRoundAgo, beatAfter, buzzOf } from './motion';
import { MiniMountain, Mountain, ropeOf } from './Mountain';
import { Safely } from './Safely';
import { useSettings } from './settings';
import type { Beat, Place } from './show';
import type { GroupState } from './state';
import { Countryside, MiniCountryside } from './Village';
import { MiniWorld, paintOf, Travellers, World } from './World';

export interface BoardProps {
  readonly game: Game;
  readonly state: GroupState;
  /** The moment to show, as how many moves had been played. */
  readonly ply: number;
  /** Which part of the last of them to show, counted from 1, with the board as it was right after that. Left out for the whole move. */
  readonly part?: number | undefined;
  /** Whether that is an earlier moment than now. */
  readonly past: boolean;
  /** Whether you got there by taking back the move after it. */
  readonly undone: boolean;
  /** What happens on it right now, starting from that moment. */
  readonly beat: Beat | null;
  /** Goes on to what comes after that. */
  readonly onSkip: () => void;
  /** Left out when it isn't your move to make. */
  readonly onMove: ((move: string) => void) | undefined;
  /** Whether the move you just made is on its way. Then everything stays where it is, and you can't make another. */
  readonly sending?: boolean;
  /** You tapped a piece that isn't the one to move. */
  readonly onOther?: (() => void) | undefined;
  /** What a lesson is about: a place to show all possible moves from, or two corners of the part of a map to look at. */
  readonly from?: string | undefined;
  /** Something you tapped to know more about it, in the game's own words. A move you could make is called what it is called there. */
  readonly picked?: string | null;
  readonly onPick?: (what: string | null) => void;
  /** Whether you want to be told in words what you can do. */
  readonly tips?: boolean;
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
  /** What lies along an edge of the board. */
  readonly Edge?: ComponentType<BoardProps>;
  /** What you play with, when that isn't the board itself. */
  readonly Controls?: ComponentType<BoardProps>;
  /** Whether the board is the whole table, and all the rest lies on it. Or else that stands around the board. */
  readonly isTabletop?: boolean;
  /** Its switch in the settings for those who don't need to be told what they can do, if it tells them. */
  readonly tips?: 'railsTips' | 'villageTips';
  /** What stands in the place of whose turn it is while you have picked something, if that needs saying. */
  readonly about?: (props: BoardProps) => ReactNode;
  /** Asks about a move, for those who want to be asked before they make one. */
  readonly questionOf?: (move: string) => string;
  /** The colour each player has in it, if they get one. */
  readonly colorOf?: (players: readonly number[], member: number) => string | undefined;
  /** For a game that plays out on its board. Without it, the board changes at once. */
  readonly motion?: {
    readonly beatAfter: (game: Game, at: Place, until: Place, behind: boolean) => Beat | null;
    readonly buzzOf: (game: Game, beat: Beat) => number[];
    /** The first move that is worth seeing for someone who was away. */
    readonly catchUpFrom: (game: Game) => number;
  };
}

const LOOKS: Readonly<Record<Kind, Look>> = {
  chess: { Board: ChessBoard, Mini: MiniChessBoard, Edge: Captured, questionOf },
  climb: { Board: Mountain, Mini: MiniMountain, Controls: ClimbControls, colorOf: ropeOf, motion: { beatAfter, buzzOf, catchUpFrom: aRoundAgo } },
  rails: { Board: World, Mini: MiniWorld, Edge: Travellers, Controls: RailsControls, tips: 'railsTips', about: aboutPicked, colorOf: paintOf },
  village: { Board: Countryside, Mini: MiniCountryside, Edge: Tally, Controls: VillageControls, isTabletop: true, tips: 'villageTips', about: aboutTurn, colorOf: paintOf },
};

export function Board(props: BoardProps) {
  const { Board } = LOOKS[props.game.kind];
  return <Board {...props} />;
}

export function Edge(props: BoardProps) {
  const { Edge } = LOOKS[props.game.kind];
  return Edge ? <Edge {...props} /> : null;
}

export function Controls(props: BoardProps) {
  const { Controls } = LOOKS[props.game.kind];
  return Controls ? <Controls {...props} /> : null;
}

export function MiniBoard(props: MiniBoardProps) {
  const { Mini } = LOOKS[props.game.kind];
  return <Safely on={props.game} what="A small board in the list couldn't be shown" instead={() => <span className="mini-board" />}><Mini {...props} /></Safely>;
}

export const isTabletop = (kind: Kind): boolean => LOOKS[kind].isTabletop ?? false;

export const beatIn = (game: Game, at: Place, until: Place, behind: boolean): Beat | null => LOOKS[game.kind].motion?.beatAfter(game, at, until, behind) ?? null;
export const buzzIn = (game: Game, beat: Beat): number[] => LOOKS[game.kind].motion?.buzzOf(game, beat) ?? [];
export const catchUpFrom = (game: Game): number => LOOKS[game.kind].motion?.catchUpFrom(game) ?? game.moves.length;

/** Whether a game may tell you in words what you can do. Those who know can turn that off. */
export function useTips(kind: Kind): boolean {
  const [chosen, { tips }] = [useSettings(), LOOKS[kind]];
  return tips === undefined || chosen[tips];
}
export const aboutPick = (props: BoardProps): ReactNode => LOOKS[props.game.kind].about?.(props) ?? null;
export const questionIn = (game: Game, move: string): string | undefined => LOOKS[game.kind].questionOf?.(move);

/** The colour someone has in a game, if the game gives them one. */
export const colorIn = (game: Game | null, member: number): string | undefined => (game ? LOOKS[game.kind].colorOf?.(game.players, member) : undefined);
