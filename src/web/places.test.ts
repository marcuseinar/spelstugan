import { expect, it } from 'vitest';
import type { City } from '../shared/world';
import { TRACKS } from '../shared/world';
import { PLACES, SPACES } from './places';

/** Also over the edge of the map, which is 400 wide. */
const far = (city: City, [x, y]: readonly [number, number]): number => Math.min(...[-400, 0, 400].map((around) => Math.hypot(x + around - PLACES[city][0], y - PLACES[city][1])));

it('has the spaces of every track on their way from its one city to its other', () => {
  expect(SPACES).toHaveLength(TRACKS.length);
  for (const [track, [from, to, , spaces]] of TRACKS.entries()) {
    const [, , ...middles] = SPACES[track]!;
    expect(middles).toHaveLength(spaces);
    expect(Math.max(far(from, middles[0]!), far(to, middles.at(-1)!)), `${from}–${to}`).toBeLessThan(36);
  }
});
