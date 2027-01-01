import { describe, expect, it } from 'vitest';
import { questionOf } from './ChessBoard';
import { settingsFrom } from './settings';

const USUAL = { board: 'green', pieces: 'classic', asks: false, dots: true, season: 'summer', pace: 'normal', missed: true, railsTips: true, villageTips: true, pages: false };

describe('settings', () => {
  it('begins with the usual ones, whatever was kept', () => {
    for (const kept of [null, '', '{', 'null', '[]', '{"board":"pink","asks":"yes"}']) expect(settingsFrom(kept)).toEqual(USUAL);
  });

  it('keeps what you chose, and fills in what is new', () => {
    expect(settingsFrom('{"board":"wood","asks":true,"dots":false}')).toEqual({ ...USUAL, board: 'wood', asks: true, dots: false });
  });
});

it('asks about a chess move in words', () => {
  const asked = { Nf3: 'Knight to f3?', e4: 'Pawn to e4?', exd6: 'Pawn takes d6?', 'Qxf7#': 'Queen takes f7?', R1xa3: 'Rook takes a3?', Nbd2: 'Knight to d2?', 'O-O': 'Castle?', 'O-O-O+': 'Castle?', 'a8=Q+': 'New queen on a8?', 'bxa1=N': 'New knight on a1?' };
  for (const [move, question] of Object.entries(asked)) expect(questionOf(move)).toBe(question);
});
