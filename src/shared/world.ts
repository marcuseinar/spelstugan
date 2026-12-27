/**
 * The world that trains cross: its cities, the tracks between them, and the trips someone can be given.
 * Games refer to tracks and trips by their place in these lists. So add only at the end, and change nothing that is already there.
 */

export const COLORS = ['red', 'yellow', 'green', 'blue', 'black', 'white'] as const;
export type Color = (typeof COLORS)[number];

export const CITIES = [
  'San Francisco', 'New York', 'Mexico', 'Lima', 'Rio', 'Reykjavik', 'London', 'Stockholm',
  'Rome', 'Istanbul', 'Moscow', 'Cairo', 'Dakar', 'Nairobi', 'Cape Town', 'Yakutsk',
  'Delhi', 'Beijing', 'Tokyo', 'Bangkok', 'Perth', 'Sydney', 'Vancouver', 'Honolulu',
] as const;
export type City = (typeof CITIES)[number];

/** A track between two cities, which costs as many cards of its colour as it has spaces. */
export type Track = readonly [from: City, to: City, color: Color, spaces: number, crosses?: 'over the edge'];

/** Those that go over the edge go west from the first city, off the left side of the map and in from the right: the world is round. */
export const TRACKS: readonly Track[] = [
  ['Istanbul', 'Cairo', 'black', 1],
  ['Perth', 'Sydney', 'yellow', 1],
  ['Rome', 'Istanbul', 'blue', 1],
  ['London', 'Rome', 'red', 1],
  ['Cairo', 'Delhi', 'white', 1],
  ['Lima', 'Rio', 'yellow', 1],
  ['Istanbul', 'Moscow', 'white', 1],
  ['Beijing', 'Tokyo', 'blue', 1],
  ['Reykjavik', 'London', 'blue', 1],
  ['Delhi', 'Beijing', 'yellow', 1],
  ['London', 'Stockholm', 'green', 1],
  ['Stockholm', 'Moscow', 'black', 1],
  ['Rome', 'Cairo', 'green', 1],
  ['Delhi', 'Bangkok', 'black', 1],
  ['San Francisco', 'Vancouver', 'yellow', 2],
  ['Istanbul', 'Delhi', 'green', 2],
  ['New York', 'Mexico', 'white', 2],
  ['San Francisco', 'Honolulu', 'white', 2],
  ['New York', 'Vancouver', 'red', 2],
  ['Cairo', 'Nairobi', 'blue', 2],
  ['Honolulu', 'Tokyo', 'black', 2, 'over the edge'],
  ['Istanbul', 'Beijing', 'red', 2],
  ['Reykjavik', 'Stockholm', 'red', 2],
  ['San Francisco', 'Mexico', 'red', 2],
  ['Stockholm', 'Istanbul', 'yellow', 2],
  ['Rome', 'Dakar', 'white', 3],
  ['Mexico', 'Honolulu', 'green', 3],
  ['San Francisco', 'New York', 'green', 3],
  ['Mexico', 'Dakar', 'yellow', 3],
  ['Tokyo', 'Bangkok', 'yellow', 3],
  ['New York', 'Reykjavik', 'black', 3],
  ['Mexico', 'Lima', 'black', 3],
  ['Yakutsk', 'Beijing', 'green', 3],
  ['Dakar', 'Nairobi', 'green', 3],
  ['Nairobi', 'Cape Town', 'yellow', 3],
  ['Moscow', 'Yakutsk', 'blue', 3],
  ['New York', 'Dakar', 'blue', 3],
  ['Rio', 'Cape Town', 'green', 4],
  ['Nairobi', 'Bangkok', 'white', 4],
  ['New York', 'Rome', 'yellow', 4],
  ['Cape Town', 'Perth', 'red', 4],
  ['Rio', 'Dakar', 'black', 4],
  ['Lima', 'Honolulu', 'red', 4],
  ['Vancouver', 'Yakutsk', 'white', 4, 'over the edge'],
  ['Bangkok', 'Perth', 'blue', 4],
  ['Nairobi', 'Perth', 'black', 5],
  ['Rio', 'Nairobi', 'red', 5],
  ['Honolulu', 'Sydney', 'blue', 5, 'over the edge'],
  ['Lima', 'Sydney', 'white', 5, 'over the edge'],
];

/** Two cities to link, and what that is worth. */
export type Trip = readonly [from: City, to: City, worth: number];

export const TRIPS: readonly Trip[] = [
  ['Mexico', 'Tokyo', 5], ['Nairobi', 'Sydney', 6], ['Lima', 'Cape Town', 5],
  ['New York', 'Delhi', 6], ['Rome', 'Perth', 7], ['Rio', 'Reykjavik', 9],
  ['Stockholm', 'Bangkok', 5], ['London', 'Vancouver', 6], ['San Francisco', 'Beijing', 5],
  ['Dakar', 'Yakutsk', 8], ['Cairo', 'Sydney', 7], ['Istanbul', 'Honolulu', 5],
  ['Moscow', 'Vancouver', 7], ['San Francisco', 'Reykjavik', 6], ['Lima', 'Tokyo', 6],
  ['Nairobi', 'Honolulu', 7], ['Mexico', 'Rome', 6], ['Cape Town', 'Bangkok', 7],
  ['Stockholm', 'Perth', 9], ['Rio', 'London', 8], ['Mexico', 'Cairo', 7],
  ['Moscow', 'Perth', 8], ['Rio', 'Delhi', 8], ['Dakar', 'Sydney', 9],
  ['Istanbul', 'Vancouver', 7], ['Cape Town', 'Beijing', 7], ['Nairobi', 'Yakutsk', 7],
  ['New York', 'Beijing', 7], ['Lima', 'London', 9], ['Yakutsk', 'Perth', 9],
  ['Cape Town', 'Honolulu', 9], ['Lima', 'Stockholm', 10], ['Rio', 'Moscow', 9],
  ['Bangkok', 'Vancouver', 9], ['London', 'Sydney', 9], ['New York', 'Cape Town', 9],
];
