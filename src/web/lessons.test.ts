import { describe, expect, it } from 'vitest';
import { diceOf } from '../shared/climb';
import type { Game } from '../shared/game';
import { KINDS, newGame, play, turnOf } from '../shared/game';
import { LESSONS, momentsOf } from './lessons';

/** Plays a move from the log again, with the same dice. */
function again(game: Game, move: string): Game | null {
  if (move === 'anchored') return play(game, turnOf(game)!, 'anchor');
  const dice = game.kind === 'climb' ? diceOf(move) : [];
  if (dice.length === 0) return play(game, turnOf(game)!, move);
  const left = [...dice];
  const thrown = play(game, turnOf(game)!, 'roll', () => left.shift()!);
  return thrown?.dice ? play(thrown, turnOf(game)!, move.split('/')[0]!) : thrown;
}

describe.each(KINDS)('how to play %s', (kind) => {
  const { rules, pieces, example } = LESSONS[kind];
  const lessons = [example, ...rules, ...Object.values(pieces ?? {})];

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

it('shows the win, the summit and the draw that it talks about', () => {
  const last = (kind: 'chess' | 'climb', title: string): Game => {
    const { start, before, then } = LESSONS[kind].rules.find((rule) => rule.title === title)!;
    return [...before, ...then].reduce<Game>((game, move) => again(game, move)!, { ...newGame(kind, [1, 2]), ...(start && { start }) });
  };
  expect(last('chess', 'Mate wins').ended).toEqual({ how: 'checkmate', winner: 1 });
  expect(last('chess', 'A draw').ended).toEqual({ how: 'stalemate', winner: null });
  expect(last('climb', 'Three summits win').moves.at(-1)).toBe('anchored');
});
