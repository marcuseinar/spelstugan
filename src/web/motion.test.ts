import { describe, expect, it } from 'vitest';
import type { Climb } from '../shared/climb';
import { climbAt } from '../shared/climb';
import type { Game } from '../shared/game';
import { play } from '../shared/game';
import { aRoundAgo, beatAfter, buzzOf, frameAt, standing, tumbling } from './motion';
import type { Beat, Place } from './show';

const [ANNA, BO, CARIN] = [1, 2, 3];
const game = (moves: string, more: Partial<Game> = {}): Game => ({ kind: 'climb', players: [ANNA, BO, CARIN], moves: moves === '' ? [] : moves.split(', '), ended: null, ...more });
const end = ({ moves, dice }: Game): Place => ({ ply: moves.length, thrown: dice !== undefined });

function beatsOf(game: Game, from: Place, behind = false): Beat[] {
  const beats: Beat[] = [];
  for (let at = from; ; ) {
    const beat = beatAfter(game, at, end(game), behind);
    if (!beat) return beats;
    beats.push(beat);
    at = beat.to;
  }
}
const kinds = (beats: Beat[]): string => beats.map(({ kind }) => kind).join(' ');
const places = (climb: Climb): unknown => standing(climb).climbers.map(({ trail, y }) => [trail, y]).sort();

describe('what the board shows', () => {
  it('throws the dice before anyone climbs or falls', () => {
    const all = game('6 8/3324, 7 7/3434, anchored, 2 12/1166, fell/3344');
    expect(kinds(beatsOf(all, { ply: 0, thrown: false }))).toBe('roll climb roll climb anchor roll climb roll fall');
    expect(kinds(beatsOf(all, { ply: 4, thrown: false }))).toBe('roll fall');
  });

  it('leaves time to see that the first roll of a turn failed, when nobody climbs yet', () => {
    const [, fall] = beatsOf(game('fell/3344'), { ply: 0, thrown: false });
    expect(fall!.lasts).toBeGreaterThan(500);
    expect(fall!.lasts).toBeLessThan(3_000);
    expect(buzzOf(game('fell/3344'), fall!).every(Number.isFinite)).toBe(true);
  });

  it('throws dice that wait for a choice once', () => {
    const waiting = game('6 8/3324', { dice: [1, 2, 3, 4] });
    expect(beatsOf(waiting, { ply: 1, thrown: false }).map(({ dice }) => dice)).toEqual([[1, 2, 3, 4]]);
    expect(beatsOf(waiting, { ply: 1, thrown: true })).toEqual([]);
    const chosen = game('6 8/3324, 3 7/1234');
    expect(kinds(beatsOf(chosen, { ply: 1, thrown: true }))).toBe('climb');
  });

  it('goes faster for someone who was away, but never through a fall or an anchor', () => {
    const all = game('6 8/3324, anchored, 2 12/1166, fell/3344');
    expect(beatsOf(all, { ply: 0, thrown: false }, true).map(({ kind, speed }) => `${kind} ${speed}`)).toEqual(['roll 2', 'climb 2', 'anchor 1', 'roll 2', 'climb 2', 'roll 2', 'fall 1']);
  });

  it('shows a round at most to someone who was away', () => {
    const rounds = Array.from({ length: 5 }, () => '6 8/3324, anchored').join(', ');
    expect(aRoundAgo(game(rounds))).toBe(6); // The last two turns, by the two others.
    expect(aRoundAgo(game(`${rounds}, 5 9/1445`))).toBe(6);
    expect(aRoundAgo(game(''))).toBe(0);
  });
});

describe('the climbers', () => {
  /** A whole game with dice from a list that repeats, and a player who climbs four times a turn. */
  function played(): Game {
    let now = game('');
    let throws = 0;
    let climbs = 0;
    const die = (): number => 1 + (Math.imul(++throws, 2_654_435_761) >>> 16) % 6;
    while (!now.ended) {
      const { player } = climbAt(now, now.moves.length);
      const moves = now.dice ? pairingsIn(now) : climbs >= 4 ? ['anchor'] : ['roll'];
      const next = play(now, player, moves[throws % moves.length]!, die);
      if (!next) throw new Error(`${moves.join()} isn't allowed.`);
      climbs = next.moves.length === now.moves.length ? climbs : /^\d/.test(next.moves.at(-1)!) ? climbs + 1 : 0;
      now = next;
    }
    return now;
  }
  const pairingsIn = (now: Game): string[] => {
    const sums = [...new Set([[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]].flatMap(([a, b, c, d]) => {
      const [one, other] = [now.dice![a!]! + now.dice![b!]!, now.dice![c!]! + now.dice![d!]!].sort((x, y) => x - y);
      return [`${one} ${other}`, `${one}`, `${other}`];
    }))];
    return sums.filter((move) => play(now, climbAt(now, now.moves.length).player, move) !== null);
  };

  it('start and stop where the game says, in every move of a whole game', () => {
    const whole = played();
    const beats = beatsOf(whole, { ply: 0, thrown: false }).filter(({ kind }) => kind !== 'roll');
    expect(beats).toHaveLength(whole.moves.length);
    expect(new Set(beats.map(({ kind }) => kind))).toEqual(new Set(['climb', 'fall', 'anchor']));
    for (const beat of beats) {
      const [first, last] = [frameAt(whole, beat, 0), frameAt(whole, beat, beat.lasts)];
      const [before, after] = [climbAt(whole, beat.from), climbAt(whole, beat.to.ply)];
      const there = (frame: typeof first): unknown => frame.climbers.filter(({ size }) => size > 0.001).map(({ trail, y }) => [trail, y]).sort();
      expect(there(first)).toEqual(places(before));
      expect(there(last)).toEqual(beat.kind === 'climb' ? places(after) : []);
      expect(last.climbers.every(({ turn, x }) => Math.abs(turn) < 0.001 || x === 0)).toBe(true);
      expect(last.summits.map(({ trail }) => trail)).toEqual(Object.keys(after.taken).filter((trail) => !(trail in before.taken)).map(Number));
      expect(last.summits.every(({ fill, flag }) => fill === 1 && flag === 1)).toBe(true);
      expect(Math.hypot(...last.shake)).toBeLessThan(0.001);
      expect(last.bursts.every(({ age }) => age === 0 || age === 1)).toBe(true);
      expect(last.lit).toBe(beat.to.ply === whole.moves.length);
    }
  });
});

describe('the dice', () => {
  it('lie still and show what was thrown when the roll is over', () => {
    const [roll] = beatsOf(game('', { dice: [1, 6, 3, 3] }), { ply: 0, thrown: false });
    const dice = [0, 1, 2, 3].map((index) => tumbling(roll!.dice, index, roll!.lasts));
    expect(dice.map(({ shows }) => shows)).toEqual([1, 6, 3, 3]);
    for (const { x, y, turn } of dice) expect(Math.hypot(x, y, turn)).toBeLessThan(0.001);
  });
});
