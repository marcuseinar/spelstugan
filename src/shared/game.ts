import { chess } from './chess';
import { climb } from './climb';
import { rails } from './rails';
import type { Time } from './time';
import { village } from './village';

export type Kind = 'chess' | 'climb' | 'rails' | 'village';

/** A game between members, whichever it is. Playing its moves again gives the board at any moment. */
export interface Game {
  readonly kind: Kind;
  /** Member numbers. Whoever begins comes first. */
  readonly players: readonly number[];
  /** Those who gave up while the others play on, and how many moves had been played by then. */
  readonly out?: readonly { readonly player: number; readonly ply: number }[];
  readonly moves: readonly string[];
  /** What was dealt, in a game with cards. In others, a board it began from that isn't the usual one, which is only for showing how to play. */
  readonly start?: string;
  /** Thrown, and waiting for the player to use them. */
  readonly dice?: readonly number[] | undefined;
  /** No winner means a draw. */
  readonly ended: Ended | null;
  /** When something last happened in it. Missing in games from before this was kept. */
  readonly at?: number;
  /** How long players may take. Without it, the game waits for as long as they need. */
  readonly time?: Time;
  /** What each player had left when their last turn was over. Whoever isn't here has all of it. */
  readonly left?: Readonly<Record<number, number>>;
  /** From when the time of whoever's turn it is counts. Missing while a clock waits to begin. */
  readonly since?: number;
  /** How many games were played at this table before this one. Missing in the first. */
  readonly round?: number;
  /** The players who want a rematch whenever a game ends at this table. */
  readonly auto?: readonly number[];
  /** Those who want one now that this game is over. */
  readonly wants?: readonly number[];
  /** Once there was a rematch: the channel where the table plays on. This game is then kept in a channel of its own. */
  readonly next?: number;
}

export interface Ended {
  /** One of the endings the game has, or one that every game has. */
  readonly how: string;
  readonly winner: number | null;
}

/** Moves that nobody has played, from a moment in a game: how many moves had been played by then. */
export interface Line {
  readonly ply: number;
  readonly moves: readonly string[];
}

/** A number from 1 up to this many, which is six for a die. */
export type Chance = (sides?: number) => number;

/** One of the things that a move was made of. */
export interface Part {
  /** What it is called in the log. */
  readonly name: string;
  /** What happened, after a name: "used a farm". And then what else came of it: "got an oasis". */
  readonly words: readonly string[];
}

/** What each game decides for itself. Moves are counted from 0. */
export interface Rules {
  readonly title: string;
  /** What it is, for someone about to choose. */
  readonly pitch: string;
  /** The fewest and the most who can play. */
  readonly seats: readonly [number, number];
  /** Whether a round in the log is one player's turn, and not everyone's. */
  readonly turnIsRound: boolean;
  /** What a new game starts with, for `start`, when chance decides that. A server can have landscapes of its own for it. */
  readonly deal?: (players: number, roll: Chance, own?: string) => string;
  /** The game as one member may see it, when it has secrets. Whoever only watches knows none of them. */
  readonly seenBy?: (game: Game, member: number) => Game;
  readonly playerOf: (game: Game, move: number) => number;
  /** The number a move has in the log. Moves that belong together share one. */
  readonly roundOf: (game: Game, move: number) => number;
  /** What a move changes, or null if it isn't allowed. */
  readonly play: (game: Game, member: number, move: string, roll: Chance) => Partial<Pick<Game, 'moves' | 'dice' | 'ended'>> | null;
  /** How it ended, when that isn't up to a single move: the last round is over, whoever played or left last. */
  readonly over?: (game: Game) => Ended | null;
  /** Moves to try after others, as they are written in the log, or null if they aren't allowed. Left out where the dice decide: there is nothing to plan. */
  readonly tryOut?: (before: readonly string[], moves: readonly string[]) => readonly string[] | null;
  /** What a move is called in the log: "Nf3". */
  readonly nameOf: (move: string) => string;
  /** What happened, after a name: "played Nf3". */
  readonly wordsFor: (text: string, game: Game, move: number) => string;
  /** What a move was made of, in the order it was done, in a game where that can be more than one thing. */
  readonly partsOf?: (game: Game, move: number) => readonly Part[];
  /** Something the players shouldn't miss right now, such as a check. */
  readonly remark: (game: Game) => string | null;
  /** Whether someone could still win. If not, it is a draw when the other's time is up. Left out where everyone always can. */
  readonly canWin?: (game: Game, member: number) => boolean;
  /** What whoever's turn it is has left to do, in a game where a turn has several parts. */
  readonly toDo?: (game: Game) => string;
  readonly givingUp: string;
  /** How it can end, after "Bo won" or "Draw". */
  readonly endings: Readonly<Record<string, string>>;
}

