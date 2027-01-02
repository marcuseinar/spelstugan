import { expect, it } from 'vitest';
import { chance } from './chance';

it('throws every side of a die, and each about as often', () => {
  const thrown = Array.from({ length: 6_000 }, () => chance());
  for (const side of [1, 2, 3, 4, 5, 6]) expect(Math.abs(thrown.filter((one) => one === side).length - 1_000)).toBeLessThan(200); // Further off than by 30 is already rare.
  expect([Math.min(...thrown), Math.max(...thrown)]).toEqual([1, 6]);
});
