/** A stretch of moves, counted from 0: the first one in it, and the first one after it. */
export type Stretch = readonly [from: number, to: number];

/**
 * Which moves go above each message, and last those that came after them all.
 * `plies` says how many had been played when each message was written; `more` that there are earlier messages, not loaded yet.
 */
export function movesBetween(plies: readonly number[], more: boolean, played: number): Stretch[] {
  let shown = more ? (plies[0] ?? 0) : 0;
  return [...plies, played].map((ply) => {
    const from = shown;
    shown = Math.max(shown, ply);
    return [from, shown];
  });
}

/** Which earlier games ended above each message, and last those that ended after them all. Those from before messages that aren't loaded yet are left out. */
export function endedBefore<T extends { readonly at: number }>(written: readonly number[], more: boolean, games: readonly T[]): T[][] {
  return [...written, Infinity].map((at, index) => {
    const after = index > 0 ? written[index - 1]! : more ? at : -Infinity;
    return games.filter((game) => game.at >= after && game.at < at);
  });
}

const FITS = 10;
const KEPT = 4;

/** The number of the round that a move, counted from 0, belongs to. Each game has its own idea of a round. */
export type RoundOf = (move: number) => number;

export const startsRound = (move: number, roundOf: RoundOf): boolean => move === 0 || roundOf(move - 1) !== roundOf(move);

/** Where the part that stays in view begins, when a stretch is too long to show whole. */
export function foldedUntil([from, to]: Stretch, roundOf: RoundOf): number {
  if (to - from <= FITS) return from;
  let kept = to - KEPT;
  while (kept > from && !startsRound(kept, roundOf)) kept -= 1;
  return kept;
}

/** A place in the log: how many moves had been played, and how many of the parts that the last one was made of. */
export interface Stop {
  readonly ply: number;
  readonly part: number;
}

/** One part back in the log, or one on. `partsIn` says how many parts the last of so many moves has, and for the start that is none. */
export function stepFrom({ ply, part }: Stop, by: -1 | 1, partsIn: (ply: number) => number): Stop {
  if (by === -1) return part > 1 ? { ply, part: part - 1 } : { ply: ply - 1, part: partsIn(ply - 1) };
  return part < partsIn(ply) ? { ply, part: part + 1 } : { ply: ply + 1, part: 1 };
}

/** The moves of a whole game, round by round. */
export function roundsOf(played: number, roundOf: RoundOf): number[][] {
  const rounds: number[][] = [];
  for (let move = 0; move < played; move += 1) {
    if (startsRound(move, roundOf)) rounds.push([]);
    rounds.at(-1)!.push(move);
  }
  return rounds;
}
