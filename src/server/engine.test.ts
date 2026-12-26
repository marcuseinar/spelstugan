import { describe, expect, it } from 'vitest';
import { newGame, play, turnOf } from '../shared/chess';
import { chooseMove } from './engine';

const steady = () => 0;

describe('the built-in chess player', () => {
  it('takes checkmate when it is there', () => {
    expect(chooseMove('f3 e5 g4'.split(' '), steady)).toBe('Qh4#');
  });

  it('takes a queen left hanging, and does not leave its own', () => {
    expect(chooseMove('e4 e5 Qh5 Nf6 a3'.split(' '), steady)).toBe('Nxh5');
    expect(chooseMove('e4 e5 Qh5 Nf6'.split(' '), steady)).toMatch(/^Q/);
  });

  it('stops the quickest mate', () => {
    const next = chooseMove('e4 e5 Bc4 Nc6 Qh5'.split(' '), steady);
    const game = [...'e4 e5 Bc4 Nc6 Qh5'.split(' '), next].reduce((at, move) => play(at, turnOf(at)!, move)!, newGame(1, 2));
    expect(play(game, 1, 'Qxf7#')?.ended?.how).not.toBe('checkmate');
  });

  it('only ever plays legal moves', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let game = newGame(1, 2);
    while (!game.ended && game.moves.length < 60) {
      const next = play(game, turnOf(game)!, chooseMove(game.moves, random));
      expect(next, `after ${game.moves.join(' ')}`).not.toBeNull();
      game = next!;
    }
  });
});
