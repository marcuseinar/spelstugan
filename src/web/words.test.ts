import { describe, expect, it } from 'vitest';
import { listOf } from '../shared/words';
import { dayOf, shortly } from './words';

const ago = (days: number): number => new Date().setHours(12, 0, 0, 0) - days * 86_400_000;

describe('words', () => {
  it('lists a few names, and counts the rest', () => {
    expect(listOf(['Anna'])).toBe('Anna');
    expect(listOf(['Anna', 'Bo', 'Cia'])).toBe('Anna, Bo and Cia');
    expect(listOf(['Anna', 'Bo', 'Cia', 'Dag', 'Eli', 'Fia'])).toBe('Anna, Bo, Cia and 3 others');
  });

  it('says when, no longer than needed', () => {
    expect([dayOf(ago(0)), dayOf(ago(1))]).toEqual(['Today', 'Yesterday']);
    expect(shortly(ago(0))).toMatch(/\d/);
    expect(shortly(ago(3))).toMatch(/^\p{L}{3}$/u);
    expect(shortly(ago(40))).toMatch(/^\d+ \p{L}+$/u);
  });
});
