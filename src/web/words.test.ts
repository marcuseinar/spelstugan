import { describe, expect, it } from 'vitest';
import { listOf, oneLine } from '../shared/words';
import { dayOf, LINK, shortly } from './words';

const ago = (days: number): number => new Date().setHours(12, 0, 0, 0) - days * 86_400_000;

describe('words', () => {
  it('lists a few names, and counts the rest', () => {
    expect(listOf(['Anna'])).toBe('Anna');
    expect(listOf(['Anna', 'Bo', 'Cia'])).toBe('Anna, Bo and Cia');
    expect(listOf(['Anna', 'Bo', 'Cia', 'Dag', 'Eli', 'Fia'])).toBe('Anna, Bo, Cia and 3 others');
  });

  it('fit on one line, with nothing hidden in them, and keep every emoji whole', () => {
    expect(oneLine('  Friday\n\t games\u200b\u2060 ')).toBe('Friday games');
    expect(oneLine('An\u200dna\u202e')).toBe('An na');
    expect(oneLine('A\u030asa')).toBe('Åsa');
    for (const emoji of ['👨‍👩‍👧', '👩🏽‍🚀', '🏳️‍🌈', '❤️‍🔥', '🙂‍↔️', '🏴‍☠️', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '👋🏽', '1️⃣']) expect(oneLine(`${emoji} Us`)).toBe(`${emoji} Us`);
    expect(oneLine('\u200b\u200d\ufeff')).toBe('');
  });

  it('hold links, also with parentheses, but not the end of the sentence', () => {
    const linkIn = (text: string) => text.split(LINK)[1];
    const [set, plain] = ['https://en.wikipedia.org/wiki/Set_(card_game)', 'https://example.com/a?b=1&c=(2)d#e'];
    for (const link of [set, plain]) for (const text of [link, `See ${link}.`, `(${link})`, `Is it ${link}?!`, `"${link}", he said`]) expect(linkIn(text)).toBe(link);
    expect(linkIn('No link: http:// or example.com')).toBeUndefined();
  });

  it('says when, no longer than needed', () => {
    expect([dayOf(ago(0)), dayOf(ago(1))]).toEqual(['Today', 'Yesterday']);
    expect(shortly(ago(0))).toMatch(/\d/);
    expect(shortly(ago(3))).toMatch(/^\p{L}{3}$/u);
    expect(shortly(ago(40))).toMatch(/^\d+ \p{L}+$/u);
  });
});
