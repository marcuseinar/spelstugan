import { describe, expect, it } from 'vitest';
import { endedBefore, foldedUntil, movesBetween, roundsOf, stepFrom } from './log';

const pairs = (move: number): number => Math.floor(move / 2) + 1;

describe('moves in the chat', () => {
  it('puts each move once, before the first message written after it', () => {
    expect(movesBetween([0, 2, 2, 5], false, 7)).toEqual([[0, 0], [0, 2], [2, 2], [2, 5], [5, 7]]);
    expect(movesBetween([], false, 3)).toEqual([[0, 3]]);
  });

  it('leaves out moves from before the messages it has', () => {
    expect(movesBetween([12, 13], true, 13)).toEqual([[12, 12], [12, 13], [13, 13]]);
  });

  it('never goes back, whatever a message says', () => {
    expect(movesBetween([4, 1, 5], false, 5)).toEqual([[0, 4], [4, 4], [4, 5], [5, 5]]);
  });

  it('folds a long stretch, and never splits a round', () => {
    expect(foldedUntil([0, 10], pairs)).toBe(0);
    expect(foldedUntil([0, 20], pairs)).toBe(16);
    expect(foldedUntil([3, 20], pairs)).toBe(16);
    expect(foldedUntil([0, 21], pairs)).toBe(16);
  });

  it('follows any rounds, also of four players where someone gets an extra turn', () => {
    const extraTurnInFirst = (move: number) => (move < 5 ? 1 : Math.floor((move - 5) / 4) + 2);
    expect(roundsOf(3, pairs)).toEqual([[0, 1], [2]]);
    expect(roundsOf(10, extraTurnInFirst)).toEqual([[0, 1, 2, 3, 4], [5, 6, 7, 8], [9]]);
    expect(foldedUntil([0, 15], extraTurnInFirst)).toBe(9);
  });
});

it('steps through every part of every move, and back the same way', () => {
  const partsIn = (ply: number): number => [0, 1, 3, 1][ply]!;
  const way = [[0, 0], [1, 1], [2, 1], [2, 2], [2, 3], [3, 1]].map(([ply, part]) => ({ ply: ply!, part: part! }));
  expect(way.slice(0, -1).map((stop) => stepFrom(stop, 1, partsIn))).toEqual(way.slice(1));
  expect(way.slice(1).map((stop) => stepFrom(stop, -1, partsIn))).toEqual(way.slice(0, -1));
});

it('puts the games before a rematch where they ended in the chat', () => {
  const games = [{ at: 15 }, { at: 35 }];
  expect(endedBefore([10, 20, 30], false, games)).toEqual([[], [{ at: 15 }], [], [{ at: 35 }]]);
  expect(endedBefore([20, 30], true, games)).toEqual([[], [], [{ at: 35 }]]); // The first ended among messages still to be loaded.
  expect(endedBefore([20, 30], false, games)).toEqual([[{ at: 15 }], [], [{ at: 35 }]]);
  expect(endedBefore([], false, games)).toEqual([games]);
});
