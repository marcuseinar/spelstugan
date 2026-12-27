import type { Game, Line } from '../shared/game';
import { nameOf, play, playerOf, roundOf, withLine } from '../shared/game';

/** A line on your board, and how far into it you are. */
export interface Idea extends Line {
  readonly at: number;
  /** Whose it is, when a friend showed it. As soon as you change it, it's yours. */
  readonly by: number | null;
  /** Whether it plays by itself. */
  readonly plays?: boolean;
  /** Whether it goes with your next message. */
  readonly shared?: boolean;
}

/** What is left of a line, for as long as the game goes that way. */
export function restOf(game: Game, line: Line | null): Line | null {
  if (!line || game.ended || line.ply > game.moves.length) return null;
  const since = game.moves.slice(line.ply);
  if (since.length >= line.moves.length || since.some((move, index) => move !== line.moves[index])) return null;
  return { ply: game.moves.length, moves: line.moves.slice(since.length) };
}

/** Each move with the number it needs: "6…" when a line begins in the middle of a round, and "7." when the next one starts. */
export function numbered(game: Game, line: Line): { number: string; name: string }[] {
  const whole = withLine(game, line);
  return line.moves.map((_, index) => {
    const move = line.ply + index;
    const starts = move === 0 || roundOf(whole, move) !== roundOf(whole, move - 1);
    return { number: starts ? `${roundOf(whole, move)}.` : index === 0 ? `${roundOf(whole, move)}…` : '', name: nameOf(whole, move) };
  });
}

/** "6… dxe5 7. Qxg4" */
export const inWords = (game: Game, line: Line): string => numbered(game, line).map(({ number, name }) => (number ? `${number} ${name}` : name)).join(' ');

/** How the game would be over after these moves: "Checkmate". Null if it would go on. */
export function endOf(game: Game, { ply, moves }: Line): string | null {
  const last = moves.at(-1);
  if (last === undefined) return null;
  const before = withLine(game, { ply, moves: moves.slice(0, -1) });
  const ended = play(before, playerOf(before, before.moves.length), last)?.ended;
  return ended ? ended.how[0]!.toUpperCase() + ended.how.slice(1) : null;
}
