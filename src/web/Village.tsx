import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Helper, Land } from '../shared/land';
import { HELPERS, HEXES, hexNamed, nameOfHex, rowOf, SIDE } from '../shared/land';
import type { Village } from '../shared/village';
import { FRIENDS, helpersNow, housesFor, isMover, mustBuild, placesFor, stepsIn, turnIn, villageAt, withStep } from '../shared/village';
import type { BoardProps, MiniBoardProps } from './Board';
import type { Box } from './camera';
import { useCamera } from './camera';
import { Picture } from './landmarks';
import { GROUNDS, SCENES } from './lands';
import { Icon } from './ui';
import { newMoves, paintOf } from './World';

// ---- Your turn so far ------------------------------------------------------------

/** What you picked: the words of your turn as far as you have come, and what you asked about. "C12 C13 harbour K3-?castles" has a house on its way to a lake. */
export const write = (words: readonly string[], asked = ''): string | null => (words.length > 0 || asked ? `${words.join(' ')}?${asked}` : null);

interface Turn {
  /** The table, with what you did so far. */
  readonly now: Village;
  readonly words: readonly string[];
  /** Those words without what you only began. */
  readonly done: readonly string[];
  /** Where you built, or moved a house to. */
  readonly drafted: readonly number[];
  readonly asked: string;
  /** The helper you called, who hasn't done anything yet, and the house they are moving. */
  readonly helper: Helper | null;
  readonly from: number | null;
  /** Where you can build, or the house can go, or which houses can move. Nowhere when it isn't your turn. */
  readonly places: readonly number[];
}

export function turnSoFar({ game, ply, onMove, picked }: BoardProps): Turn {
  const [said, asked = ''] = (picked ?? '').split('?') as [string, string?];
  const words = onMove ? said.split(' ').filter(Boolean) : [];
  const last = words.at(-1);
  const from = last?.endsWith('-') ? hexNamed(last.slice(0, -1)) : null;
  const helper = HELPERS.find((one) => one === (from === null ? last : words.at(-2))) ?? null;
  const done = words.slice(0, words.length - (from === null ? 0 : 1) - (helper === null ? 0 : 1));
  const steps = stepsIn(done)!;
  const now = steps.reduce(withStep, villageAt(game, ply));
  const places = !onMove || (!helper && mustBuild(now) === 0) ? [] : helper && isMover(helper) && from === null ? housesFor(now, helper) : placesFor(now, helper, from);
  return { now, words, done, drafted: steps.map(({ to }) => to).filter((hex) => hex in now.houses), asked, helper, from, places };
}

/** The words after a tap on one of those places. Once your three houses stand, the next landmark is called by itself: then using six in a row is only tapping on the map. */
function wordsWith({ now, words, helper, from }: Turn, hex: number): string[] {
  if (helper && isMover(helper) && from === null) return [...words, `${nameOfHex(hex)}-`];
  const done = from === null ? [...words, nameOfHex(hex)] : [...words.slice(0, -1), `${words.at(-1)}${nameOfHex(hex)}`];
  const after = withStep(now, { helper, from, to: hex });
  const ready = mustBuild(after) === 0 ? helpersNow(after) : [];
  const next = ready.find((one) => helper === null || HELPERS.indexOf(one) >= HELPERS.indexOf(helper)) ?? ready[0]; // Those you passed over come last.
  return next ? [...done, next] : done;
}

/** The words without the last thing you did. A house that was moved goes back into the air first. */
export function wordsBefore({ words, done, from }: Turn): readonly string[] {
  if (from !== null) return words.slice(0, -1);
  const [start, to] = done.at(-1)?.split('-') ?? [];
  return [...done.slice(0, -1), ...(to ? [`${start}-`] : [])];
}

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

