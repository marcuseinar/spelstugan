import { describe, expect, it } from 'vitest';
import { diceOf } from '../shared/climb';
import type { Game, Kind } from '../shared/game';
import { GAMES, KINDS, newGame, play, turnOf } from '../shared/game';
import type { Card } from '../shared/rails';
import { isMade, longestOf, pileIn, railsAt, trackOf } from '../shared/rails';
import { pointsFor, villageAt } from '../shared/village';
import { LESSONS, momentsOf } from './lessons';

/** Asks for a move of the train game again, and lets chance give the same cards. */
function railsAgain(game: Game, move: string): Game | null {
  const [what, by = ''] = move.split('/') as [string, string?];
  const [name, place] = what.split(' ');
  const now = railsAt(game, game.moves.length);
  const { player, seats } = now;
  const asked =
    trackOf(move) !== null ? `lay ${trackOf(move)}`
    : name === 'kept' ? `keep ${by.split(' ').map((trip) => seats[player]!.offered!.indexOf(Number(trip))).join(' ')}`
    : name === 'pile' ? 'take' : `take ${place}`;
  const [pile, came] = [pileIn(now), by.split(' ') as Card[]];
  return play(game, player, asked, () => {
    const at = pile.indexOf(came.shift()!);
    pile.splice(at, 1);
    return at + 1;
  });
}

/** Plays a turn of Bygden again, with every card that can come up after it until the same one does. */
function villageAgain(game: Game, move: string): Game | null {
  const came = Array.from({ length: 25 }, (_, card) => play(game, turnOf(game)!, move.split('/')[0]!, () => card + 1));
  return came.find((one) => one?.moves.at(-1) === move) ?? null;
}

/** Plays a move from the log again, with the same dice. */
function again(game: Game, move: string): Game | null {
  if (game.kind === 'rails') return railsAgain(game, move);
  if (game.kind === 'village') return villageAgain(game, move);
  if (move === 'anchored') return play(game, turnOf(game)!, 'anchor');
  const dice = game.kind === 'climb' ? diceOf(move) : [];
  if (dice.length === 0) return play(game, turnOf(game)!, move);
  const left = [...dice];
  const thrown = play(game, turnOf(game)!, 'roll', () => left.shift()!);
  return thrown?.dice ? play(thrown, turnOf(game)!, move.split('/')[0]!) : thrown;
}

describe.each(KINDS)('how to play %s', (kind) => {
  const { rules, pieces, example } = LESSONS[kind];
  const lessons = [...(example ? [example] : []), ...rules, ...Object.values(pieces ?? {})];

  it('only shows moves that the game allows', () => {
    for (const { start, before, then } of lessons) {
      let game: Game = { ...newGame(kind, [1, 2]), ...(start && { start }) };
      for (const move of [...before, ...then]) {
        const next = again(game, move);
        expect(next?.moves.at(-1)).toBe(move);
        game = next!;
      }
    }
  });

  it('begins every lesson with the reader', () => {
    for (const lesson of lessons) {
      const moments = momentsOf(kind, lesson, [1, 2]);
      expect(turnOf(moments[0]!)).toBe(lesson.title === 'En passant' ? 2 : 1); // There the other player has to go first.
      expect(moments.at(-1)!.moves).toEqual([...lesson.before, ...lesson.then]);
    }
  });
});

it('shows the win, the summit, the draw, the tracks and the points that it talks about', () => {
  const last = (kind: Kind, title: string): Game => {
    const { start, before, then } = LESSONS[kind].rules.find((rule) => rule.title === title)!;
    return [...before, ...then].reduce<Game>((game, move) => again(game, move)!, { ...newGame(kind, [1, 2]), ...(start && { start }) });
  };
  expect(last('chess', 'Mate wins').ended).toEqual({ how: 'checkmate', winner: 1 });
  expect(last('chess', 'A draw').ended).toEqual({ how: 'stalemate', winner: null });
  expect(last('climb', 'Three summits win').moves.at(-1)).toBe('anchored');
  const [trips, longest, end] = ['Make your trips', 'The longest path', 'The last round'].map((title) => last('rails', title));
  expect(isMade(railsAt(trips!, trips!.moves.length), 1, 19)).toBe(true);
  expect([longest!.moves.length - 1, longest!.moves.length].map((ply) => [1, 2].map((player) => longestOf(railsAt(longest!, ply), player)))).toEqual([[9, 10], [11, 10]]);
  expect(GAMES.rails.remark(end!)).toBe('Last round');
  const [helped, scored] = ['Get help', 'What gives points'].map((title) => last('village', title));
  expect([1, 3].map((ply) => villageAt(helped!, ply).seats[1]!.helpers.length)).toEqual([1, 1]);
  expect(([0, 1] as const).map((back) => (['rows', 'town', 'street', 'churches'] as const).map((reason) => pointsFor(reason, villageAt(scored!, scored!.moves.length - 1 + back), 1)))).toEqual([[1, 1, 6, 0], [2, 3, 10, 3]]);
});