export const GAMES: Readonly<Record<Kind, Rules>> = { chess, climb, rails, village };
export const KINDS = Object.keys(GAMES) as Kind[];
const ENDINGS: Readonly<Record<string, string>> = { resigned: 'by resignation', left: 'because the other player left', time: 'by the clock' };

export const chance: Chance = (sides = 6) => Math.floor(Math.random() * sides) + 1;

export function newGame(kind: Kind, players: readonly number[], roll = chance, own?: string): Game {
  const start = GAMES[kind].deal?.(players.length, roll, own);
  return { kind, players, moves: [], ended: null, ...(start && { start }) };
}

/** The game as this member may see it. When it is over, everyone sees everything. */
export const seenBy = (game: Game, member: number): Game => (game.ended ? game : (GAMES[game.kind].seenBy?.(game, member) ?? game));

export const isPlayer = (game: Game, member: number): boolean => game.players.includes(member);
export const opponentsOf = (game: Game, member: number): number[] => game.players.filter((player) => player !== member);
/** The players who haven't given up. */
export const stillIn = ({ players, out = [] }: Game): number[] => players.filter((member) => !out.some(({ player }) => player === member));
export const playerOf = (game: Game, move: number): number => GAMES[game.kind].playerOf(game, move);
export const roundOf = (game: Game, move: number): number => GAMES[game.kind].roundOf(game, move);
export const nameOf = (game: Game, move: number): string => GAMES[game.kind].nameOf(game.moves[move]!);
export const wordsFor = (game: Game, move: number): string => GAMES[game.kind].wordsFor(game.moves[move]!, game, move);
export const partsOf = (game: Game, move: number): readonly Part[] => GAMES[game.kind].partsOf?.(game, move) ?? [{ name: nameOf(game, move), words: [wordsFor(game, move)] }];
/** How many parts the last of so many moves was made of. Before the first move that is none. */
export const partsIn = (game: Game, ply: number): number => (ply > 0 ? partsOf(game, ply - 1).length : 0);

/** The players who want another game when this one is over. It takes all of them. */
export const keenOf = ({ players, auto = [], wants = [] }: Game): number[] => players.filter((player) => auto.includes(player) || wants.includes(player));

/** Whose turn it is, or null when the game is over. */
export function turnOf(game: Game): number | null {
  return game.ended ? null : playerOf(game, game.moves.length);
}

export const canWin = (game: Game, member: number): boolean => GAMES[game.kind].canWin?.(game, member) ?? true;

export const canTry = (game: Game): boolean => GAMES[game.kind].tryOut !== undefined;

/** The game as it would be if those moves had been played, also when it went another way or is over. */
export const withLine = (game: Game, { ply, moves }: Line): Game => ({ ...game, moves: [...game.moves.slice(0, ply), ...moves], ended: null });

/** Whether this version can follow it. After a delivery is undone, there may still be games and moves that only that one knew. */
export function makesSense(game: Game): boolean {
  try {
    turnOf(game);
    return game.kind in GAMES && game.moves.every((move) => typeof move === 'string');
  } catch {
    return false;
  }
}

const settled = (game: Game): Game => (game.ended ? game : { ...game, ended: GAMES[game.kind].over?.(game) ?? null });

/** The game after this move, or null if it isn't allowed. */
export function play(game: Game, member: number, move: string, roll = chance): Game | null {
  if (turnOf(game) !== member) return null;
  const change = GAMES[game.kind].play(game, member, move, roll);
  return change && settled({ ...game, ...change });
}

/** The game after someone gives up, or null if they can't. The last one left wins. */
export function giveUp(game: Game, member: number, how: 'resigned' | 'left' | 'time'): Game | null {
  const playing = stillIn(game);
  if (game.ended || !playing.includes(member)) return null;
  const left = playing.filter((player) => player !== member);
  if (left.length === 1) return { ...game, dice: undefined, ended: { how, winner: how !== 'time' || canWin(game, left[0]!) ? left[0]! : null } };
  const dice = turnOf(game) === member ? undefined : game.dice;
  return settled({ ...game, dice, out: [...(game.out ?? []), { player: member, ply: game.moves.length }] });
}

/** "by checkmate" */
export const howItEnded = ({ kind }: Game, { how }: Ended): string => GAMES[kind].endings[how] ?? ENDINGS[how] ?? '';
