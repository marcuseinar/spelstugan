import { describe, expect, it } from 'vitest';
import type { Game } from '../shared/game';
import type { Moment } from './GamePanel';
import type { Place, Shown } from './show';
import { follow } from './show';

const MOVES = ['6 8/3324', '7 7/3434', 'anchored', '2 12/1166', 'fell/3344', '5 9/1445'];
const climb = (moves: number, dice?: number[]): Game => ({ kind: 'climb', players: [1, 2], moves: MOVES.slice(0, moves), dice, ended: null });
const looking = (ply: number): Moment => ({ ply, undone: false });

/** Someone's board, with everything it shows until it stands still. */
function boardOf(game: Game, at: Place = { ply: game.moves.length, thrown: game.dice !== undefined }) {
  let shown: Shown = { then: null, goal: at, at, beat: null, behind: false };
  return (next: Game, then: Moment | null = null, calm = false): string[] => {
    const goal = { ply: then?.ply ?? next.moves.length, thrown: !then && next.dice !== undefined };
    const seen: string[] = [];
    for (;;) {
      shown = follow(shown, next, then, goal, calm);
      expect(follow(shown, next, then, goal, calm)).toBe(shown); // Or the page would never stop drawing.
      if (!shown.beat) break;
      seen.push(`${shown.beat.kind} ${shown.at.ply}${shown.behind ? ' behind' : ''}`);
      shown = { ...shown, at: shown.beat.to, beat: null };
    }
    expect(shown.at).toEqual(goal);
    return seen;
  };
}

describe('your board', () => {
  it('plays what happens while you watch', () => {
    const board = boardOf(climb(3));
    expect(board(climb(3, [1, 1, 6, 6]))).toEqual(['roll 3']);
    expect(board(climb(4))).toEqual(['climb 3']); // Those dice have landed already.
    expect(board(climb(5))).toEqual(['roll 4', 'fall 4']);
    expect(board(climb(5))).toEqual([]);
  });

  it('plays all you missed, and says that you were away', () => {
    expect(boardOf(climb(1))(climb(4))).toEqual(['roll 1 behind', 'climb 1 behind', 'anchor 2 behind', 'roll 3 behind', 'climb 3 behind']);
  });

  it('plays a step forward without its dice, and goes anywhere else at once', () => {
    const board = boardOf(climb(6));
    expect(board(climb(6), looking(5))).toEqual([]);
    expect(board(climb(6), looking(1))).toEqual([]);
    expect(board(climb(6), looking(2))).toEqual(['climb 1']);
    expect(board(climb(6), looking(4))).toEqual([]);
    expect(board(climb(6), looking(5))).toEqual(['fall 4']);
    expect(board(climb(6))).toEqual(['climb 5']);
  });

  it('stays where you look when the game goes on, and is up to date when you come back', () => {
    const board = boardOf(climb(4));
    expect(board(climb(4), looking(1))).toEqual([]);
    const moment = looking(1);
    board(climb(4), moment);
    expect(board(climb(6), moment)).toEqual([]);
    expect(board(climb(6))).toEqual([]);
  });

  it('forgets dice that were thrown by someone who then gave up', () => {
    const board = boardOf(climb(3, [1, 1, 6, 6]));
    expect(board(climb(3))).toEqual([]);
    expect(board(climb(3, [2, 3, 4, 5]))).toEqual(['roll 3']);
  });

  it('never moves for someone who asked for less motion, or in chess', () => {
    expect(boardOf(climb(1))(climb(5), null, true)).toEqual([]);
    const chess: Game = { kind: 'chess', players: [1, 2], moves: ['e4'], ended: null };
    expect(boardOf(chess)({ ...chess, moves: ['e4', 'e5', 'Nf3'] })).toEqual([]);
  });
});

it('goes straight to now after a while away, for those who want that, but still shows what happens next', () => {
  const start = { ply: 0, thrown: false };
  const next = (moves: number): Shown => {
    const goal = { ply: moves, thrown: false };
    return follow({ then: null, goal: start, at: start, beat: null, behind: false }, climb(moves), null, goal, false, false);
  };
  expect(next(3)).toMatchObject({ at: { ply: 3 }, beat: null });
  expect(next(1).beat).not.toBeNull();
});
