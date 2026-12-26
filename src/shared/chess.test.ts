import { describe, expect, it } from 'vitest';
import type { Game } from './chess';
import { giveUp, newGame, play, turnOf } from './chess';

const [ANNA, BO] = [1, 2];

function after(moves: string): Game {
  return moves.split(' ').reduce((game, move) => {
    const next = play(game, turnOf(game)!, move);
    if (!next) throw new Error(`${move} was refused`);
    return next;
  }, newGame(ANNA, BO));
}

describe('a game of chess', () => {
  it('takes turns, white first', () => {
    const game = newGame(ANNA, BO);
    expect(turnOf(game)).toBe(ANNA);
    expect(play(game, BO, 'e5')).toBeNull();
    expect(turnOf(after('e4'))).toBe(BO);
  });

  it('refuses moves that are not chess', () => {
    for (const move of ['e5', 'Ke2', 'nonsense', '']) expect(play(newGame(ANNA, BO), ANNA, move)).toBeNull();
  });

  it('ends at checkmate, with a winner and no more moves', () => {
    const game = after('f3 e5 g4 Qh4#');
    expect(game.ended).toEqual({ how: 'checkmate', winner: BO });
    expect(turnOf(game)).toBeNull();
    expect(play(game, ANNA, 'a3')).toBeNull();
  });

  it('ends in a draw when the same position comes back a third time', () => {
    expect(after('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8').ended).toEqual({ how: 'repetition', winner: null });
  });

  it('ends in a draw at stalemate', () => {
    const game = after('e3 a5 Qh5 Ra6 Qxa5 h5 h4 Rah6 Qxc7 f6 Qxd7+ Kf7 Qxb7 Qd3 Qxb8 Qh7 Qxc8 Kg6 Qe6');
    expect(game.ended).toEqual({ how: 'stalemate', winner: null });
  });

  it('lets a player give up once, and nobody else', () => {
    const over = giveUp(after('e4'), ANNA, 'resigned');
    expect(over?.ended).toEqual({ how: 'resigned', winner: BO });
    expect(giveUp(over!, BO, 'resigned')).toBeNull();
    expect(giveUp(newGame(ANNA, BO), 3, 'resigned')).toBeNull();
  });
});
