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
export type Track = readonly [from: City, to: City, color: Color, spaces: number];

/** Every colour has 21 spaces and at least one track with a single one, and no two of a colour meet in a city. */
export const TRACKS: readonly Track[] = [
  ['Istanbul', 'Cairo', 'black', 1],
  ['Perth', 'Sydney', 'green', 1],
  ['Rome', 'Istanbul', 'yellow', 1],
  ['London', 'Rome', 'red', 1],
  ['Lima', 'Rio', 'white', 1],
  ['Beijing', 'Tokyo', 'yellow', 1],
  ['Stockholm', 'Moscow', 'blue', 1],
  ['Delhi', 'Bangkok', 'white', 1],
  ['San Francisco', 'Vancouver', 'yellow', 1],
  ['Cairo', 'Delhi', 'yellow', 2],
  ['Istanbul', 'Moscow', 'red', 2],
  ['Reykjavik', 'London', 'black', 2],
  ['Delhi', 'Beijing', 'black', 2],
  ['London', 'Stockholm', 'green', 2],
  ['Rome', 'Cairo', 'blue', 2],
  ['San Francisco', 'Honolulu', 'white', 2],
  ['New York', 'Vancouver', 'black', 2],
  ['Reykjavik', 'Stockholm', 'white', 2],
  ['San Francisco', 'Mexico', 'blue', 2],
  ['San Francisco', 'New York', 'red', 2],
  ['Istanbul', 'Delhi', 'blue', 3],
  ['New York', 'Mexico', 'white', 3],
  ['Cairo', 'Nairobi', 'green', 3],
  ['Istanbul', 'Beijing', 'white', 3],
  ['Mexico', 'Honolulu', 'yellow', 3],
  ['Tokyo', 'Bangkok', 'green', 3],
  ['Mexico', 'Lima', 'black', 3],
  ['Yakutsk', 'Beijing', 'red', 3],
  ['Nairobi', 'Bangkok', 'black', 3],
  ['Rome', 'Dakar', 'black', 4],
  ['Mexico', 'Dakar', 'green', 4],
  ['New York', 'Reykjavik', 'yellow', 4],
  ['Dakar', 'Nairobi', 'blue', 4],
  ['Nairobi', 'Cape Town', 'red', 4],
  ['Moscow', 'Yakutsk', 'white', 4],
  ['Lima', 'Dakar', 'yellow', 4],
  ['Rio', 'Cape Town', 'green', 4],
  ['New York', 'Rome', 'green', 4],
  ['Cape Town', 'Perth', 'black', 4],
  ['Rio', 'Dakar', 'red', 4],
  ['Yakutsk', 'Tokyo', 'blue', 4],
  ['Bangkok', 'Perth', 'blue', 5],
  ['Reykjavik', 'Vancouver', 'red', 5],
  ['Nairobi', 'Perth', 'white', 5],
  ['Bangkok', 'Sydney', 'yellow', 5],
];

/** Two cities to link, and what that is worth. */
export type Trip = readonly [from: City, to: City, worth: number];

export const TRIPS: readonly Trip[] = [
  ['Rio', 'Rome', 8], ['Reykjavik', 'Beijing', 7], ['Nairobi', 'Tokyo', 6],
  ['Mexico', 'London', 8], ['Yakutsk', 'Delhi', 5], ['Rio', 'Honolulu', 7],
  ['Moscow', 'Cape Town', 10], ['Rome', 'Beijing', 4], ['Reykjavik', 'Yakutsk', 7],
  ['Lima', 'Istanbul', 9], ['Lima', 'Cape Town', 5], ['San Francisco', 'Lima', 5],
  ['Cairo', 'Vancouver', 8], ['Mexico', 'Nairobi', 8], ['London', 'Dakar', 5],
  ['San Francisco', 'Beijing', 10], ['Lima', 'Vancouver', 6], ['Moscow', 'Bangkok', 6],
  ['Istanbul', 'Tokyo', 4], ['New York', 'Tokyo', 9], ['Dakar', 'Honolulu', 7],
  ['Rome', 'Perth', 10], ['Istanbul', 'Perth', 9], ['New York', 'Stockholm', 6],
  ['Delhi', 'Sydney', 6], ['London', 'Vancouver', 7], ['Yakutsk', 'Bangkok', 6],
  ['Moscow', 'Delhi', 5], ['Cape Town', 'Sydney', 5], ['New York', 'Honolulu', 4],
  ['Cairo', 'Perth', 8], ['San Francisco', 'Rio', 6], ['Stockholm', 'Dakar', 7],
  ['Mexico', 'Cairo', 9], ['Reykjavik', 'Nairobi', 8], ['Stockholm', 'Bangkok', 7],
];
