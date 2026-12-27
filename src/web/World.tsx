import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { useRef } from 'react';
import { isPlayer, playerOf } from '../shared/game';
import type { Rails } from '../shared/rails';
import { choicesIn, isMade, nameOfTrack, railsAt, totalOf, trackOf } from '../shared/rails';
import type { City, Color, Track } from '../shared/world';
import { CITIES, TRACKS, TRIPS } from '../shared/world';
import { Face, handingOut, initial } from './art';
import type { BoardProps, MiniBoardProps } from './Board';
import { Wagon } from './fluent';
import land from './land.svg';
import { PLACES, SPACES } from './places';
import { memberWith, nameFor } from './state';

/** The colour of a line, and of the wagons that pay for it. */
export const PAINT: Readonly<Record<Color, string>> = { red: '#c62f2a', yellow: '#f4c420', green: '#4bb37c', blue: '#2459ad', black: '#22282c', white: '#ffffff' };

// They stand out from each other and from the sea, also for someone who is colour-blind, and none looks like the orange of your turn.
const [VIOLET, PINK, BROWN, OLIVE] = ['#6a3fb5', '#cf4488', '#7a4a1e', '#8a8d00'] as const;
/** The colour of someone's trains. */
export const trainOf = handingOut([VIOLET, PINK, BROWN, OLIVE], [OLIVE, PINK, VIOLET, BROWN, OLIVE, PINK, VIOLET, BROWN]);

/** Whose cards and trips you see: your own, or those of a friend you picked once the game is over. Nobody's while you only watch. */
export function shownIn({ seats }: Rails, you: number, picked: string | null): number | null {
  const [what, whose] = picked?.split(' ') ?? [];
  const known = Object.keys(seats).map(Number).filter((player) => seats[player]!.hand);
  return known.find((player) => what === 'friend' && player === Number(whose)) ?? known.find((player) => player === you) ?? known[0] ?? null;
}

/** Whether you are offered trips, and have to choose some of them before anything else. */
export const isChoosing = ({ player, seats }: Rails, onMove: BoardProps['onMove']): boolean => onMove !== undefined && seats[player]!.least > 0;
/** The trips you tapped in an offer, as their places in it: "keep 0 2". */
export const keeping = (picked: string | null): number[] => (picked?.startsWith('keep') ? picked.split(' ').slice(1).map(Number) : []);

const endsOf = (trip: number): readonly City[] => TRIPS[trip]!.slice(0, 2) as City[];

// ---- The map -------------------------------------------------------------------

const [WIDE, HIGH] = [400, 324];
const THICK = 9.2;
const NEAR = 20; // How far from a line a finger may land.
const ON_CITY = 11;

/** Straight from one city to the other, or over the edge of the map, where it shows on both sides. */
function threadOf([from, to, , , crosses]: Track): string {
  const [[x, y], [toX, toY]] = [PLACES[from], PLACES[to]];
  const across = crosses ? WIDE : 0;
  return (crosses ? [0, WIDE] : [0]).map((side) => `M${x + side} ${y}L${toX - across + side} ${toY}`).join('');
}
const THREADS = TRACKS.map(threadOf).join('');

/** The same thing in every space of a line, leaning the way it runs. */
function InSpaces({ track, each }: { track: number; each: (long: number, space: number) => ReactNode }) {
  const [long, lean, ...middles] = SPACES[track]!;
  return middles.map(([x, y], space) => <g key={space} transform={`translate(${x} ${y}) rotate(${lean})`}>{each(long, space)}</g>);
}

const Box = ({ long, more = 0, ...rest }: { long: number; more?: number } & React.ComponentProps<'rect'>) => (
  <rect x={-(long + more) / 2} y={-(THICK + more) / 2} width={long + more} height={THICK + more} rx={2.6 + more / 3} {...rest} />
);