/** The land on these hexes. Under a house it is bare. */
const Lands = memo(({ ground, houses, hexes }: Pick<Village, 'ground' | 'houses'> & { hexes: readonly number[] }) => (
  <>
    {GROUNDS.map((one) => {
      const here = hexes.filter((hex) => ground[hex] === one);
      const free = here.filter((hex) => !(hex in houses));
      return (
        here.length > 0 && (
          <g key={one} data-on={one}>
            <path className="area" d={onEach(here, HEX)} />
            {SCENES[one].map(({ looks, ...paint }, layer) => <path key={layer} {...paint} d={looks.map((shapes, look) => onEach(free.filter((hex) => (3 * hex + rowOf(hex)) % looks.length === look), ...shapes)).join('')} />)}
          </g>
        )
      );
    })}
    <path className="shine" d={onEach(hexes, 'm-9.3 5.3v-10.7l9.3-5.3l9.3 5.3')} />
    <path className="shade" d={onEach(hexes, 'm9.3-5.3v10.7l-9.3 5.3l-9.3-5.3')} />
  </>
));

/** The land of a card, as it looks on the map. */
export const LandOf = ({ card }: { card: Land }) => <svg aria-hidden="true" viewBox="93 58.4 34 45" preserveAspectRatio="xMidYMid slice"><Lands ground={HEXES.map(() => card)} houses={{}} hexes={HEXES.slice(60, 120)} /></svg>;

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
    <Picture of={of} x="-8.5" y={-8.8 - 1.8 * Math.max(0, tiles - 1)} width="17" height="17" />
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
/** The part of the map with all of these on it, and so much of what is around them. */
function around(hexes: readonly number[], more = 24): Box {
  const [xs, ys] = [0, 1].map((way) => hexes.map((hex) => middleOf(hex)[way]! + RIM)) as [number[], number[]];
  return { left: Math.max(0, Math.min(...xs) - more), top: Math.max(0, Math.min(...ys) - more), right: Math.min(MAP.width, Math.max(...xs) + more), bottom: Math.min(MAP.height, Math.max(...ys) + more) };
}
const REACH = 26; // Half a finger, in pixels.
const [APART, LANDS] = [230, 350]; // How long after each other new houses drop in, and how long that takes.

