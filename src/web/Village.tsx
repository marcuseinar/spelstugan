import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { memo, useId, useRef, useState } from 'react';
import type { Ground, Helper, Land } from '../shared/land';
import { HELPERS, HEXES, hexNamed, nameOfHex, rowOf, SIDE } from '../shared/land';
import type { Village } from '../shared/village';
import { FRIENDS, housesFor, isMover, mustBuild, placesFor, stepsIn, totalOf, turnIn, villageAt, withStep } from '../shared/village';
import type { BoardProps, MiniBoardProps } from './Board';
import { Picture } from './landmarks';
import { Friend, newMoves, paintOf } from './World';

// ---- Your turn so far ------------------------------------------------------------

/** What you picked: the words of your turn as far as you have come, and what you asked about. "C12 C13 harbour K3-?castles" has a house on its way to a lake. */
export const write = (words: readonly string[], asked = ''): string | null => (words.length > 0 || asked ? `${words.join(' ')}?${asked}` : null);

interface Turn {
  /** The table, with what you did so far. */
  readonly now: Village;
  readonly words: readonly string[];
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
  const steps = stepsIn(words.slice(0, words.length - (from === null ? 0 : 1) - (helper === null ? 0 : 1)))!;
  const now = steps.reduce(withStep, villageAt(game, ply));
  const places = !onMove || (!helper && mustBuild(now) === 0) ? [] : helper && isMover(helper) && from === null ? housesFor(now, helper) : placesFor(now, helper, from);
  return { now, words, drafted: steps.map(({ to }) => to).filter((hex) => hex in now.houses), asked, helper, from, places };
}

/** The words after a tap on one of those places. */
const wordsWith = ({ words, helper, from }: Turn, hex: number): string[] => {
  if (from !== null) return [...words.slice(0, -1), `${words.at(-1)}${nameOfHex(hex)}`];
  return [...words, `${nameOfHex(hex)}${helper && isMover(helper) ? '-' : ''}`];
};

/** The words without the last thing you did. A house that was moved goes back into the air first. */
export const wordsBefore = (words: readonly string[]): string[] => {
  const [from, to] = words.at(-1)!.split('-');
  return [...words.slice(0, -1), ...(to ? [`${from}-`] : [])];
};

// ---- The map -------------------------------------------------------------------------

type Spot = readonly [x: number, y: number];
const [WIDE, HIGH, MARGIN] = [20, 23.1, 2]; // A hex, which stands on one of its corners, and the room around the map.
const [MAP_WIDE, MAP_HIGH] = [WIDE * (SIDE + 0.5) + 2 * MARGIN, HIGH * (0.75 * SIDE + 0.25) + 2 * MARGIN];
const HEX = `m0${-HIGH / 2}l10 ${HIGH / 4}v${HIGH / 2}l-10 ${HIGH / 4}l-10 ${-HIGH / 4}v${-HIGH / 2}z`;
const middleOf = (hex: number): Spot => [WIDE * ((hex % SIDE) + 0.5 + (rowOf(hex) % 2) / 2), HIGH * (0.5 + 0.75 * rowOf(hex))];
/** The same shape on each of these hexes, drawn from the middle. */
const onEach = (hexes: readonly number[], shape: string): string => hexes.map((hex) => `M${middleOf(hex).map((one) => one.toFixed(1)).join(' ')}${shape}`).join('');