/** A row of someone's wagons, with their letter on the one in the middle. They arrive one after another. */
function Train({ track, color, letter, arrives }: { track: number; color: string; letter: string; arrives: number | null }) {
  const middle = TRACKS[track]![3] >> 1;
  return (
    <InSpaces
      track={track}
      each={(long, space) => (
        <g className={arrives === null ? undefined : 'arrives'} style={arrives === null ? undefined : { animationDelay: `${arrives * 400 + space * 90}ms` }}>
          <Box long={long} more={1.4} fill={color} stroke="#fff" strokeWidth="1.3" />
          {space === middle ? <text className="letter" y="2.9">{letter}</text> : [2.6 - long / 2, 1.2].map((x) => <rect key={x} x={x} y="-2" width={long / 2 - 3.8} height="3.7" rx="0.8" fill="#ffe9a0" />)}
        </g>
      )}
    />
  );
}

/** What a tap on the map means: your trip to that city, or else the nearest line. Tapping it again leads to your next trip there, and then puts it away. */
function tapped(x: number, y: number, trips: readonly number[], picked: string | null): string | null {
  const far = ([toX, toY]: readonly [number, number, ...unknown[]]): number => Math.hypot(toX - x, toY - y);
  const here = trips.filter((trip) => endsOf(trip).some((city) => far(PLACES[city]) < ON_CITY));
  const next = here[here.findIndex((trip) => picked === `trip ${trip}`) + 1];
  if (here.length > 0) return next === undefined ? null : `trip ${next}`;
  const [nearest, distance] = SPACES.map(([, , ...middles], track): [number, number] => [track, Math.min(...middles.map(far))]).reduce((one, other) => (other[1] < one[1] ? other : one));
  return distance > NEAR || picked === `lay ${nearest}` ? null : `lay ${nearest}`;
}

/** The lines you haven't seen arrive yet, in the order they were laid: all that friends laid after your last move, or the one that was just laid. */
function arrivingIn({ game, state: { you }, ply, past }: BoardProps): number[] {
  const yours = past || !isPlayer(game, you) ? ply : game.moves.findLastIndex((_, move) => playerOf(game, move) === you) + 1;
  return game.moves.slice(Math.max(0, Math.min(ply - 1, yours)), ply).map(trackOf).filter((track) => track !== null);
}

export function World(props: BoardProps) {
  const { game, state, ply, past, onMove, picked = null, onPick } = props;
  const rails = railsAt(game, ply);
  const { laid, player, seats } = rails;
  const choices = new Set(onMove ? choicesIn(rails) : []);
  const choosing = isChoosing(rails, onMove);
  const arriving = arrivingIn(props);

  const who = shownIn(rails, state.you, picked);
  const { kept = null } = who === null ? {} : seats[who]!;
  const offered = choosing ? keeping(picked).map((place) => seats[player]!.offered![place]!) : [];
  const alone = picked?.startsWith('trip') ? parseInt(picked.slice(5)) : null;
  const trips = [...(kept ?? []), ...offered].filter((trip) => alone === null || trip === alone);
  const marks = new Map<City, 'made' | 'to-make'>();
  for (const trip of trips) for (const city of endsOf(trip)) if (marks.get(city) !== 'to-make') marks.set(city, isMade(rails, who!, trip) ? 'made' : 'to-make');

  const pick = (what: string | null): void => void (choosing || game.ended || onPick?.(what));
  // Chrome moves the click after a tap to the nearest button, which here is a line. The finger itself landed where it was meant to.
  const finger = useRef<{ readonly clientX: number; readonly clientY: number } | null>(null);
  const tap = (event: MouseEvent<SVGSVGElement>): void => {
    const { left, top, width } = event.currentTarget.getBoundingClientRect();
    const { clientX, clientY } = finger.current ?? event;
    finger.current = null;
    pick(tapped(((clientX - left) * WIDE) / width, ((clientY - top) * WIDE) / width, kept ?? [], picked));
  };
  return (
    <svg className={past ? 'world past' : 'world'} viewBox={`0 0 ${WIDE} ${HIGH}`} role="group" aria-label="The map" onPointerDown={({ clientX, clientY }) => void (finger.current = { clientX, clientY })} onClick={tap}>
      <image href={land} width={WIDE} height={HIGH} />
      <path className="threads" d={THREADS} />
      {TRACKS.map(([, , color, spaces], track) => {
        const owner = laid[track];
        const [isPicked, canLay] = [picked === `lay ${track}`, choices.has(`lay ${track}`)];
        const order = arriving.indexOf(track);
        return (
          <g
            key={track}
            className={isPicked ? 'track picked' : 'track'}
            role="button"
            tabIndex={canLay ? 0 : -1}
            aria-pressed={isPicked}
            aria-label={`${nameOfTrack(track)}, ${owner === undefined ? `${spaces} ${color}` : `laid by ${nameFor(state, owner)}`}`}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              pick(isPicked ? null : `lay ${track}`);
            }}
          >
            {(isPicked || canLay) && [6.6, 4.4].map((more) => <InSpaces key={more} track={track} each={(long) => <Box long={long} more={more} className={more > 5 ? 'edge' : 'frame'} />} />)}
            {owner === undefined ? (
              <InSpaces track={track} each={(long) => <Box long={long} className="space" fill={PAINT[color]} />} />
            ) : (
              <Train track={track} color={trainOf(game.players, owner)!} letter={initial(memberWith(state, owner)?.name)} arrives={order < 0 ? null : order} />
            )}
          </g>
        );
      })}
      {CITIES.map((city) => {
        const [x, y] = PLACES[city];
        const mark = marks.get(city);
        return (
          <g key={city}>
            {mark && <circle className={`${mark}${alone === null ? '' : ' beats'}`} cx={x} cy={y} r="8.8" />}
            <circle className="city" cx={x} cy={y} r="4.6" />
            <rect data-place={city} fill="none" x={x - 13} y={y - 13} width="26" height="26" />
          </g>
        );
      })}
      {CITIES.map((city) => {
        const [, , x, y] = PLACES[city];
        return <text key={city} className={marks.get(city)} x={x} y={y}>{city}</text>;
      })}
    </svg>
  );
}

