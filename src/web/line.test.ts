import { describe, expect, it } from 'vitest';
import type { Game } from '../shared/game';
import { endOf, inWords, restOf } from './line';

const after = (moves: string, more: Partial<Game> = {}): Game => ({ kind: 'chess', players: [1, 2], moves: moves.split(' '), ended: null, ...more });
const line = (ply: number, moves: string) => ({ ply, moves: moves.split(' ') });

describe('a line you tried', () => {
  const plan = line(2, 'Nf3 Nc6 Bb5');

  it('waits, and gets shorter, while the game goes that way', () => {
    expect(restOf(after('e4 e5'), plan)).toEqual(plan);
    expect(restOf(after('e4 e5 Nf3'), plan)).toEqual(line(3, 'Nc6 Bb5'));
    expect(restOf(after('e4 e5 Nf3 Nc6'), plan)).toEqual(line(4, 'Bb5'));
  });

  it('is gone when someone plays something else, when all of it was played, and when the game is over', () => {
    expect(restOf(after('e4 e5 Nf3 d6'), plan)).toBeNull();
    expect(restOf(after('e4 e5 Nf3 Nc6 Bb5'), plan)).toBeNull();
    expect(restOf(after('e4 e5 Nf3', { ended: { how: 'resigned', winner: 1 } }), plan)).toBeNull();
    expect(restOf(after('e4'), plan)).toBeNull();
    expect(restOf(after('e4 e5'), null)).toBeNull();
  });

  it('is numbered like the moves in the game', () => {
    const game = after('e4 e5 Nf3 d6');
    expect(inWords(game, line(3, 'Nc6 Bb5 a6'))).toBe('2… Nc6 3. Bb5 a6');
    expect(inWords(game, line(4, 'Bc4 Bg4'))).toBe('3. Bc4 Bg4');
    expect(inWords(game, line(0, 'd4 d5'))).toBe('1. d4 d5');
  });

  it('says how the game would end, also when the real one ended another way', () => {
    const game = after('f3 e5 a3 d5', { ended: { how: 'resigned', winner: 1 } });
    expect(endOf(game, line(2, 'g4 Qh4#'))).toBe('Checkmate');
    expect(endOf(game, line(2, 'g4'))).toBeNull();
    expect(endOf(game, { ply: 2, moves: [] })).toBeNull();
  });
});