/** What you see on each land, so that you don't only know it by its colour. */
export const SIGNS: Readonly<Partial<Record<Ground, string>>> = {
  grass: 'm-5-1l1.6 3l1.6-3m3.4 4l1.6 3l1.6-3m-3.8-9l1.3 2.6l1.3-2.6',
  forest: 'm-3.6-6.5l3.6 7.6h-7.2zm7.4 4.6l3.6 7.6h-7.2z',
  desert: 'm0 5.8v-11m0 7h-2q-1.7 0-1.7-1.7v-2m3.7 1.5h2q1.7 0 1.7-1.7v-2',
  flowers: 'm-4.4-5.2v2.6m-1.3-1.3h2.6m7.3.6v2.6m-1.3-1.3h2.6m-7.1 4.5v2.6m-1.3-1.3h2.6',
  canyon: 'm-7.8 5.4l1.5-5.4h4.3l1.5 5.4zm8.4 0l1.3-9.8h4.3l1.4 9.8z',
  lake: 'm-5.5-1.5q1.8-2.4 3.6 0t3.6 0m-3.2 5.5q1.8-2.4 3.6 0t3.6 0',
  mountain: 'm-8 5.8l6.4-12l3 5.2l1.8-2.6l5 9.4z',
};
const GROUNDS = ['grass', 'forest', 'desert', 'flowers', 'canyon', 'lake', 'mountain'] as const;

/** Where one landscape of ten by ten ends and the next begins. */
const SEAMS = `M200 ${HIGH / 4}${`v${HIGH / 2}l10 ${HIGH / 4}v${HIGH / 2}l-10 ${HIGH / 4}`.repeat(SIDE / 2)}M0 ${7.75 * HIGH}${`l10 ${-HIGH / 4}l10 ${HIGH / 4}`.repeat(SIDE)}l10 ${-HIGH / 4}`;

