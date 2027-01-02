import type { CSSProperties, PointerEvent, SVGAttributes } from 'react';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { playerOf } from '../shared/game';
import type { Helper, Land } from '../shared/land';
import { HELPERS, HEXES, hexNamed, nameOfHex, rowOf, SIDE } from '../shared/land';
import type { Village } from '../shared/village';
import { actionsIn, changedIn, FRIENDS, helpersNow, housesFor, isMover, mustBuild, placesFor, stepsIn, turnIn, villageAt, withStep } from '../shared/village';
import type { BoardProps, MiniBoardProps } from './Board';
import type { Box, Spot } from './camera';
import { useCamera } from './camera';
import { GROUNDS, LIES, painted } from './painted';
import { Icon } from './ui';
import { newMoves, paintOf } from './World';

// ---- Your turn so far ------------------------------------------------------------

/** What you picked: the words of your turn as far as you have come, and what you asked about. "C12 C13 barn K3-?castles" has a house in the air. */
export const write = (words: readonly string[], asked = ''): string | null => (words.length > 0 || asked ? `${words.join(' ')}?${asked}` : null);

/** What lets you build or move a house: a landmark, or your card when it is null. */
export type Way = Helper | null;

interface Turn {
  /** The table, with what you did so far. */
  readonly now: Village;
  readonly words: readonly string[];
  /** Those words without the house in the air. */
  readonly done: readonly string[];
  /** Where you built, or moved a house to. */
  readonly drafted: readonly number[];
  /** The landmarks that the last thing you did cost you. */
  readonly lost: readonly Helper[];
  readonly asked: string;
  /** The house in the air. */
  readonly from: number | null;
  /** All you can tap on your turn, and in which ways: where a house can go, and your houses that can move. */
  readonly ways: ReadonlyMap<number, readonly Way[]>;
  /** What you tapped that can be done in more than one way, until you choose. */
  readonly open: number | null;
  /** Whether your card still asks for houses, but its land has no room. */
  readonly isFull: boolean;
}

export function turnSoFar({ game, ply, part, onMove, picked }: BoardProps): Turn {
  const [said, asked = ''] = (picked ?? '').split('?') as [string, string?];
  const words = onMove ? said.split(' ').filter(Boolean) : [];
  const last = words.at(-1);
  const from = last?.endsWith('-') ? hexNamed(last.slice(0, -1)) : null;
  const done = from === null ? words : words.slice(0, -2);
  const steps = stepsIn(done)!;
  const before = steps.slice(0, -1).reduce(withStep, villageAt(game, ply, part));
  const now = steps.slice(-1).reduce(withStep, before);
  const ways = new Map<number, Way[]>();
  const add = (way: Way, hexes: readonly number[]): void => hexes.forEach((hex) => ways.set(hex, [...(ways.get(hex) ?? []), way]));
  const mover = from === null ? null : (words.at(-2) as Helper);
  const asks = onMove !== undefined && !mover && mustBuild(now) > 0;
  if (mover) add(mover, placesFor(now, mover, from));
  if (asks) add(null, placesFor(now, null));
  const isFull = asks && ways.size === 0;
  for (const helper of onMove ? helpersNow(now) : []) {
    if (isMover(helper)) add(helper, housesFor(now, helper).filter((hex) => hex !== from));
    else if (!mover) add(helper, placesFor(now, helper));
  }
  const open = asked.startsWith('ways ') ? hexNamed(asked.slice(5)) : null;
  return { now, words, done, drafted: steps.map(({ to }) => to).filter((hex) => hex in now.houses), lost: changedIn(before, now).lost, asked, from, ways, open, isFull };
}

/** The words without the last thing you did. A house that was moved goes back into the air first. */
export function wordsBefore({ done, from }: Turn): readonly string[] {
  if (from !== null) return done;
  const [start, to] = done.at(-1)!.split('-');
  return to ? [...done.slice(0, -1), `${start}-`] : done.slice(0, HELPERS.some((one) => one === done.at(-2)) ? -2 : -1);
}

