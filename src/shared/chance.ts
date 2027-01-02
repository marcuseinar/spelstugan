import type { Chance } from './game';

/** From the same source as our codes, so that nobody can work out what comes next. What is left of so large a number is as good as fair. */
export const chance: Chance = (sides = 6) => (crypto.getRandomValues(new Uint32Array(1))[0]! % sides) + 1;

/** Draws some of them by chance, as long as there are any. */
export function draw<T>(from: readonly T[], count: number, roll: Chance): T[] {
  const left = [...from];
  return Array.from({ length: Math.min(count, left.length) }, () => left.splice(roll(left.length) - 1, 1)[0]!);
}
