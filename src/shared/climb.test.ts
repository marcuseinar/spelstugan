import { describe, expect, it } from 'vitest';
import type { Climb } from './climb';
import { climbAt, pairingsFor, summitsOf, TRAILS } from './climb';
import type { Game } from './game';
import { giveUp, howItEnded, nameOf, newGame, play, playerOf, roundOf, stillIn, turnOf, wordsFor } from './game';

const [ANNA, BO, CIA] = [1, 2, 3];
const THREE = newGame('climb', [ANNA, BO, CIA]);

const dice = (thrown: string) => {
  const left = Array.from(thrown, Number);
  return () => left.shift()!;
};

/** Plays for whoever has the turn: "3526" throws those dice, "6 8" climbs and "anchor" stops. */
function after(steps: readonly string[], game: Game = THREE): Game {
  return steps.reduce((now, step) => {
    const next = /^\d{4}$/.test(step) ? play(now, turnOf(now)!, 'roll', dice(step)) : play(now, turnOf(now)!, step);
    if (!next) throw new Error(`${step} was refused`);
    return next;
  }, game);
}
const now = (game: Game): Climb => climbAt(game, game.moves.length);
const choices = (climb: Climb, thrown: string) => pairingsFor(climb, Array.from(thrown, Number)).map((pairing) => pairing.choices.map((trails) => trails.join(' ')));
const at = (climb: Partial<Climb>): Climb => ({ player: ANNA, turn: 1, climbing: {}, anchors: {}, taken: {}, gone: [], ...climb });

describe('pairing the dice', () => {
  it('offers every way to make two pairs, once each', () => {
    expect(choices(at({}), '3526')).toEqual([['8 8'], ['5 11'], ['7 9']]);
    expect(choices(at({}), '3355')).toEqual([['6 10'], ['8 8']]);
    expect(choices(at({}), '4444')).toEqual([['8 8']]);
  });

  it('leaves out a trail that is taken or already climbed to the top', () => {
    expect(choices(at({ taken: { 11: BO } }), '3526')).toEqual([['8 8'], ['5'], ['7 9']]);
    expect(choices(at({ climbing: { 11: TRAILS[11]! } }), '3526')).toEqual([['8 8'], ['5'], ['7 9']]);
  });

  it('climbs only the last step when there is one left', () => {
    expect(choices(at({ anchors: { [ANNA]: { 8: 10 } } }), '4444')).toEqual([['8']]);
    expect(choices(at({ anchors: { [BO]: { 8: 10 } } }), '4444')).toEqual([['8 8']]);
  });

  it('lets you choose when one climber is left for two new trails', () => {
    expect(choices(at({ climbing: { 2: 1, 3: 1 } }), '3526')).toEqual([['8 8'], ['5', '11'], ['9', '7']]);
    expect(choices(at({ climbing: { 2: 1, 7: 1 } }), '3526')).toEqual([['8 8'], ['5', '11'], ['7 9']]);
  });

  it('keeps to your three trails once you are on them', () => {
    expect(choices(at({ climbing: { 2: 1, 3: 1, 7: 1 } }), '3526')).toEqual([[], [], ['7']]);
  });
});