export function MiniWorld({ game }: MiniBoardProps) {
  const { laid } = railsAt(game, game.moves.length);
  return (
    <svg className="mini-board world" aria-hidden="true" viewBox={`${(WIDE - HIGH) / 2} 0 ${HIGH} ${HIGH}`}>
      <image href={land} width={WIDE} height={HIGH} />
      <path className="threads" d={THREADS} />
      {Object.entries(laid).map(([track, player]) => <path key={track} d={threadOf(TRACKS[Number(track)]!)} stroke={trainOf(game.players, player)} />)}
    </svg>
  );
}

// ---- The friends -----------------------------------------------------------------

/** What everyone may know about each player. */
export function Travellers({ game, state, ply, past, onMove, picked = null, onPick }: BoardProps) {
  const rails = railsAt(game, ply);
  const choosing = isChoosing(rails, onMove);
  const isOver = game.ended !== null;
  const who = shownIn(rails, state.you, picked);
  return (
    <ul className="travellers">
      {game.players.map((player) => {
        const { wagons, points, cards, trips } = rails.seats[player]!;
        const total = isOver && !past ? totalOf(rails, player) : points;
        const isPicked = isOver ? who === player : picked === `friend ${player}`;
        const [color, isTurn] = [trainOf(game.players, player)!, player === rails.player && (past || !isOver)];
        return (
          <li key={player} className={rails.gone.includes(player) ? 'gone' : undefined}>
            <button
              type="button"
              className={isTurn ? 'turn' : undefined}
              aria-pressed={isPicked}
              aria-label={`${nameFor(state, player)}: ${total} points, ${wagons} wagons left, ${cards} cards, ${trips} trips`}
              onClick={() => choosing || onPick?.(isPicked ? null : `friend ${player}`)}
            >
              <strong>
                <Face member={memberWith(state, player)} size="tiny" color={color} look={state.online.includes(player) && player !== state.you ? 'lit' : 'plain'} />
                <span>{nameFor(state, player)}</span>
                <b>{total}</b>
              </strong>
              <span><i><Wagon color={color} />{wagons}</i><i><Cards />{cards}</i><i><Trips />{trips}</i></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const Cards = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path className="outline" d="M8 4h10a2 2 0 0 1 2 2v11M6 8h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z" /></svg>;
export const Trips = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path className="outline" d="M6 18 18 6" /><circle cx="5.5" cy="18.5" r="3.5" /><circle cx="18.5" cy="5.5" r="3.5" /></svg>;
