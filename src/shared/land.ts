/**
 * The countryside that villages are built in. The map is four of these landscapes, each of which can lie turned half around.
 * They are our own. A game only remembers which ones it has, so change nothing in them once friends have played there.
 */

/** Who can help you build. The first five build one more house, and the others move one. Each has a landscape of their own. */
export const HELPERS = ['hammer', 'cow', 'tractor', 'compass', 'bus', 'pickup', 'boat', 'crane'] as const;
export type Helper = (typeof HELPERS)[number];

/** What you can build on. */
export const LANDS = ['meadow', 'forest', 'field', 'heath', 'bog'] as const;
export type Land = (typeof LANDS)[number];
export type Ground = Land | 'lake' | 'mountain' | 'helper' | 'church';

const GROUNDS: Readonly<Record<string, Ground>> = { g: 'meadow', t: 'forest', y: 'field', h: 'heath', b: 'bog', '~': 'lake', '^': 'mountain', '*': 'helper', '+': 'church' };

const LANDSCAPES: Readonly<Record<Helper, string>> = {
  hammer: `ttgggbbbbb
           t^^gbb+hhb
           yy^^bbhhht
           yyg^^^hh~t
           y*ygg^^~~t
           yygggb^^tt
           ~~yggbbhtt
           t~~hhhh+yy
           tt~ghhhhyy
           ttggbbbyyy`,
  cow: `hhttbbh~~~
        htt+hhhg~~
        bbbthhhgg~
        bb^^httg~~
        ggg^^ttg~y
        gggyybbby~
        g*gyyybbyy
        yyyygb^^yy
        hh~~g*b^tt
        hhh~gbtttt`,
  tractor: `yyy^ggggth
            y*^^gggtth
            yy^^tgggth
            y^^t~~~tth
            bggg~bb~tt
            bgg~btt^^b
            b+g~ttt^^b
            bb~hhhh^hb
            bb~hhyy*yh
            bb~hyyyyhh`,
  compass: `hhggtt^^yy
            h~~gtty^^y
            ~~~~ggyyhh
            g~~ggg*hhh
            gghtttbbhh
            hh^ttbbbbb
            hh^^y+~~bb
            t*yyb~~~~b
            ttyyyb~~~g
            ttyybbbggg`,
  bus: `ggg~~hhhtt
        ggg~hhh^^t
        h*ggghhy^b
        hhhtt+yybb
        bhhhttyyy~
        b^htttyy~~
        bb^^ttggbb
        bbyy~~ggbb
        bby~~ygg*t
        byyyyygttt`,
  pickup: `bgg^ttttyy
           bg^^ttt*yy
           bbggttthhy
           bbb~~~hhhb
           gg~~~~~hhb
           ggg~~g~~bb
           g+hh~~~tbb
           yyyhhhttbb
           yyyghh^t*y
           yyggh^^tyy`,
  boat: `~~~bttthhh
         ~~~bttthhh
         ~~bbggthhh
         ~bbgggh^^h
         ~~*gggb^yy
         ~~hhbb+yyy
         ~~yhhbbbyy
         ~yyttbbgyy
         ggytt^gg+t
         gyyt^^ggtt`,
  crane: `yyyyggbbbt
          yy*gggb+tt
          ~~~tggbggt
          ttt~~bggg^
          ttthh~gg^^
          htthh~~gh^
          hhyyhhh~~h
          hy*bbbyyh~
          h^^tbbbyy~
          h^ttbbbyyy`,
};

// ---- The map -----------------------------------------------------------------

/** How many hexes there are in a row, and how many rows. Hexes are counted row by row, from 0. */
export const SIDE = 20;
const HALF = SIDE / 2;
export const HEXES = Array.from({ length: SIDE * SIDE }, (_, hex) => hex);

/** What lies on every hex, and who can help you where, for the four landscapes of a map: "boat cow crane-turned bus". */
export function mapOf(landscapes: string): { readonly ground: Ground[]; readonly help: Record<number, Helper> } {
  const quarters = landscapes.split(' ').map((one) => {
    const [helper, turned] = one.split('-') as [Helper, string?];
    const letters = [...LANDSCAPES[helper].replace(/\s/g, '')];
    return { helper, letters: turned ? letters.reverse() : letters };
  });
  const ground = HEXES.map((hex) => GROUNDS[quarters[quarterOf(hex)]!.letters[(rowOf(hex) % HALF) * HALF + (hex % HALF)]!]!);
  return { ground, help: Object.fromEntries(HEXES.filter((hex) => ground[hex] === 'helper').map((hex) => [hex, quarters[quarterOf(hex)]!.helper])) };
}

export const rowOf = (hex: number): number => Math.floor(hex / SIDE);
export const quarterOf = (hex: number): number => 2 * Math.floor(rowOf(hex) / HALF) + Math.floor((hex % SIDE) / HALF);

/** Every second row lies half a hex further to the right, so what is above or below depends on the row. */
const STEPS = (row: number): readonly (readonly [down: number, right: number])[] => {
  const right = row % 2;
  return [[0, 1], [1, right], [1, right - 1], [0, -1], [-1, right - 1], [-1, right]];
};

/** The next hex each of the six ways, or null where the map ends. The way back is three further on in the list. */
const AROUND: readonly (readonly (number | null)[])[] = HEXES.map((hex) =>
  STEPS(rowOf(hex)).map(([down, right]) => {
    const [row, column] = [rowOf(hex) + down, (hex % SIDE) + right];
    return row >= 0 && row < SIDE && column >= 0 && column < SIDE ? row * SIDE + column : null;
  }),
);
const NEXT_TO = AROUND.map((around) => around.filter((hex) => hex !== null));

export const WAYS = [0, 1, 2, 3, 4, 5] as const;
/** The hexes that touch this one. */
export const nextTo = (hex: number): readonly number[] => NEXT_TO[hex]!;
/** The hex that many steps straight away, or null if the map ends before that. */
export const stepsFrom = (hex: number, way: number, steps: number): number | null => {
  let at: number | null = hex;
  for (let step = 0; step < steps && at !== null; step++) at = AROUND[at]![way]!;
  return at;
};
export const isAtEdge = (hex: number): boolean => nextTo(hex).length < WAYS.length;

/** "C12": a letter for the column, and the number of the row. */
export const nameOfHex = (hex: number): string => `${String.fromCharCode(65 + (hex % SIDE))}${rowOf(hex) + 1}`;
/** The hex with this name, or null if there is none. */
export function hexNamed(name: string): number | null {
  const [, column, row] = /^([A-T])([1-9]|1\d|20)$/.exec(name) ?? [];
  return column && row ? (Number(row) - 1) * SIDE + column.charCodeAt(0) - 65 : null;
}