/** "your card, farm or tavern" */
export const eitherOf = (ways: readonly Way[]): string => `your ${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(ways.map((way) => way ?? 'card'))}`;
export const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

// ---- The map -------------------------------------------------------------------------

type Middle = readonly [x: number, y: number];
const [WIDE, HIGH, RIM] = [20, 23.1, 8]; // A hex, which stands on one of its corners, and the cardboard around the map.
const hasMouse = (): boolean => matchMedia('(pointer: fine)').matches;
const MAP = { width: WIDE * (SIDE + 0.5) + 2 * RIM, height: HIGH * (0.75 * SIDE + 0.25) + 2 * RIM, place: WIDE, closest: 84 / WIDE };
const HEX = `m0${-HIGH / 2}l10 ${HIGH / 4}v${HIGH / 2}l-10 ${HIGH / 4}l-10 ${-HIGH / 4}v${-HIGH / 2}z`;
const middleOf = (hex: number): Middle => [WIDE * ((hex % SIDE) + 0.5 + (rowOf(hex) % 2) / 2), HIGH * (0.5 + 0.75 * rowOf(hex))];
/** The same shapes on each of these hexes, drawn from the middle. */
const onEach = (hexes: readonly number[], ...shapes: readonly string[]): string => hexes.map((hex) => shapes.map((shape) => `M${middleOf(hex).map((one) => one.toFixed(1)).join(' ')}${shape}`).join('')).join('');

/** Where one landscape of ten by ten ends and the next begins. */
const SEAMS = `M200 ${HIGH / 4}${`v${HIGH / 2}l10 ${HIGH / 4}v${HIGH / 2}l-10 ${HIGH / 4}`.repeat(SIDE / 2)}M0 ${7.75 * HIGH}${`l10 ${-HIGH / 4}l10 ${HIGH / 4}`.repeat(SIDE)}l10 ${-HIGH / 4}`;

/** By chance, but always the same. */
const chance = (hex: number): number => Math.imul(hex + 1, 0x9e3779b1) >>> 24;

/** The land on these hexes: plain at first, and painted as soon as the pictures are here. */
const Lands = memo(({ ground, hexes }: Pick<Village, 'ground'> & { hexes: readonly number[] }) => (
  <>
    {GROUNDS.map((one) => {
      const [here, lies] = [hexes.filter((hex) => ground[hex] === one), LIES[one]];
      return (
        <g key={one} data-on={one}>
          <path className="area" d={onEach(here, HEX)} />
          {here.map((hex) => <image key={hex} href={painted(one)} transform={`translate(${middleOf(hex)}) ${lies[chance(hex) % lies.length]}`} x={-0.51 * WIDE} y={-0.51 * HIGH} width={1.02 * WIDE} height={1.02 * HIGH} />)}
        </g>
      );
    })}
    <path className="shine" d={onEach(hexes, 'm-9.3 5.3v-10.7l9.3-5.3l9.3 5.3')} />
    <path className="shade" d={onEach(hexes, 'm9.3-5.3v10.7l-9.3 5.3l-9.3-5.3')} />
  </>
));

/** The land of a card, as it looks on the map. */
export const LandOf = ({ card }: { card: Land }) => <svg aria-hidden="true" viewBox="93 58.4 34 45" preserveAspectRatio="xMidYMid slice"><Lands ground={HEXES.map(() => card)} hexes={HEXES.slice(60, 120)} /></svg>;

/** What friends can point at: "forest C12", or "harbour G8". */
const Spots = memo(({ ground, help }: Pick<Village, 'ground' | 'help'>) =>
  HEXES.map((hex) => {
    const [x, y] = middleOf(hex);
    return <rect key={hex} data-place={`${help[hex] ?? ground[hex]} ${nameOfHex(hex)}`} fill="none" x={x - 10} y={y - 8.7} width="20" height="17.4" />;
  }),
);

