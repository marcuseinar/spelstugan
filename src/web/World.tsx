import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { useRef } from 'react';
import { isPlayer, playerOf } from '../shared/game';
import type { Rails } from '../shared/rails';
import { choicesIn, isMade, nameOfTrack, railsAt, scoresIn, trackOf } from '../shared/rails';
import type { City, Color } from '../shared/world';
import { CITIES, TRACKS, TRIPS } from '../shared/world';
import { Face, handingOut, initial } from './art';
import type { BoardProps, MiniBoardProps } from './Board';
import land from './land.svg';
import type { Way } from './places';
import { PLACES, WAYS } from './places';
import { memberWith, nameFor } from './state';

// Cards are light and bright, and friends deep and dark, so that a free track never looks like a laid one. None looks like the orange of your turn.

/** The colour of a free track, and of the wagons that pay for it. */
export const PAINT: Readonly<Record<Color, string>> = { red: '#ea3a2a', yellow: '#ffd91f', green: '#1fc46c', blue: '#5b9ff2', black: '#12181c', white: '#ffffff' };

const [PURPLE, PINK, TEAL, BROWN] = ['#471a96', '#cf13a8', '#006f71', '#6f3410'] as const;
/** The colour of someone's tracks. */
export const paintOf = handingOut([PURPLE, PINK, TEAL, BROWN], [TEAL, PINK, PURPLE, BROWN, TEAL, PINK, PURPLE, TEAL]);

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
const NEAR = 20; // How far from a track a finger may land.
const ON_CITY = 11;

const lineOf = (tracks: readonly number[]): string => tracks.map((track) => WAYS[track]!.line).join('');
const ALL = [...TRACKS.keys()];

/** One line around all of these tracks. An orange one means that you can lay them now. */
const Around = ({ tracks, look }: { tracks: readonly number[]; look: string }) => (
  <g className={`around ${look}`}><path d={lineOf(tracks)} /><path d={lineOf(tracks)} /></g>
);

/** A track that nobody has laid yet: one dash for each space, in the colour of its cards. */
const Free = ({ line, dashes, color }: { line: string; dashes: string; color: Color }) => (
  <><path className="edge" d={line} strokeDasharray={dashes} /><path d={line} strokeDasharray={dashes} stroke={PAINT[color]} /></>
);

/** A track that someone laid: all in one piece, in their colour and with their letter. A new one grows from city to city. */
const Laid = ({ line, middle: [x, y], color, letter, arrives }: Way & { color: string; letter: string; arrives: number | null }) => (
  <g className={arrives === null ? 'laid' : 'laid arrives'} style={{ color, '--after': `${(arrives ?? 0) * 500}ms` } as CSSProperties}>
    <path className="bed" d={line} pathLength="1" />
    <path d={line} pathLength="1" />
    <g className="whose"><circle cx={x} cy={y} r="6.4" /><text x={x} y={y + 2.9}>{letter}</text></g>
  </g>
);

/** What a tap on the map means: your trip to that city, or else the nearest track. Tapping it again leads to your next trip there, and then puts it away. */
function tapped(x: number, y: number, trips: readonly number[], picked: string | null): string | null {
  const far = ([toX, toY]: readonly [number, number, ...unknown[]]): number => Math.hypot(toX - x, toY - y);
  const here = trips.filter((trip) => endsOf(trip).some((city) => far(PLACES[city]) < ON_CITY));
  const next = here[here.findIndex((trip) => picked === `trip ${trip}`) + 1];
  if (here.length > 0) return next === undefined ? null : `trip ${next}`;
  const [nearest, distance] = WAYS.map(({ middles }, track): [number, number] => [track, Math.min(...middles.map(far))]).reduce((one, other) => (other[1] < one[1] ? other : one));
  return distance > NEAR || picked === `lay ${nearest}` ? null : `lay ${nearest}`;
}

/** The moves you haven't seen arrive yet: all that friends made after your last one, or the one that was just made. */
export function newMoves({ game, state: { you }, ply, past }: BoardProps): readonly string[] {
  const yours = past || !isPlayer(game, you) ? ply : game.moves.findLastIndex((_, move) => playerOf(game, move) === you) + 1;
  return game.moves.slice(Math.max(0, Math.min(ply - 1, yours)), ply);
}

