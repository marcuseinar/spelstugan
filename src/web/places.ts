import { nameOfTrack } from '../shared/rails';
import type { City } from '../shared/world';
import { TRACKS } from '../shared/world';

// Where everything is on the map, which is 400 wide. A script moved the cities a little, and bent some tracks, until nothing hid anything else.

/** The middle of each city, and where the middle of its name goes. */
export const PLACES: Readonly<Record<City, readonly [x: number, y: number, nameX: number, nameY: number]>> = {
  'San Francisco': [64.2, 105.6, 30.3, 92.1],
  'New York': [113.9, 94.9, 145.1, 108.2],
  Mexico: [89, 153.1, 114.3, 149],
  Lima: [116.2, 230.7, 95.2, 238.4],
  Rio: [149.7, 258.3, 140.8, 273.2],
  Reykjavik: [173.5, 22.9, 173.4, 13.4],
  London: [196.6, 65.4, 170.1, 73.5],
  Stockholm: [232.4, 33.7, 265.9, 29.2],
  Rome: [215.7, 90.3, 232.5, 82.4],
  Istanbul: [255.9, 91.8, 283.7, 84.8],
  Moscow: [261.5, 45.4, 288, 58.1],
  Cairo: [253.6, 128.5, 231.5, 137.9],
  Dakar: [181.9, 164, 205.2, 160.5],
  Nairobi: [259.2, 202.2, 233, 213.9],
  'Cape Town': [236.2, 286.5, 200.6, 298.5],
  Yakutsk: [349, 25.4, 348.9, 17.4],
  Delhi: [302.5, 138.6, 286.9, 153.5],
  Beijing: [331.2, 95.9, 300.2, 109.7],
  Tokyo: [357.2, 111.8, 380.6, 115.1],
  Bangkok: [326.1, 166.9, 356.2, 164.4],
  Perth: [335.8, 279.6, 333.6, 294.7],
  Sydney: [372.2, 281.5, 373.2, 296.4],
  Vancouver: [60.3, 68, 31.7, 60.2],
  Honolulu: [16.1, 148.3, 25.9, 163.5],
};

/** How far the middle of a track lies from the straight way between its cities. Those that aren't here are straight. */
const BENDS: Readonly<Record<string, number>> = {
  'San Francisco–Vancouver': 4, 'Cairo–Delhi': 3, 'Istanbul–Moscow': -4, 'Delhi–Beijing': 8,
  'San Francisco–Mexico': 2, 'Istanbul–Delhi': 5, 'New York–Mexico': 8, 'Mexico–Honolulu': 2,
  'Tokyo–Bangkok': 10, 'Yakutsk–Beijing': 2, 'Rome–Dakar': 11, 'Mexico–Dakar': 8,
  'Dakar–Nairobi': 2, 'Nairobi–Cape Town': -8, 'New York–Rome': -3, 'Yakutsk–Tokyo': -2,
  'Bangkok–Perth': 4, 'Bangkok–Sydney': -2,
};

const COVERED = 6.5; // How much of a track the city at each end covers.
const [GAP, LONGEST, ROUND] = [3.4, 17, 5.6]; // Between two dashes, the longest one, and how much its round ends add.

type Spot = readonly [x: number, y: number];
/** How a track goes: its line, the dashes along it that are its spaces, the middle of each of them, and of them all. */
export interface Way {
  readonly line: string;
  readonly dashes: string;
  readonly middles: readonly Spot[];
  readonly middle: Spot;
}

/** The way of each track, in the order of TRACKS. */
export const WAYS: readonly Way[] = TRACKS.map(([from, to, , spaces], track) => {
  const [[x, y], [toX, toY], bend] = [PLACES[from], PLACES[to], BENDS[nameOfTrack(track)] ?? 0];
  const [overX, overY] = [toX - x, toY - y];
  const straight = Math.hypot(overX, overY);
  const [asideX, asideY] = [(-overY * bend) / straight, (overX * bend) / straight];
  const at = (part: number): Spot => [x + overX * part + 4 * part * (1 - part) * asideX, y + overY * part + 4 * part * (1 - part) * asideY];
  const long = straight + (8 * bend ** 2) / (3 * straight); // Close enough for bends as small as these.
  const each = (long - 2 * COVERED) / spaces;
  const dash = Math.min(each - GAP, LONGEST) - ROUND;
  return {
    line: `M${x} ${y}Q${(x + toX) / 2 + 2 * asideX} ${(y + toY) / 2 + 2 * asideY} ${toX} ${toY}`,
    dashes: `0 ${COVERED + (each - dash) / 2}${` ${dash} ${each - dash}`.repeat(spaces)}`, // Such a list can't begin with a gap, so it begins with a dot, which the city covers.
    middles: Array.from({ length: spaces }, (_, space) => at((COVERED + (space + 0.5) * each) / long)),
    middle: at(0.5),
  };
});
