import { describe, expect, it } from 'vitest';
import type { Game } from './game';
import { giveUp, newGame, play, turnOf } from './game';
import type { Time } from './time';
import { inWords, isLate, leftFor, remindAt, tick, TIMES, upAt, withMoreTime, withTime } from './time';

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const [ANNA, BO, CARIN] = [1, 2, 3];
const START = 1_000_000;

/** Plays these moves, each this long after the one before. */
const after = (game: Game, ...moves: [move: string, wait: number][]): Game => {
  let now = START;
  return moves.reduce((before, [move, wait]) => tick(before, play(before, turnOf(before)!, move, () => 4)!, (now += wait)), game);
};
const chess = (time: Time): Game => withTime(newGame('chess', [ANNA, BO]), time, START);
const climb = (time: Time): Game => withTime(newGame('climb', [ANNA, BO, CARIN]), time, START);

describe('time for each turn', () => {
  const game = chess({ each: 3 * DAY });

  it('runs from the start, and starts over after every turn', () => {
    expect([leftFor(game, ANNA, START + DAY), leftFor(game, BO, START + DAY)]).toEqual([2 * DAY, 3 * DAY]);
    expect(upAt(game)).toBe(START + 3 * DAY);
    const next = after(game, ['e4', DAY], ['e5', 2 * DAY]);
    expect([turnOf(next), upAt(next)]).toEqual([ANNA, START + 6 * DAY]);
    expect(leftFor(next, BO, START + 5 * DAY)).toBe(3 * DAY);
  });

  it('reminds when a third is left', () => {
    expect(remindAt(game)).toBe(START + 2 * DAY);
  });

  it('is late from the very moment it is up, but a late move still counts', () => {
    expect([isLate(game, START + 3 * DAY - 1), isLate(game, START + 3 * DAY)]).toEqual([false, true]);
    expect(upAt(after(game, ['e4', 4 * DAY]))).toBe(START + 7 * DAY);
  });

  it('covers a whole turn on the mountain, however many rolls that takes', () => {
    const climbing = after(climb({ each: DAY }), ['roll', HOUR], ['8 8', HOUR], ['roll', HOUR]);
    expect([turnOf(climbing), upAt(climbing)]).toEqual([ANNA, START + DAY]);
    const anchored = after(climb({ each: DAY }), ['roll', HOUR], ['8 8', HOUR], ['anchor', HOUR]);
    expect([turnOf(anchored), upAt(anchored)]).toEqual([BO, START + 3 * HOUR + DAY]);
  });

  it('can be given anew', () => {
    const more = withMoreTime(game, START + 4 * DAY);
    expect([isLate(more, START + 4 * DAY), upAt(more)]).toEqual([false, START + 7 * DAY]);
  });
});

describe('a clock for the whole game', () => {
  const [bonus, strict] = [{ each: 5 * MINUTE, back: 5_000 }, { each: 5 * MINUTE, back: 0 }];

  it('waits until everyone has had a turn', () => {
    expect(upAt(chess(bonus))).toBe(Infinity);
    const one = after(chess(bonus), ['e4', DAY]);
    expect([upAt(one), leftFor(one, BO, START + 9 * DAY)]).toEqual([Infinity, 5 * MINUTE]);
    const both = after(chess(bonus), ['e4', DAY], ['e5', DAY]);
    expect([upAt(both), leftFor(both, BO, 0)]).toEqual([START + 2 * DAY + 5 * MINUTE, 5 * MINUTE]); // No bonus for a turn that was free.
  });

  it('gives a bonus after each turn, or nothing when it is strict', () => {
    const moves: [string, number][] = [['e4', 0], ['e5', 0], ['Nf3', 20_000], ['Nc6', 3_000]];
    const [kind, hard] = [after(chess(bonus), ...moves), after(chess(strict), ...moves)];
    expect(kind.left).toEqual({ [ANNA]: 5 * MINUTE - 15_000, [BO]: 5 * MINUTE + 2_000 });
    expect(hard.left).toEqual({ [ANNA]: 5 * MINUTE - 20_000, [BO]: 5 * MINUTE - 3_000 });
  });

  it('never goes below zero, so a bonus is always worth something', () => {
    expect(after(chess(bonus), ['e4', 0], ['e5', 0], ['Nf3', HOUR]).left![ANNA]).toBe(5_000);
  });

  it('has no reminder, and more time is a fifth of the whole', () => {
    const late = after(chess(bonus), ['e4', 0], ['e5', 0]);
    expect(remindAt(late)).toBe(Infinity);
    expect(leftFor(withMoreTime(late, START + HOUR), ANNA, START + HOUR)).toBe(MINUTE);
  });

  it("doesn't wait for someone who gave up, and goes on to the next when they do", () => {
    const [first, second] = [climb(strict), after(climb(strict), ['roll', 0], ['8 8', 0], ['anchor', 0])];
    const withoutBo = tick(second, giveUp(second, BO, 'resigned')!, START);
    expect([turnOf(withoutBo), upAt(withoutBo)]).toEqual([CARIN, Infinity]);
    const running = after(first, ['roll', 0], ['8 8', 0], ['anchor', 0], ['roll', 0], ['8 8', 0], ['anchor', 0], ['roll', 0], ['8 8', 0], ['anchor', 0]);
    const next = tick(running, giveUp(running, ANNA, 'time')!, START + 5 * MINUTE);
    expect([turnOf(next), upAt(next)]).toEqual([BO, START + 10 * MINUTE]);
  });
});

it('leaves games without a limit alone', () => {
  const game = newGame('chess', [ANNA, BO]);
  expect(after(game, ['e4', DAY])).toEqual(play(game, ANNA, 'e4'));
  expect([upAt(game), remindAt(game), isLate(game, START + 999 * DAY)]).toEqual([Infinity, Infinity, false]);
});

it('says how long that is', () => {
  const [days, clock] = [TIMES[0]!.time, TIMES[3]!.time];
  expect([3 * DAY, 2.6 * DAY, DAY, 8 * HOUR - 1, 1.4 * HOUR, 90_000, 5].map((ms) => inWords(ms, days))).toEqual(['3 days', '3 days', '24 hours', '8 hours', '84 minutes', '2 minutes', '1 minute']);
  expect([5 * MINUTE, 61_000, 9_001, 0, -5_000].map((ms) => inWords(ms, clock))).toEqual(['5:00', '1:01', '0:10', '0:00', '0:00']);
});
