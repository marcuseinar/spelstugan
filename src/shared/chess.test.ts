import { describe, expect, it } from 'vitest';
import { capturesIn, positionAfter } from './chess';
import type { Game } from './game';
import { GAMES, giveUp, howItEnded, newGame, play, playerOf, roundOf, turnOf, wordsFor } from './game';

const [ANNA, BO] = [1, 2];

function after(moves: string): Game {
  return moves.split(' ').reduce((game, move) => {
    const next = play(game, turnOf(game)!, move);
    if (!next) throw new Error(`${move} was refused`);
    return next;
  }, newGame('chess', [ANNA, BO]));
}

describe('captured pieces', () => {
  const capturesAfter = (moves: string) => capturesIn(positionAfter(moves.split(' ')));

  it('are none, with nobody ahead, until someone takes something', () => {
    expect(capturesIn(positionAfter([]))).toEqual({ taken: { w: [], b: [] }, lead: 0 });
    expect(capturesAfter('e4 d5')).toEqual({ taken: { w: [], b: [] }, lead: 0 });
  });

  it('go to whoever took them, the smallest first', () => {
    expect(capturesAfter('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Bxd5+')).toEqual({ taken: { w: ['p', 'p', 'n'], b: ['p', 'n'] }, lead: 1 });
  });

  it('count a pawn taken in passing', () => {
    expect(capturesAfter('e4 a6 e5 d5 exd6')).toEqual({ taken: { w: ['p'], b: [] }, lead: 1 });
  });

  it('put a new queen in the lead, though nobody took one', () => {
    expect(capturesAfter('h4 g5 hxg5 h6 gxh6 Nf6 h7 Ng8 hxg8=Q')).toEqual({ taken: { w: ['p', 'p', 'n'], b: [] }, lead: 13 });
  });
});

describe('a game of chess', () => {
  it('takes turns, white first', () => {
    const game = newGame('chess', [ANNA, BO]);
    expect(turnOf(game)).toBe(ANNA);
    expect(play(game, BO, 'e5')).toBeNull();
    expect(turnOf(after('e4'))).toBe(BO);
  });

  it('refuses moves that are not chess', () => {
    for (const move of ['e5', 'Ke2', 'nonsense', '', '--']) expect(play(newGame('chess', [ANNA, BO]), ANNA, move)).toBeNull();
  });

  it('lets you try moves for both sides, from any moment, as long as they are chess', () => {
    const tryOut = (before: string[], moves: string[]) => GAMES.chess.tryOut!(before, moves);
    expect(tryOut(['e4', 'e5'], ['Ng1-f3', 'Nc6', 'Bb5'])).toEqual(['Nf3', 'Nc6', 'Bb5']);
    expect(tryOut([], ['f3', 'e5', 'g4', 'Qh4#'])).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    for (const moves of [['Nf6'], ['Nf3', 'Nf6', 'Ke3'], ['nonsense'], [''], ['--'], ['Nf3', '--']]) expect(tryOut(['e4', 'e5'], moves)).toBeNull();
  });

  it('ends at checkmate, with a winner and no more moves', () => {
    const game = after('f3 e5 g4 Qh4#');
    expect(game.ended).toEqual({ how: 'checkmate', winner: BO });
    expect(turnOf(game)).toBeNull();
    expect(play(game, ANNA, 'a3')).toBeNull();
  });

  it('says whose move it was, in which round, and what it did', () => {
    const game = after('e4 e5 Nf3 Nc6 Bb5 a6 O-O');
    expect([4, 5, 6].map((move) => [playerOf(game, move), roundOf(game, move), wordsFor(game, move)])).toEqual([
      [ANNA, 3, 'played Bb5'], [BO, 3, 'played a6'], [ANNA, 4, 'castled'],
    ]);
  });

  it('warns of a check, for as long as there is one', () => {
    expect(['e4 f5', 'e4 f5 Qh5+', 'e4 f5 Qh5+ g6'].map((moves) => GAMES.chess.remark(after(moves)))).toEqual([null, 'Check', null]);
  });

  it('has words for every ending', () => {
    const [mate, resigned] = [after('f3 e5 g4 Qh4#'), giveUp(after('e4'), ANNA, 'resigned')!];
    expect([mate, resigned].map((game) => howItEnded(game, game.ended!))).toEqual(['by checkmate', 'by resignation']);
  });

  it('ends in a draw when the same position comes back a third time', () => {
    expect(after('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8').ended).toEqual({ how: 'repetition', winner: null });
  });

  it('ends in a draw at stalemate', () => {
    const game = after('e3 a5 Qh5 Ra6 Qxa5 h5 h4 Rah6 Qxc7 f6 Qxd7+ Kf7 Qxb7 Qd3 Qxb8 Qh7 Qxc8 Kg6 Qe6');
    expect(game.ended).toEqual({ how: 'stalemate', winner: null });
  });

  it('is lost when your time is up, but a draw against a king alone, who could never win', () => {
    const [loses, draws] = [BO, ANNA].map((late) => giveUp({ ...newGame('chess', [ANNA, BO]), start: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' }, late, 'time')!.ended);
    expect([loses, draws]).toEqual([{ how: 'time', winner: ANNA }, { how: 'time', winner: null }]);
    expect(giveUp(after('e4'), ANNA, 'time')?.ended?.winner).toBe(BO);
  });

  it('lets a player give up once, and nobody else', () => {
    const over = giveUp(after('e4'), ANNA, 'resigned');
    expect(over?.ended).toEqual({ how: 'resigned', winner: BO });
    expect(giveUp(over!, BO, 'resigned')).toBeNull();
    expect(giveUp(newGame('chess', [ANNA, BO]), 3, 'resigned')).toBeNull();
  });
});
