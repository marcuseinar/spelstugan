import { chess } from './chess';

export type Kind = 'chess';

/** A game between members, whichever it is. Playing its moves again gives the board at any moment. */
export interface Game {
  readonly kind: Kind;
  /** Member numbers. Whoever begins comes first. */
  readonly players: readonly number[];
  readonly moves: readonly string[];
  /** No winner means a draw. */
  readonly ended: Ended | null;
  /** When something last happened in it. Missing in games from before this was kept. */
  readonly at?: number;
}

export interface Ended {
  /** One of the endings the game has, or one that every game has. */
  readonly how: string;
  readonly winner: number | null;
}

/** What each game decides for itself. Moves are counted from 0. */
export interface Rules {
  readonly playerOf: (game: Game, move: number) => number;
  /** The number a move has in the log. Moves that belong together share one. */
  readonly roundOf: (game: Game, move: number) => number;
  /** The move by its proper name, and how it ends the game if it does. Null if it isn't allowed. */
  readonly play: (game: Game, member: number, move: string) => { readonly move: string; readonly ended: Ended | null } | null;
  /** What happened, after a name: "played Nf3". */
  readonly wordsFor: (move: string) => string;
  /** Something the players shouldn't miss right now, such as a check. */
  readonly warning: (game: Game) => string | null;
  /** How it can end, after "Bo won" or "Draw". */
  readonly endings: Readonly<Record<string, string>>;
}

const RULES: Readonly<Record<Kind, Rules>> = { chess };
const ENDINGS: Readonly<Record<string, string>> = { resigned: 'by resignation', left: 'because the other player left' };

export const newGame = (kind: Kind, players: readonly number[]): Game => ({ kind, players, moves: [], ended: null });

export const isPlayer = (game: Game, member: number): boolean => game.players.includes(member);
export const opponentsOf = (game: Game, member: number): number[] => game.players.filter((player) => player !== member);
export const playerOf = (game: Game, move: number): number => RULES[game.kind].playerOf(game, move);
export const roundOf = (game: Game, move: number): number => RULES[game.kind].roundOf(game, move);
export const wordsFor = (game: Game, move: number): string => RULES[game.kind].wordsFor(game.moves[move]!);
export const warningIn = (game: Game): string | null => RULES[game.kind].warning(game);

/** Whose turn it is, or null when the game is over. */
export function turnOf(game: Game): number | null {
  return game.ended ? null : playerOf(game, game.moves.length);
}

/** The game after this move, or null if it isn't allowed. */
export function play(game: Game, member: number, move: string): Game | null {
  if (turnOf(game) !== member) return null;
  const played = RULES[game.kind].play(game, member, move);
  return played && { ...game, moves: [...game.moves, played.move], ended: played.ended };
}

/** The game after one of its two players gives up, or null if they can't. */
export function giveUp(game: Game, member: number, how: 'resigned' | 'left'): Game | null {
  if (game.ended || !isPlayer(game, member)) return null;
  return { ...game, ended: { how, winner: opponentsOf(game, member)[0]! } };
}

/** "by checkmate" */
export const howItEnded = ({ kind }: Game, { how }: Ended): string => RULES[kind].endings[how] ?? ENDINGS[how] ?? '';