export function Countryside(props: BoardProps) {
  const { game, past, onMove, sending = false, onPick } = props;
  const turn = turnSoFar(props);
  const { now, words, done, drafted, asked, helper, from } = turn;
  const { ground, help, houses, seats } = now;
  const places = sending ? [] : turn.places;

  const special = HEXES.filter((hex) => ground[hex] === 'helper' || ground[hex] === 'castle');
  const isAsked = (hex: number): boolean => asked === (help[hex] ? `helper ${help[hex]}` : 'castles');
  /** How many friends can still come to a landmark. */
  const room = (hex: number): number => FRIENDS - Object.values(seats).filter(({ had }) => had.includes(hex)).length;
  const arrived = newMoves(props).flatMap((move) => turnIn(move)[1].map(({ to }) => to)).filter((hex) => hex in houses && !drafted.includes(hex));
  const apart = Math.min(APART, 1800 / arrived.length);

  const ask = (what: string): void => void onPick?.(write(words, what === asked ? '' : what));
  const choose = (hex: number): void => void onPick?.(write(wordsWith(turn, hex)));

  // The whole map is too small for a finger. So on your turn the camera goes to where you can build, and when it is over it goes back.
  const [pane, map] = [useRef<HTMLDivElement>(null), useRef<SVGSVGElement>(null)];
  const [camera, isClose] = useCamera(pane, map, MAP);
  const doing = onMove && !sending ? `${game.moves.length} ${helper} ${from}` : null;
  const inSight = (hex: number): boolean => camera.current!.shows(around([hex], HIGH / 2));
  useLayoutEffect(() => camera.current!.stay()); // The end of a game, or a friend's turn, needs other room than yours.
  const last = useRef({ doing, built: done.length });
  useEffect(() => {
    const isNew = last.current.doing !== doing || words.length === 0;
    const hasBuilt = last.current.built < done.length;
    last.current = { doing, built: done.length };
    if (doing === null) return camera.current!.look(props.from ? around(props.from.split(' ').map((name) => hexNamed(name)!)) : null);
    if (places.length === 0) return;
    const wait = words.length === 0 ? arrived.length * apart + LANDS + 400 : hasBuilt ? LANDS + 100 : 0; // First you see what the others did, or your own house land.
    if (isNew ? !camera.current!.shows(around(places)) : !places.some(inSight)) camera.current!.look(around(places), wait); // Within a turn it rather stands still, or it moves away from under your finger.
  }, [doing, words.length]);
  useEffect(() => {
    const show = ({ target }: Event): void => {
      const hex = hexNamed((target as HTMLElement).dataset.place!.split(' ')[1]!)!;
      if (!inSight(hex)) camera.current!.look(around([hex]));
    };
    pane.current!.addEventListener('wanted', show);
    return () => pane.current?.removeEventListener('wanted', show);
  }, []);

  const [aim, setAim] = useState<number | null>(null); // The place under your finger.
  const finger = useRef(false);
  const chosen = useRef({ hex: -1, at: 0 });
  const under = (event: PointerEvent): number | null => {
    const { x, y, scale } = camera.current!.spotAt(event);
    return nearest([...places, ...special, ...Object.keys(houses).map(Number)], [x - RIM, y - RIM], event.pointerType === 'mouse' ? WIDE / 2 : Math.max(WIDE / 2, REACH / scale));
  };
  const press = (event: PointerEvent): void => {
    finger.current = true;
    const hex = under(event);
    if (hex === chosen.current.hex && event.timeStamp - chosen.current.at < 500) return; // A double tap: the house is already there.
    if (camera.current!.down(event)) return event.stopPropagation();
    if (hex !== null && places.includes(hex) && camera.current!.fitsFinger) setAim(hex);
  };
  const lift = (event: PointerEvent): void => {
    setAim(null);
    if (!camera.current!.up(event)) return;
    const hex = under(event);
    const isSmall = !camera.current!.fitsFinger && event.pointerType !== 'mouse';
    if (hex !== null && places.includes(hex)) {
      if (isSmall) return camera.current!.closer(event);
      chosen.current = { hex, at: event.timeStamp };
      return choose(hex);
    }
    if (hex !== null) return ask(help[hex] ? `helper ${help[hex]}` : hex in houses ? `friend ${houses[hex]}` : 'castles');
    if (asked) ask('');
    else if (isSmall) camera.current!.closer(event);
  };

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
          camera.current!.up(event);
          setAim(null);
        }}
      >
        <svg ref={map} className="country" viewBox={`${-RIM} ${-RIM} ${MAP.width} ${MAP.height}`}>
          <rect className="board-side" x={-RIM} y={-RIM + 3} width={MAP.width} height={MAP.height - 3} rx="7" />
          <rect className="board-top" x={-RIM} y={-RIM} width={MAP.width} height={MAP.height - 3} rx="7" />
          <Lands ground={ground} houses={houses} hexes={HEXES} />
          <path className="seams" d={SEAMS} />
          {places.length > 0 && <><path className="around" d={onEach(places, HEX)} /><Lands ground={ground} houses={houses} hexes={places} /><path className="pale" d={onEach(places, HEX)} /></>}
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
          {typeof aim === 'number' && <path className="aim" d={onEach([aim], HEX)} />}
          {Object.entries(houses).map(([hex, player]) => {
            const order = arrived.indexOf(Number(hex));
            const look = Number(hex) === from ? 'lifted' : asked === `friend ${player}` ? 'beats' : undefined;
            return <Built key={`${hex} ${player}`} hex={Number(hex)} color={paintOf(game.players, player)!} after={drafted.includes(Number(hex)) ? 0 : order * apart} look={look} />;
          })}
          <Spots ground={ground} help={help} />
          {places.map((hex) => {
            const [x, y] = middleOf(hex);
            return (
              <rect
                key={hex}
                className="can"
                role="button"
                tabIndex={0}
                aria-label={`${ground[hex]} ${nameOfHex(hex)}`}
                x={x - 10}
                y={y - 8.7}
                width="20"
                height="17.4"
                onFocus={(event) => event.currentTarget.matches(':focus-visible') && !inSight(hex) && camera.current!.look(around([hex]))}
                onClick={({ detail }) => {
                  if (!finger.current || detail === 0) choose(hex); // A screen reader clicks without a finger.
                  finger.current = false;
                }}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  choose(hex);
                }}
              />
            );
          })}
        </svg>
      </div>
      {isClose ? (
        <button type="button" className="look" aria-label="See the whole map" onClick={() => camera.current!.look(null)}><Icon of="map" /></button>
      ) : (
        places.length > 0 && !hasMouse() && <button type="button" className="look" aria-label="See where you can build" onClick={() => camera.current!.approach(around(places))}><Icon of="closer" /></button>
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