/** A landmark, on as many tiles as there are. Without any it is only printed on the map. */
export const Tile = ({ of, tiles }: { of: Helper | 'castle'; tiles: number }) => (
  <g className={`landmark${of === 'castle' ? ' stands' : tiles === 0 ? ' spent' : ''}`}>
    {tiles > 0 && <path className="thick" d={`M0 1.8${HEX}`} />}
    {Array.from({ length: Math.max(1, tiles) }, (_, tile) => <path key={tile} d={`M0 ${-1.8 * tile}${HEX}`} />)}
    <image href={painted(of)} x="-9.5" y={-9.7 - 1.8 * Math.max(0, tiles - 1)} width="19" height="19" />
  </g>
);

/** A wooden one, from its corner. */
export const House = () => (
  <>
    <path className="edge" d="M-6.6-1.2L-1.7-6L2.5-8.5L7.2-3.5V3.4L3.3 6H-6.6z" />
    <path d="M-6.6-1.2L-1.7-6L3.3-1.2V6H-6.6z" />
    <path className="side" d="M3.3-1.2L7.2-3.5V3.4L3.3 6z" />
    <path className="slope" d="M-1.7-6L2.5-8.5L7.2-3.5L3.3-1.2z" />
  </>
);

/** A house that you didn't see being built drops in, after so many others. It does so only once: your own don't when your turn is over. */
function Built({ hex, color, after, look }: { hex: number; color: string; after: number; look: string | undefined }) {
  const [drops, setDrops] = useState(after >= 0);
  return (
    <g className="house" transform={`translate(${middleOf(hex)})`} style={{ color, '--after': `${Math.max(0, after)}ms` } as CSSProperties}>
      <g className={look}><path className="shadow" d="M-6.6 6h9.9l3.9-2.6l4.3 2.2l-5.2 3.4h-9.6z" /><g className={drops ? 'drops' : undefined} onAnimationEnd={() => setDrops(false)}><House /></g></g>
    </g>
  );
}

const far = ([toX, toY]: Middle, [x, y]: Middle): number => Math.hypot(toX - x, toY - y);
/** The one of these hexes that is nearest, unless that is too far away. */
function nearest(hexes: readonly number[], at: Middle, reach: number): number | null {
  const best = hexes.reduce<number | null>((one, other) => (one === null || far(middleOf(other), at) < far(middleOf(one), at) ? other : one), null);
  return best !== null && far(middleOf(best), at) < reach ? best : null;
}
/** The middle of a hex as the camera counts, from the corner of the cardboard. */
const spotOf = (hex: number): Spot => ({ x: middleOf(hex)[0] + RIM, y: middleOf(hex)[1] + RIM });
/** The part of the map with all of these on it, and so much of what is around them. */
function around(hexes: readonly number[], more = 24): Box {
  const [xs, ys] = [hexes.map((hex) => spotOf(hex).x), hexes.map((hex) => spotOf(hex).y)];
  return { left: Math.max(0, Math.min(...xs) - more), top: Math.max(0, Math.min(...ys) - more), right: Math.min(MAP.width, Math.max(...xs) + more), bottom: Math.min(MAP.height, Math.max(...ys) + more) };
}
/** How large the landmarks are that can build on a place, and where they go in it: none of them, one, up to four. */
const SPOTS: readonly (readonly [size: number, spots: readonly Middle[]])[] = [[0, []], [14, [[0, 0]]], [9.6, [[-4.6, 0], [4.6, 0]]], [9, [[-4.5, -3.8], [4.5, -3.8], [0, 4.4]]], [9, [[-4.5, -4.3], [4.5, -4.3], [-4.5, 4.3], [4.5, 4.3]]]];
const REACH = 26; // Half a finger, in pixels.
const CHOICE = 11; // Half of what you can choose in a ring.
interface Ring {
  readonly hex: number;
  /** How large a choice is, against a hex as wide as a finger. */
  readonly size: number;
  readonly choices: readonly (readonly [way: Way, spot: Middle])[];
}
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8].map((eighth) => (eighth * Math.PI) / 8);
/** The ways to choose from around a hex, each as large as a finger: above yours, and turned or moved away only as far as it takes to have them all in sight. */
function ringAround(hex: number, ways: readonly Way[], size: number, { left, top, right, bottom }: Box): Ring {
  const reach = CHOICE * size;
  const [x, y] = middleOf(hex);
  const rings = [1, 1.3, 1.7, 2.2, 3, 4].flatMap((more) => {
    const far = more * (HIGH / 2 + 2 + 1.1 * reach);
    const step = 2 * Math.asin((1.06 * reach) / far); // They only just don't touch.
    return (step * ways.length > 2 * Math.PI ? [] : TURNS).map((turn) => ways.map((way, index) => {
      const angle = turn + (index - (ways.length - 1) / 2) * step;
      return [way, [x + far * Math.sin(angle), y - far * Math.cos(angle)]] as const;
    }));
  });
  /** How far out of sight the worst of them is. */
  const beyond = (choices: Ring['choices']): number => Math.max(0, ...choices.map(([, [toX, toY]]) => reach + Math.max(left - toX - RIM, top - toY - RIM, toX + RIM - right, toY + RIM - bottom)));
  return { hex, size, choices: rings.reduce((best, one) => (beyond(one) < beyond(best) ? one : best)) };
}
const [APART, LANDS] = [230, 350]; // How long after each other new houses drop in, and how long that takes.

