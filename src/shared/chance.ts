import type { Chance } from './game';

/** Draws some of them by chance, as long as there are any. */
export function draw<T>(from: readonly T[], count: number, roll: Chance): T[] {
  const left = [...from];
  return Array.from({ length: Math.min(count, left.length) }, () => left.splice(roll(left.length) - 1, 1)[0]!);
}