describe('a climb', () => {
  it('goes on for as long as you dare, and passes the turn when you anchor', () => {
    const game = after(['3526', '7 9', '1656', '7 11', 'anchor']);
    expect(now(game)).toMatchObject({ player: BO, turn: 2, climbing: {}, anchors: { [ANNA]: { 7: 2, 9: 1, 11: 1 } } });
    expect(now(after(['3526', '7 9'], after(['4444', '8 8', 'anchor', '4444', '8 8', 'anchor'], game)))).toMatchObject({ player: ANNA, climbing: { 7: 3, 9: 2 } });
  });

  it('loses what you climbed this turn in a fall, and nothing before that', () => {
    const anchored = after(['4444', '8 8', 'anchor', '4444', '8 8', 'anchor', '4444', '8 8', 'anchor']);
    const fallen = after(['1122', '2 4', '1166', '2 12', '3333'], anchored);
    expect(fallen.moves.at(-1)).toBe('fell/3333');
    expect(fallen.dice).toBeUndefined();
    expect(now(fallen)).toMatchObject({ player: BO, climbing: {}, anchors: { [ANNA]: { 8: 2 } } });
  });

  it('refuses what the dice or the moment do not allow', () => {
    const thrown = after(['3526']);
    for (const move of ['roll', 'anchor', '6 8', '7', '9 7', 'fell', '']) expect(play(thrown, ANNA, move)).toBeNull();
    expect(play(thrown, BO, '7 9')).toBeNull();
    for (const move of ['anchor', '7 9']) expect(play(THREE, ANNA, move)).toBeNull();
  });

  it('takes a trail for whoever anchors at the top, and is won with three', () => {
    const toTop = (pair: string, trail: number) => Array.from({ length: Math.ceil(TRAILS[trail]! / 2) }, (_, index) => [pair, TRAILS[trail]! - 2 * index === 1 ? `${trail}` : `${trail} ${trail}`]).flat();
    const pass = ['4444', '8 8', 'anchor'];
    const two = after([...toTop('1111', 2), ...toTop('6666', 12), 'anchor', ...pass, ...pass]);
    expect([summitsOf(now(two), ANNA), summitsOf(now(two), BO), two.ended]).toEqual([2, 0, null]);
    expect(choices(now(two), '1166')).toEqual([[], ['7 7']]);
    const won = after([...toTop('5555', 10), 'anchor'], two);
    expect(won.ended).toEqual({ how: 'summits', winner: ANNA });
    expect([turnOf(won), howItEnded(won, won.ended!)]).toEqual([null, 'with three summits']);
  });

  it('can be told again from its log, move by move', () => {
    const game = after(['3526', '7 9', '1656', '7 11', 'anchor', '4444', '8 8']);
    expect(game.moves).toEqual(['7 9/3526', '7 11/1656', 'anchored', '8 8/4444']);
    expect(game.moves.map((_, move) => [playerOf(game, move), roundOf(game, move), nameOf(game, move), wordsFor(game, move)])).toEqual([
      [ANNA, 1, '7 & 9', 'climbed 7 & 9'], [ANNA, 1, '7 & 11', 'climbed 7 & 11'], [ANNA, 1, 'anchored', 'anchored'], [BO, 2, '8 & 8', 'climbed 8 & 8'],
    ]);
    expect(climbAt(game, 1).climbing).toEqual({ 7: 1, 9: 1 });
    expect(climbAt(JSON.parse(JSON.stringify(game)), 4)).toEqual(now(game));
  });
});

describe('giving up on the mountain', () => {
  it('lets the others play on, until one is left', () => {
    const game = after(['4444', '8 8', 'anchor', '3526']);
    const without = giveUp(game, BO, 'resigned')!;
    expect(without).toMatchObject({ ended: null, out: [{ player: BO, ply: 2 }] });
    expect([turnOf(without), without.dice, stillIn(without)]).toEqual([CIA, undefined, [ANNA, CIA]]);
    expect(giveUp(without, BO, 'left')).toBeNull();
    const round = after(['4444', '8 8', 'anchor', '4444', '8 8', 'anchor'], without);
    expect(turnOf(round)).toBe(CIA);
    expect(giveUp(round, ANNA, 'left')!.ended).toEqual({ how: 'left', winner: CIA });
  });

  it("leaves someone else's turn alone, and what came before in the log", () => {
    const game = after(['4444', '8 8', 'anchor', '4444', '8 8', 'anchor', '3526']);
    const without = giveUp(game, ANNA, 'resigned')!;
    expect([turnOf(without), without.dice]).toEqual([CIA, [3, 5, 2, 6]]);
    expect(now(without).anchors).toEqual({ [BO]: { 8: 2 } });
    expect(climbAt(without, 2).anchors).toEqual({ [ANNA]: { 8: 2 } });
    expect(turnOf(after(['7 9', 'anchor'], without))).toBe(BO);
  });
});