/** The land on these hexes. Under a house it is bare. */
const Lands = memo(({ ground, houses, hexes }: Pick<Village, 'ground' | 'houses'> & { hexes: readonly number[] }) => (
  <>
    {GROUNDS.map((one) => {
      const here = hexes.filter((hex) => ground[hex] === one);
      return here.length > 0 && <g key={one} data-on={one}><path className="area" d={onEach(here, HEX)} /><path className="sign" d={onEach(here.filter((hex) => !(hex in houses)), SIGNS[one]!)} /></g>;
    })}
    <path className="grid" d={onEach(hexes, HEX)} />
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

export const House = () => <><path d="M3-7.3h2.4v5h-2.4zM-7.7-.4L0-7.7l7.7 7.3H5.5V6.6H-5.5V-.4z" /><path className="door" d="M-1.6 6.6V2.2h3.2v4.4z" /></>;

/** A house that you didn't see being built drops in, after so many others. It does so only once: your own don't when your turn is over, and none do under the loupe. */
function Built({ hex, color, after, look }: { hex: number; color: string; after: number; look: string | undefined }) {
  const [drops, setDrops] = useState(after >= 0);
  return (
    <g className="house" transform={`translate(${middleOf(hex)})`} style={{ color, '--after': `${after * 260}ms` } as CSSProperties}>
      <g className={look}><g className={drops ? 'drops' : undefined} onAnimationEnd={() => setDrops(false)}><House /></g></g>
    </g>
  );
}

const far = ([toX, toY]: Spot, [x, y]: Spot): number => Math.hypot(toX - x, toY - y);
/** Where on the map a finger is. */
const spotOf = ({ currentTarget, clientX, clientY }: MouseEvent): Spot => {
  const { left, top, width } = currentTarget.getBoundingClientRect();
  return [((clientX - left) * MAP_WIDE) / width - MARGIN, ((clientY - top) * MAP_WIDE) / width - MARGIN];
};
/** The one of these hexes that is nearest, unless that is too far away. */
function nearest(hexes: readonly number[], at: Spot, reach: number): number | null {
  const best = hexes.reduce<number | null>((one, other) => (one === null || far(middleOf(other), at) < far(middleOf(one), at) ? other : one), null);
  return best !== null && far(middleOf(best), at) < reach ? best : null;
}
const [ON_PICTURE, ON_HEX, NEAR] = [7.5, 13, 26]; // How far from the middle a finger may land.

export function Countryside(props: BoardProps) {
  const { game, state, past, sending = false, onPick } = props;
  const turn = turnSoFar(props);
  const { now, words, drafted, asked, from } = turn;
  const { ground, help, houses, seats } = now;
  const places = sending ? [] : turn.places;
  const id = useId();

  const special = HEXES.filter((hex) => ground[hex] === 'helper' || ground[hex] === 'castle');
  const isAsked = (hex: number): boolean => asked === (help[hex] ? `helper ${help[hex]}` : 'castles');
  const isLeft = (hex: number): boolean => Object.values(seats).filter(({ had }) => had.includes(hex)).length < FRIENDS;
  const arrived = newMoves(props).flatMap((move) => turnIn(move)[1].map(({ to }) => to)).filter((hex) => hex in houses && !drafted.includes(hex));

  const ask = (what: string): void => void onPick?.(write(words, what === asked ? '' : what));
  const choose = (hex: number): void => void onPick?.(write(wordsWith(turn, hex)));

  // A hex is smaller than a finger. So while yours is down you see where the house will stand, enlarged above it, and can still slide to another place.
  const [aim, setAim] = useState<{ readonly hex: number | null; readonly byHand: boolean } | null>(null);
  const finger = useRef<Spot | 'aims' | null>(null); // Where it landed, for the click that follows.
  const press = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) return;
    const at = spotOf(event);
    const hex = nearest(special, at, ON_PICTURE) === null ? nearest(places, at, NEAR) : null;
    finger.current = hex === null ? at : 'aims';
    if (hex === null) return;
    event.stopPropagation(); // Or it would start to point.
    event.currentTarget.setPointerCapture(event.pointerId);
    setAim({ hex, byHand: event.pointerType !== 'mouse' });
  };
  const release = ({ isPrimary }: PointerEvent): void => {
    if (!aim || !isPrimary) return;
    setAim(null);
    if (aim.hex !== null) choose(aim.hex);
  };
  /** A tap where you can't build is a question. It goes by where the finger landed, because Chrome moves the click to the nearest place where you can. */
  const tap = (): void => {
    const at = finger.current;
    finger.current = null;
    if (at === null || at === 'aims') return;
    const [picture, there] = [nearest(special, at, ON_PICTURE), nearest(HEXES, at, ON_HEX)];
    if (picture !== null) ask(help[picture] ? `helper ${help[picture]}` : 'castles');
    else ask(there !== null && there in houses ? `friend ${houses[there]}` : '');
  };

  return (
    <svg
      className={`map village${past ? ' past' : ''}`}
      viewBox={`${-MARGIN} ${-MARGIN} ${MAP_WIDE} ${MAP_HIGH}`}
      role="group"
      aria-label="The map"
      onPointerDown={press}
      onPointerMove={(event) => aim && setAim({ ...aim, hex: nearest(places, spotOf(event), NEAR) })}
      onPointerUp={release}
      onPointerCancel={() => setAim(null)}
      onClick={tap}
    >
      <g id={id} className="country">
        <Lands ground={ground} houses={houses} hexes={HEXES} />
        <path className="seams" d={SEAMS} />
        {places.length > 0 && <><path className="around" d={onEach(places, HEX)} /><Lands ground={ground} houses={houses} hexes={places} /><path className="pale" d={onEach(places, HEX)} /></>}
        {special.map((hex) => {
          const [x, y] = middleOf(hex);
          const of = help[hex] ?? 'castle';
          return (
            <g key={hex} className={isLeft(hex) ? 'special' : 'special spent'} data-on={ground[hex]} transform={`translate(${x} ${y})`}>
              <path d={`M0 0${HEX}`} transform="scale(0.91)" />
              <g className={isAsked(hex) ? 'beats' : undefined}><Picture of={of} x="-7.5" y="-8" width="15" height="15" /></g>
            </g>
          );
        })}
        {game.players.map((player) => <path key={player} className="plots" style={{ color: paintOf(game.players, player) }} d={onEach([...arrived, ...drafted].filter((hex) => houses[hex] === player), HEX)} />)}
        {Object.entries(houses).map(([hex, player]) => {
          const order = arrived.indexOf(Number(hex));
          const look = Number(hex) === from ? 'lifted' : asked === `friend ${player}` ? 'beats' : undefined;
          return <Built key={`${hex} ${player}`} hex={Number(hex)} color={paintOf(game.players, player)!} after={drafted.includes(Number(hex)) ? 0 : order} look={look} />;
        })}
        {typeof aim?.hex === 'number' && <g className="house" transform={`translate(${middleOf(aim.hex)})`} style={{ color: paintOf(game.players, state.you) }}><House /></g>}
      </g>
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
            onClick={() => finger.current === null && choose(hex)} // A screen reader clicks without a finger.
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              choose(hex);
            }}
          />
        );
      })}
      {aim?.byHand && aim.hex !== null && <Loupe over={middleOf(aim.hex)} of={id} />}
    </svg>
  );
}

