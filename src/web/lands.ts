import type { Ground } from '../shared/land';

/** One colour of what you see on a land, on top of the ones before it. Hexes take turns with its looks, so that a forest isn't the same three trees everywhere. */
interface Layer {
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  /** Shapes that each start from the middle of the hex, which is 20 wide. */
  readonly looks: readonly (readonly string[])[];
}

const dot = (x: number, y: number, r: number): string => `m${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
type Spot = readonly [x: number, y: number];
const at = (spots: readonly Spot[], draw: (x: number, y: number) => string): string[] => spots.map(([x, y]) => draw(x, y));

const TUFTS: readonly (readonly Spot[])[] = [[[-4.6, -1.6], [4, -4.6], [1.6, 5.4]], [[-2.4, -4.6], [5, 1.2], [-4.4, 5]], [[3, -1], [-5, 1.6], [-1, 7.2]]];
const TREES: readonly (readonly Spot[])[] = [[[-4.2, -8.4], [4.5, -7], [-0.4, -1.8]], [[1, -9.2], [-5, -3.4], [4.6, -2.4]], [[-3, -8.8], [4, -5], [-4.6, -0.6]]];
const BLOSSOMS: readonly (readonly Spot[])[] = [[[-4.8, -4], [4.6, -1.4], [-1.8, 5]], [[-1.4, -6], [-5.2, 2.4], [3.6, 4.4]], [[4.2, -5], [-3.4, -1.6], [1.6, 5.8]]];
const BUDS: readonly (readonly Spot[])[] = [[[1.6, -7], [-6.4, 1.6], [4.4, 5.2]], [[5.4, -3.4], [0.6, 0.4], [-2.4, 7.2]], [[-3.2, -7], [6, 1.4], [-4.8, 4.8]]];

export const GROUNDS = ['grass', 'forest', 'desert', 'flowers', 'canyon', 'lake', 'mountain'] as const;

/** What you see on each land, so that you don't only know it by its colour. The light comes from the upper left. */
export const SCENES: Readonly<Record<(typeof GROUNDS)[number] & Ground, readonly Layer[]>> = {
  grass: [
    { fill: '#c8e89a', looks: [['m-7.5-1c1-5 7-6 10-4s4 5 0 6.6s-11 2-10-2.6z'], ['m-3 1c1-4 7-5 9.4-2.6s1 6.4-3 7.4s-7.4-.8-6.4-4.8z'], ['m-6-4c3-3.4 9-3.6 11-.6s-2 5.6-5.4 5.4s-7.6-2-5.6-4.8z']] },
    { stroke: '#76a844', strokeWidth: 1.15, looks: TUFTS.map((spots) => at(spots, (x, y) => `m${x} ${y}l-1.9-3m1.9 3v-4m0 4l1.9-3`)) },
  ],
  forest: [
    { fill: '#478a52', looks: TREES.map((spots) => at(spots, (x, y) => `m${x - 2.6} ${y + 9.4}h5.6l3.6-2.6l-3.4-1.4z`)) },
    { stroke: '#5d4227', strokeWidth: 1.5, looks: TREES.map((spots) => at(spots, (x, y) => `m${x} ${y + 8}v2`)) },
    { fill: '#2a6b3e', looks: TREES.map((spots) => at(spots, (x, y) => `m${x} ${y}l2.8 4.3h-1l2.4 4.3h-8.4l2.4-4.3h-1z`)) },
    { fill: '#4b9d59', looks: TREES.map((spots) => at(spots, (x, y) => `m${x} ${y}l-.5 8.6h-3.7l2.4-4.3h-1z`)) },
  ],
  desert: [
    { fill: '#fbe9a6', looks: [['m-8.8 2.2q4.4-5 8.6-1.8t8.8-1.2q-2 6.6-8 7t-9.4-4z'], ['m-8-3.4q4-4.4 8-1.8t8-.6q-2.4 5-7.6 5t-8.4-2.6z'], ['m-7.6 4q4.2-3.6 7.6-1t7.4-.6q-3 4.6-7 4.8t-8-3.2z']] },
    { stroke: '#dcb23f', strokeWidth: 1.1, looks: [['m-8.8 2.2q4.4-5 8.6-1.8t8.8-1.2', 'm-3.4-6.4q2.4-2.2 4.6-.4t4.2-.6'], ['m-8-3.4q4-4.4 8-1.8t8-.6', 'm-5.6 5.4q2.8-2.4 5.4-.4t5-.6'], ['m-7.6 4q4.2-3.6 7.6-1t7.4-.6', 'm-5-6q2.4-2 4.6-.2t4-.6']] },
    { stroke: '#5d8f4c', strokeWidth: 2.3, looks: [[], ['m2.6 4.6v-8.6m0 5.6h-1.6q-1.4 0-1.4-1.4v-1.6m3 1.4h1.8q1.4 0 1.4-1.4v-1.8'], []] },
    { fill: '#c49a3c', looks: [['m3 6.4l1-2.2h2.4l1.4 2.2z'], [], ['m-6.4-.6l1.2-2h2l1 2z']] },
  ],
  flowers: [
    { stroke: '#7ea85b', strokeWidth: 1.2, looks: BLOSSOMS.map((spots) => at(spots, (x, y) => `m${x} ${y + 1.6}v2.8q1.8 0 2.2-1.6`)) },
    { fill: '#a044b4', looks: BLOSSOMS.map((spots) => at(spots, (x, y) => dot(x, y, 2.3))) },
    { fill: '#fff', looks: BUDS.map((spots) => at(spots, (x, y) => dot(x, y, 1.7))) },
    { fill: '#ffd24d', looks: BLOSSOMS.map((spots, look) => at([...spots, ...BUDS[look]!], (x, y) => dot(x, y, 0.8))) },
  ],
  canyon: [
    { fill: '#8a552d', looks: [['m-2.2-3.4h3.4l2 9.4h-4z', 'm4.6-7h2l1.4 5h-2.8z'], ['m1.4-4.6h3.4l2 9.8h-4z', 'm-5.4 1.4h1.8l1.2 4.4h-2.4z']] },
    { fill: '#b9794a', looks: [['m-7.4-3.4h5.2l1.4 9.4h-8.2z', 'm.8-7h3.8l.6 5h-4z'], ['m-4-4.6h5.4l1.4 9.8h-8.4z', 'm-8 1.4h2.6l.6 4.4h-3.6z']] },
    { fill: '#efc99b', looks: [['m-7.4-3.4l1.6-1.9h5.4l1.6 1.9z', 'm.8-7l1.2-1.4h3.4l1.2 1.4z'], ['m-4-4.6l1.6-1.9h5.6l1.6 1.9z', 'm-8 1.4l1-1.2h2.6l.8 1.2z']] },
  ],
  lake: [
    { fill: '#5facdf', looks: [['m-7.6 1c0-5 4-8 8-7.4s7.6 3 7.2 7s-4 6.4-8 6s-7.2-2-7.2-5.6z'], ['m-7-2c2-4 6.4-5 9.6-3.4s6 4.4 4.4 8s-5.4 4.8-9 4s-6.6-5.2-5-8.6z']] },
    { stroke: '#dff3fe', strokeWidth: 1.3, looks: [['m-5-2q1.7-2.2 3.4 0t3.4 0', 'm-1.6 4q1.7-2.2 3.4 0t3.4 0'], ['m-1.4-3.6q1.7-2.2 3.4 0t3.4 0', 'm-5.4 3q1.7-2.2 3.4 0t3.4 0']] },
  ],
  mountain: [
    { fill: '#79848d', looks: [['m-2.2-8.8l7.2 14.8h-6z', 'm4.8-3.4l4 9.4h-3.4z'], ['m2.4-8.8l6.4 14.8h-5.4z', 'm-4.6-3l4 9h-3z']] },
    { fill: '#e4eaed', looks: [['m-2.2-8.8l1.4 14.8h-8z', 'm4.8-3.4l.8 9.4h-5z'], ['m2.4-8.8l1.2 14.8h-8z', 'm-4.6-3l1 9h-5z']] },
    { fill: '#fff', looks: [['m-2.2-8.8l2.4 4.9l-1.5-.9l-1 1.6l-1.3-1.4l-1.2 1z'], ['m2.4-8.8l2.2 4.9l-1.4-.9l-1 1.6l-1.3-1.4l-1.2 1z']] },
  ],
};