export function Countryside(props: BoardProps) {
  const { game, ply, part, past, onMove, sending = false, tips = false, onPick } = props;
  const turn = turnSoFar(props);
  const { now, words, done, drafted, asked, from, open } = turn;
  const { ground, help, houses, seats, player } = now;
  const ways = sending ? new Map<number, readonly Way[]>() : turn.ways;
  const places = [...ways.keys()].filter((hex) => !(hex in houses));
  const [yours, others] = [places.filter((hex) => ways.get(hex)!.includes(null)), places.filter((hex) => !ways.get(hex)!.includes(null))]; // Where your card lets you build, and only a landmark.

  const special = HEXES.filter((hex) => ground[hex] === 'helper' || ground[hex] === 'castle');
  const isAsked = (hex: number): boolean => asked === (help[hex] ? `helper ${help[hex]}` : 'castles');
  /** How many friends can still come to a landmark. */
  const room = (hex: number): number => FRIENDS - Object.values(seats).filter(({ had }) => had.includes(hex)).length;
  const made = part === undefined ? newMoves(props).flatMap((move) => turnIn(move)[1]) : (actionsIn(game.moves[ply - 1]!)[part - 1] ?? []);
  const arrived = made.map(({ to }) => to).filter((hex) => hex in houses && !drafted.includes(hex));
  const moved = past ? made.flatMap(({ from }) => (from === null || from in houses ? [] : from)) : []; // From here.
  const apart = Math.min(APART, 1800 / arrived.length);

  const ask = (what: string): void => onPick?.(write(words, what === asked ? '' : what));
  /** Builds a house, or lifts one of yours, or puts down the one in the air. */
  const choose = (hex: number, way: Way): void => onPick?.(write([...done, ...(way ? [way] : []), hex in houses ? `${nameOfHex(hex)}-` : `${from === null ? '' : `${nameOfHex(from)}-`}${nameOfHex(hex)}`]));
  /** You tap what you want. Only when there is more than one way to do that you have to choose. */
  const tapped = (hex: number): void => {
    const here = ways.get(hex);
    if (here?.length === 1) return choose(hex, here[0]!);
    if (here) return ask(`ways ${nameOfHex(hex)}`);
    if (from !== null) return onPick?.(write(done)); // It stays where it was.
    ask(help[hex] ? `helper ${help[hex]}` : hex in houses ? `friend ${houses[hex]}` : 'castles');
  };

  // The whole map is too small for a finger. So on your turn the camera goes to where you can build, and when it is over it goes back.
  const [pane, map] = [useRef<HTMLDivElement>(null), useRef<SVGSVGElement>(null)];
  const [camera, seen] = useCamera(pane, map, MAP);
  const goal = yours.length > 0 ? yours : places; // First where your card lets you build, and after that all that your landmarks can do.
  const doing = onMove && !sending ? `${game.moves.length} ${mustBuild(now) > 0}` : null;
  const inSight = (hex: number): boolean => camera.current!.shows(around([hex], HIGH / 2));
  useLayoutEffect(() => camera.current!.stay()); // The end of a game, or a friend's turn, needs other room than yours.
  const looked = part === undefined ? null : `${ply} ${part}`; // Which action you look back at.
  const last = useRef({ doing, from, built: done.length, looked });
  useEffect(() => {
    const isNew = last.current.doing !== doing || words.length === 0 || (from !== null && from !== last.current.from);
    const hasBuilt = last.current.built < done.length;
    const wasLooking = last.current.looked !== null;
    last.current = { doing, from, built: done.length, looked };
    if (looked !== null) {
      const there = [...arrived, ...moved];
      if (wasLooking && camera.current!.showsAll) return; // You asked for the whole map, and keep it while you go on looking back.
      if (there.length > 0 && !camera.current!.shows(around(there))) camera.current!.look(around(there));
      return;
    }
    if (doing === null) return camera.current!.look(props.from ? around(props.from.split(' ').map((name) => hexNamed(name)!)) : null);
    if (isNew ? goal.length > 0 && camera.current!.shows(around(goal)) : places.some(inSight)) return; // Within a turn it rather stands still, or it moves away from under your finger.
    if (wasLooking) camera.current!.look(null);
    const wait = words.length === 0 ? arrived.length * apart + LANDS + 400 : hasBuilt ? LANDS + 100 : 0; // First you see what the others did, or your own house land.
    if (goal.length > 0) camera.current!.look(around(goal), wait);
  }, [doing, words.length, looked]);
  useEffect(() => {
    const show = ({ target }: Event): void => {
      const hex = hexNamed((target as HTMLElement).dataset.place!.split(' ')[1]!)!;
      if (!inSight(hex)) camera.current!.look(around([hex]));
    };
    pane.current!.addEventListener('wanted', show);
    return () => pane.current?.removeEventListener('wanted', show);
  }, []);

  const [ring, setRing] = useState<Ring | null>(null);
  useLayoutEffect(() => {
    if (open === null || !ways.has(open)) return setRing(null);
    camera.current!.keep(around([open]));
    const { sight, finger } = camera.current!;
    setRing(ringAround(open, ways.get(open)!, finger, sight));
  }, [open, ways.size, seen]); // Also after you moved the map, or folded your phone.

  const [aim, setAim] = useState<number | null>(null); // The place under your finger.
  const touched = useRef(-Infinity); // When a finger last came or went.
  const byFinger = (): boolean => performance.now() - touched.current < 1000;
  const tap = useRef({ x: 0, y: 0, at: 0 }); // The last one that did something.
  useEffect(() => {
    if (ring && !byFinger()) map.current!.querySelector<SVGElement>('.way')!.focus({ preventScroll: true }); // For a keyboard, and for a screen reader.
  }, [ring]);
  const under = (event: PointerEvent): number | null => {
    const { x, y, scale } = camera.current!.spotAt(event);
    const all = tips ? [...places, ...special, ...Object.keys(houses).map(Number)] : [...ways.keys()]; // Without tips the rest has nothing to tell.
    return nearest(all, [x - RIM, y - RIM], event.pointerType === 'mouse' ? WIDE / 2 : Math.max(WIDE / 2, REACH / scale));
  };
  const press = (event: PointerEvent): void => {
    touched.current = performance.now();
    if (event.timeStamp - tap.current.at < 400 && Math.hypot(event.clientX - tap.current.x, event.clientY - tap.current.y) < REACH) return; // A double tap: what you wanted is already done.
    if (camera.current!.down(event) || open !== null) return event.stopPropagation(); // It doesn't point at anything.
    const hex = under(event);
    if (hex !== null && ways.has(hex) && camera.current!.fitsFinger) setAim(hex);
  };
  const lift = (event: PointerEvent): void => {
    touched.current = performance.now();
    setAim(null);
    if (!camera.current!.up(event, open === null ? undefined : Infinity)) return; // In a ring you can take your time.
    const hex = under(event);
    const isSmall = !camera.current!.fitsFinger && event.pointerType !== 'mouse';
    if (isSmall && open === null && (hex === null ? !asked : ways.has(hex))) return camera.current!.closer(event);
    tap.current = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    if (open !== null) {
      const way = (event.target as Element).closest<SVGElement>('[data-way]')?.dataset.way;
      return way === undefined ? ask('') : choose(open, (way || null) as Way);
    }
    if (hex !== null) return tapped(hex);
    if (from !== null || asked) onPick?.(write(done));
  };
  /** What makes a part of the map a button for a keyboard, and for a screen reader, which clicks without a finger. The map itself hears of fingers, and an iPhone can send two clicks after them. */
  const button = (label: string, act: () => void): SVGAttributes<SVGElement> => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: ({ detail }) => {
      if (detail === 0 || !byFinger()) act();
    },
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      act();
    },
  });

  return (
    <>
      <div
        ref={pane}
        className={`map village${past ? ' past' : ''}`}
        role="group"
        aria-label="The map"
        onPointerDown={press}
        onPointerMove={(event) => camera.current!.move(event) && setAim(null)}
        onPointerUp={lift}
        onPointerCancel={(event) => {
          touched.current = performance.now();
          camera.current!.up(event);
          setAim(null);
        }}
      >
        <svg ref={map} className="country" viewBox={`${-RIM} ${-RIM} ${MAP.width} ${MAP.height}`}>
          <rect className="board-side" x={-RIM} y={-RIM + 3} width={MAP.width} height={MAP.height - 3} rx="7" />
          <rect className="board-top" x={-RIM} y={-RIM} width={MAP.width} height={MAP.height - 3} rx="7" />
          <Lands ground={ground} hexes={HEXES} />
          <path className="seams" d={SEAMS} />
          {places.length > 0 && (
            <>
              <path className="around with" d={onEach(others, HEX)} />
              <path className="around" d={onEach(yours, HEX)} />
              <Lands ground={ground} hexes={places} />
              <path className="pale" d={onEach(places, HEX)} />
              {places.map((hex) => {
                const [[x, y], helpers] = [middleOf(hex), ways.get(hex)!.filter((way) => way !== null)];
                const [size, spots] = SPOTS[helpers.length]!;
                return helpers.map((helper, index) => <image key={`${hex} ${helper}`} href={painted(helper)} x={x + spots[index]![0] - size / 2} y={y + spots[index]![1] - size / 2} width={size} height={size} />);
              })}
            </>
          )}
          {special.map((hex) => {
            const [x, y] = middleOf(hex);
            const of = help[hex] ?? 'castle';
            return (
              <g key={hex} className={isAsked(hex) ? 'beats' : undefined} transform={`translate(${x} ${y}) scale(0.9)`}>
                <Tile of={of} tiles={of === 'castle' ? 1 : room(hex)} />
              </g>
            );
          })}
          {game.players.map((player) => <path key={player} className="plots" style={{ color: paintOf(game.players, player) }} d={onEach([...arrived, ...drafted].filter((hex) => houses[hex] === player), HEX)} />)}
          {moved.length > 0 && <path className="plots moved" style={{ color: paintOf(game.players, playerOf(game, ply - 1)) }} d={onEach(moved, HEX)} />}
          {typeof aim === 'number' && <path className="aim" d={onEach([aim], HEX)} />}
          {Object.entries(houses).map(([hex, player]) => {
            const order = arrived.indexOf(Number(hex));
            const look = Number(hex) === from ? 'lifted' : ways.has(Number(hex)) ? 'moves' : asked === `friend ${player}` ? 'beats' : undefined;
            return <Built key={`${hex} ${player}`} hex={Number(hex)} color={paintOf(game.players, player)!} after={drafted.includes(Number(hex)) ? 0 : order * apart} look={look} />;
          })}
          <Spots ground={ground} help={help} />
          {[...ways].map(([hex, here]) => {
            const [x, y] = middleOf(hex);
            const label = hex in houses ? `Move your house on ${nameOfHex(hex)}` : `${ground[hex]} ${nameOfHex(hex)}${here.some((way) => way !== null) ? `, with ${eitherOf(here)}` : ''}`;
            return <rect key={hex} className="can" {...button(label, () => tapped(hex))} x={x - 10} y={y - 8.7} width="20" height="17.4" onFocus={(event) => event.currentTarget.matches(':focus-visible') && !inSight(hex) && camera.current!.look(around([hex]))} />;
          })}
          {ring && ring.hex === open && (
            <g className="choices" onKeyDown={({ key }) => key === 'Escape' && ask('')}>
              <rect className="dim" x={-RIM} y={-RIM} width={MAP.width} height={MAP.height} rx="7" />
              <path className="open" d={onEach([ring.hex], HEX)} />
              {ring.hex in houses && <g className="house" transform={`translate(${middleOf(ring.hex)})`} style={{ color: paintOf(game.players, player) }}><House /></g>}
              {ring.choices.map(([way, spot]) => (
                <g key={way} transform={`translate(${spot}) scale(${ring.size})`}>
                  <g className={way ? 'way with' : 'way'} data-way={way ?? ''} {...button(capital(eitherOf([way])), () => choose(ring.hex, way))}>
                    <circle r={CHOICE} />
                    {way ? <image href={painted(way)} x="-9" y="-9" width="18" height="18" /> : <g className="house" style={{ color: paintOf(game.players, player) }}><House /></g>}
                  </g>
                </g>
              ))}
            </g>
          )}
        </svg>
      </div>
      {seen.isClose ? (
        <button type="button" className="look" aria-label="See the whole map" onClick={() => camera.current!.look(null)}><Icon of="map" /></button>
      ) : (
        places.length > 0 && !hasMouse() && <button type="button" className="look" aria-label="See where you can build" onClick={() => camera.current!.approach(around(goal))}><Icon of="closer" /></button>
      )}
    </>
  );
}

/** Good enough for a small picture: a square for every hex, and a dot for every house. */
export function MiniCountryside({ game }: MiniBoardProps) {
  const { ground, houses } = villageAt(game, game.moves.length);
  return (
    <svg className="mini-board village" aria-hidden="true" viewBox={`${(MAP.width - MAP.height) / 2} 0 ${MAP.height - 2 * RIM} ${MAP.height - 2 * RIM}`}>
      {[...GROUNDS, 'helper', 'castle'].map((one) => <path key={one} data-on={one} className="area" d={onEach(HEXES.filter((hex) => ground[hex] === one), 'm-10.2-8.8h20.4v17.6h-20.4z')} />)}
      {Object.entries(houses).map(([hex, player]) => {
        const [cx, cy] = middleOf(Number(hex));
        return <circle key={hex} cx={cx} cy={cy} r="10" fill={paintOf(game.players, player)} />;
      })}
    </svg>
  );
}