const [LENS, LARGER] = [42, 1.9];

/** What is under your finger, above it. Near the top of the map it is beside it. */
function Loupe({ over: [x, y], of }: { over: Spot; of: string }) {
  const id = useId();
  const isAbove = y > 2 * LENS + 26;
  const [toX, toY] = [isAbove ? Math.min(Math.max(x, LENS), MAP_WIDE - LENS - 2 * MARGIN) : x + (x < MAP_WIDE / 2 ? 1 : -1) * (LENS + 30), isAbove ? y - LENS - 26 : Math.max(y, LENS)];
  return (
    <g className="loupe" transform={`translate(${toX} ${toY})`}>
      <clipPath id={id}><circle r={LENS} /></clipPath>
      <circle r={LENS + 1.5} />
      <g clipPath={`url(#${id})`}><use href={`#${of}`} transform={`scale(${LARGER}) translate(${-x} ${-y})`} /></g>
    </g>
  );
}

/** Good enough for a small picture: a square for every hex, and a dot for every house. */
export function MiniCountryside({ game }: MiniBoardProps) {
  const { ground, houses } = villageAt(game, game.moves.length);
  return (
    <svg className="mini-board village" aria-hidden="true" viewBox={`${(MAP_WIDE - MAP_HIGH) / 2} 0 ${MAP_HIGH - 2 * MARGIN} ${MAP_HIGH - 2 * MARGIN}`}>
      {[...GROUNDS, 'helper', 'castle'].map((one) => <path key={one} data-on={one} className="area" d={onEach(HEXES.filter((hex) => ground[hex] === one), 'm-10.2-8.8h20.4v17.6h-20.4z')} />)}
      {Object.entries(houses).map(([hex, player]) => {
        const [cx, cy] = middleOf(Number(hex));
        return <circle key={hex} cx={cx} cy={cy} r="10" fill={paintOf(game.players, player)} />;
      })}
    </svg>
  );
}

// ---- The friends ---------------------------------------------------------------------

/** What everyone may know about each player. */
export function Villagers(props: BoardProps) {
  const { game, state, past, onPick } = props;
  const { now, words, asked } = turnSoFar(props);
  return (
    <ul className="travellers villagers">
      {game.players.map((player) => {
        const { left, helpers } = now.seats[player]!;
        const isPicked = asked === `friend ${player}`;
        return (
          <Friend
            key={player}
            game={game}
            state={state}
            player={player}
            points={totalOf(now, player)}
            says={`houses left: ${left}, landmarks: ${helpers.length}`}
            isTurn={player === now.player && (past || !game.ended)}
            isGone={now.gone.includes(player)}
            isPicked={isPicked}
            onTap={() => onPick?.(write(words, isPicked ? '' : `friend ${player}`))}
          >
            <i><svg className="house" aria-hidden="true" viewBox="-9 -9 18 17" style={{ color: paintOf(game.players, player) }}><House /></svg>{left}</i>
          </Friend>
        );
      })}
    </ul>
  );
}