export function World(props: BoardProps) {
  const { game, state, ply, past, onMove, sending = false, picked = null, onPick } = props;
  const rails = railsAt(game, ply);
  const { laid, player, seats } = rails;
  const choices = new Set(onMove && !sending ? choicesIn(rails) : []);
  const choosing = isChoosing(rails, onMove);
  const arriving = newMoves(props).map(trackOf).filter((track) => track !== null);

  const who = shownIn(rails, state.you, picked);
  const { kept = null } = who === null ? {} : seats[who]!;
  const offered = choosing ? keeping(picked).map((place) => seats[player]!.offered![place]!) : [];
  const alone = picked?.startsWith('trip') ? parseInt(picked.slice(5)) : null;
  const trips = [...(kept ?? []), ...offered].filter((trip) => alone === null || trip === alone);
  const marks = new Map<City, 'made' | 'to-make'>();
  for (const trip of trips) for (const city of endsOf(trip)) if (marks.get(city) !== 'to-make') marks.set(city, isMade(rails, who!, trip) ? 'made' : 'to-make');

  const payable = ALL.filter((track) => choices.has(`lay ${track}`));
  const chosen = picked?.startsWith('lay') ? parseInt(picked.slice(4)) : null;
  const inOrder = ALL.toSorted((one, other) => Number(one in laid) - Number(other in laid)); // What is laid covers what is free.

  const pick = (what: string | null): void => void (choosing || game.ended || onPick?.(what));
  // Chrome moves the click after a tap to the nearest button, which here is a track. The finger itself landed where it was meant to.
  const finger = useRef<{ readonly clientX: number; readonly clientY: number } | null>(null);
  const tap = (event: MouseEvent<SVGSVGElement>): void => {
    const { left, top, width } = event.currentTarget.getBoundingClientRect();
    const { clientX, clientY } = finger.current ?? event;
    finger.current = null;
    pick(tapped(((clientX - left) * WIDE) / width, ((clientY - top) * WIDE) / width, kept ?? [], picked));
  };
  return (
    <svg className={`map world${past ? ' past' : ''}${payable.length > 0 || game.ended ? ' thin' : ''}`} viewBox={`0 0 ${WIDE} ${HIGH}`} role="group" aria-label="The map" onPointerDown={({ clientX, clientY }) => void (finger.current = { clientX, clientY })} onClick={tap}>
      <image href={land} width={WIDE} height={HIGH} />
      <path className="lanes" d={lineOf(ALL)} />
      {payable.length > 0 && <Around tracks={payable} look="payable" />}
      {chosen !== null && <Around tracks={[chosen]} look={payable.includes(chosen) ? 'payable picked' : 'picked'} />}
      {inOrder.map((track) => {
        const [, , color, spaces] = TRACKS[track]!;
        const owner = laid[track];
        const [isPicked, canLay] = [track === chosen, payable.includes(track)];
        const order = arriving.indexOf(track);
        return (
          <g
            key={track}
            className={canLay ? 'track payable' : 'track'}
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
            {owner === undefined ? <Free {...WAYS[track]!} color={color} /> : <Laid {...WAYS[track]!} color={paintOf(game.players, owner)!} letter={initial(memberWith(state, owner)?.name)} arrives={order < 0 ? null : order} />}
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
        const lines = city === 'San Francisco' ? city.split(' ') : [city]; // The one that has no room on a single line.
        return <text key={city} className={marks.get(city)} y={y}>{lines.map((line, row) => <tspan key={line} x={x} dy={row * 10.6}>{line}</tspan>)}</text>;
      })}
    </svg>
  );
}

export function MiniWorld({ game }: MiniBoardProps) {
  const { laid } = railsAt(game, game.moves.length);
  return (
    <svg className="mini-board world" aria-hidden="true" viewBox={`${(WIDE - HIGH) / 2} 0 ${HIGH} ${HIGH}`}>
      <image href={land} width={WIDE} height={HIGH} />
      <path className="threads" d={lineOf(ALL)} />
      {Object.entries(laid).map(([track, player]) => <path key={track} d={lineOf([Number(track)])} stroke={paintOf(game.players, player)} />)}
    </svg>
  );
}

// ---- The friends -----------------------------------------------------------------

interface FriendProps extends Pick<BoardProps, 'game' | 'state'> {
  readonly player: number;
  readonly points: number;
  /** The rest in words, for someone who can't see it. */
  readonly says: string;
  readonly isTurn: boolean;
  readonly isGone: boolean;
  readonly isPicked: boolean;
  readonly onTap: () => void;
  readonly children: ReactNode;
}

/** One of the players in a game with a map: their points, and under them what else everyone may know. */
export const Friend = ({ game, state, player, points, says, isTurn, isGone, isPicked, onTap, children }: FriendProps) => (
  <li className={isGone ? 'gone' : undefined}>
    <button type="button" className={isTurn ? 'turn' : undefined} aria-pressed={isPicked} aria-label={`${nameFor(state, player)}: ${points} points, ${says}`} onClick={onTap}>
      <strong>
        <Face member={memberWith(state, player)} size="tiny" color={paintOf(game.players, player)} look={state.online.includes(player) && player !== state.you ? 'lit' : 'plain'} />
        <span>{nameFor(state, player)}</span>
        <b>{String(points).replace('-', '−')}</b>
      </strong>
      <span>{children}</span>
    </button>
  </li>
);

/** What everyone may know about each player. */
export function Travellers({ game, state, ply, past, onMove, picked = null, onPick }: BoardProps) {
  const rails = railsAt(game, ply);
  const choosing = isChoosing(rails, onMove);
  const isOver = game.ended !== null;
  const who = shownIn(rails, state.you, picked);
  return (
    <ul className="travellers">
      {game.players.map((player) => {
        const { pieces, points, cards, trips } = rails.seats[player]!;
        const isPicked = isOver ? who === player : picked === `friend ${player}`;
        return (
          <Friend
            key={player}
            game={game}
            state={state}
            player={player}
            points={isOver && !past ? scoresIn(rails)[player]!.total : points}
            says={`${pieces} pieces of track left, ${cards} cards, ${trips} trips`}
            isTurn={player === rails.player && (past || !isOver)}
            isGone={rails.gone.includes(player)}
            isPicked={isPicked}
            onTap={() => choosing || onPick?.(isPicked ? null : `friend ${player}`)}
          >
            <i><b className="rail" style={{ background: paintOf(game.players, player) }} />{pieces}</i><i><Cards />{cards}</i><i><Trips />{trips}</i>
          </Friend>
        );
      })}
    </ul>
  );
}

const Cards = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path className="outline" d="M8 4h10a2 2 0 0 1 2 2v11M6 8h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z" /></svg>;
export const Trips = () => <svg aria-hidden="true" viewBox="0 0 24 24"><path className="outline" d="M6 18 18 6" /><circle cx="5.5" cy="18.5" r="3.5" /><circle cx="18.5" cy="5.5" r="3.5" /></svg>;
