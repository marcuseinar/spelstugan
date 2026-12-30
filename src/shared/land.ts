/**
 * The countryside that villages are built in. The map is four of these landscapes, each of which can lie turned half around.
 * They are our own. A game only remembers which ones it has, so change nothing in them once friends have played there.
 * A server can have others (see its LANDSCAPES), and games on those bring them along.
 */

/** The places that help you, which the players know as landmarks. With the first five you build one more house, and with the others you move one. Each has a landscape of its own. */
export const HELPERS = ['oracle', 'farm', 'oasis', 'tower', 'tavern', 'barn', 'harbour', 'paddock'] as const;
export type Helper = (typeof HELPERS)[number];

/** What you can build on. */
export const LANDS = ['grass', 'forest', 'desert', 'flowers', 'canyon'] as const;
export type Land = (typeof LANDS)[number];
export type Ground = Land | 'lake' | 'mountain' | 'helper' | 'castle';

const GROUNDS: Readonly<Record<string, Ground>> = { g: 'grass', t: 'forest', d: 'desert', f: 'flowers', c: 'canyon', '~': 'lake', '^': 'mountain', '*': 'helper', '+': 'castle' };

const LANDSCAPES: Readonly<Record<Helper, string>> = {
  oracle: `ttgggccccc
           t^^gcc+ffc
           dd^^ccffft
           ddg^^^ff~t
           d*dgg^^~~t
           ddgggc^^tt
           ~~dggccftt
           t~~ffff+dd
           tt~gffffdd
           ttggcccddd`,
  farm: `ffttccf~~~
        ftt+fffg~~
        ccctfffgg~
        cc^^fttg~~
        ggg^^ttg~d
        gggddcccd~
        g*gdddccdd
        ddddgc^^dd
        ff~~g*c^tt
        fff~gctttt`,
  oasis: `ddd^ggggtf
            d*^^gggttf
            dd^^tgggtf
            d^^t~~~ttf
            cggg~cc~tt
            cgg~ctt^^c
            c+g~ttt^^c
            cc~ffff^fc
            cc~ffdd*df
            cc~fddddff`,
  tower: `ffggtt^^dd
            f~~gttd^^d
            ~~~~ggddff
            g~~ggg*fff
            ggftttccff
            ff^ttccccc
            ff^^d+~~cc
            t*ddc~~~~c
            ttdddc~~~g
            ttddcccggg`,
  tavern: `ggg~~ffftt
        ggg~fff^^t
        f*gggffd^c
        ffftt+ddcc
        cfffttddd~
        c^ftttdd~~
        cc^^ttggcc
        ccdd~~ggcc
        ccd~~dgg*t
        cdddddgttt`,
  barn: `cgg^ttttdd
           cg^^ttt*dd
           ccggtttffd
           ccc~~~fffc
           gg~~~~~ffc
           ggg~~g~~cc
           g+ff~~~tcc
           dddfffttcc
           dddgff^t*d
           ddggf^^tdd`,
  harbour: `~~~ctttfff
         ~~~ctttfff
         ~~ccggtfff
         ~ccgggf^^f
         ~~*gggc^dd
         ~~ffcc+ddd
         ~~dffcccdd
         ~ddttccgdd
         ggdtt^gg+t
         gddt^^ggtt`,
  paddock: `ddddggccct
          dd*gggc+tt
          ~~~tggcggt
          ttt~~cggg^
          tttff~gg^^
          fttff~~gf^
          ffddfff~~f
          fd*cccddf~
          f^^tcccdd~
          f^ttcccddd`,
};

// ---- The map -----------------------------------------------------------------

/** How many hexes there are in a row, and how many rows. Hexes are counted row by row, from 0. */
export const SIDE = 20;
const HALF = SIDE / 2;
export const HEXES = Array.from({ length: SIDE * SIDE }, (_, hex) => hex);

/** "farm" is ours, and "farm=ggt~d…" brings its hundred letters along. Either can lie turned: "farm-turned". */
const WRITTEN = /^(\w+)(?:=([gtdfc~^*+]{100}))?(-turned)?$/;

/** The landscapes a server can deal: its own if they are all in there, one for each place, and otherwise ours. */
export function landscapesIn(own = ''): readonly string[] {
  const some = own.trim().split(/\s+/);
  const isWhole = some.length === HELPERS.length && HELPERS.every((helper) => some.some((one) => WRITTEN.exec(one)?.[1] === helper));
  return isWhole ? some : HELPERS;
}

/** What lies on every hex, and what can help you where, for the four landscapes of a map: "harbour farm paddock-turned tavern". */
export function mapOf(landscapes: string): { readonly ground: Ground[]; readonly help: Record<number, Helper> } {
  const quarters = landscapes.split(' ').map((one) => {
    const [, name, brought, turned] = WRITTEN.exec(one)!;
    const helper = name as Helper;
    const letters = [...(brought ?? LANDSCAPES[helper].replace(/\s/g, ''))];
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
