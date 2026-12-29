import type { ReactNode } from 'react';
import { useState } from 'react';
import { isPlayer } from '../shared/game';
import type { Helper } from '../shared/land';
import { HELPERS } from '../shared/land';
import type { Reason, Village } from '../shared/village';
import { helpersNow, HOUSES, isMover, mustBuild, pointsFor, reasonsIn, totalOf, villageAt, WHERE } from '../shared/village';
import { Face } from './art';
import type { BoardProps } from './Board';
import { Drawer } from './Drawer';
import { Sign } from './landmarks';
import { memberWith, nameFor } from './state';
import { Icon, IconButton } from './ui';
import { House, LandOf, Tile, turnSoFar, wordsBefore, write } from './Village';
import { paintOf } from './World';

/** What gives points: its name, and when. */
const GOAL: Readonly<Record<Reason, readonly [name: string, says: string]>> = {
  lakeside: ['Lakeside', '1 point for each of your houses beside a lake.'],
  mountainside: ['Mountains', '1 point for each of your houses beside a mountain.'],
  neighbours: ['Neighbours', '1 point for each of your houses beside a landmark or a castle.'],
  rows: ['Every row', '1 point for each row across the map that has a house of yours.'],
  street: ['Main street', '2 points for each house in the row across the map where you have the most.'],
  hamlets: ['Hamlets', '1 point for each group of your houses that stands by itself.'],
  town: ['Big town', '1 point for every two houses in your largest group.'],
  roads: ['Good roads', '4 points for each landmark or castle that your houses link to another.'],
  quarters: ['Quarters', '12 points in each quarter of the map where you have the most houses, and 6 where you have the next most.'],
  everywhere: ['Everywhere', '3 points for each house in the quarter of the map where you have the fewest.'],
  castles: ['Castles', '3 points for each castle that you have a house beside.'],
};

/** Where the house goes that they build or move. */
const HELP: Readonly<Record<Helper, string>> = {
  oracle: 'on the land of your card',
  farm: 'on the grass',
  oasis: 'in the desert',
  tower: 'at the edge of the map',
  tavern: 'at the end of three in a row',
  barn: 'to the land of your card',
  harbour: 'out onto a lake',
  paddock: 'two steps, straight',
};

const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);
const the = (helper: Helper): string => `the ${helper}`;
/** The four on this map. */
const helpersIn = ({ help }: Village): Helper[] => HELPERS.filter((one) => Object.values(help).includes(one));
/** How many of this kind help someone. */
const countOf = ({ help, seats }: Village, player: number, helper: Helper): number => seats[player]!.helpers.filter((place) => help[place] === helper).length;

/** Who is ahead and how many houses they have left. Behind that is how it adds up. The goals are others in every game, so a table begins with them, and it ends with what they gave. */
export function Tally(props: BoardProps) {
  const { game, state, past, onPick } = props;
  const { now } = turnSoFar(props);
  const isFirst = onPick !== undefined && villageAt(game, game.moves.length).seats[state.you]?.left === HOUSES;
  return (
    <Drawer
      label="What gives points"
      falls={!past && (game.ended !== null || isFirst)}
      front={
        <span className="friends">
          {game.players.map((player) => (
            <span key={player} className={`friend${player === now.player && (past || !game.ended) ? ' turn' : ''}${now.gone.includes(player) ? ' gone' : ''}`}>
              <Face member={memberWith(state, player)} size="small" color={paintOf(game.players, player)} look={state.online.includes(player) && player !== state.you ? 'lit' : 'plain'} />
              <Points of={totalOf(now, player)} />
              <i><svg className="house" viewBox="-9 -10 18 17"><House /></svg>{now.seats[player]!.left}</i>
            </span>
          ))}
        </span>
      }
    >
      <Sums {...props} now={now} />
    </Drawer>
  );
}

/** A number that jumps when it changes, but not when you come to the table. */
function Points({ of }: { of: number }) {
  const [first] = useState(of);
  return <b key={of} className={of === first ? undefined : 'jumps'}>{of}</b>;
}

/** What everyone gets for each goal, right above their total. */
function Sums({ game, state, now }: BoardProps & { now: Village }) {
  const { players, ended } = game;
  return (
    <div role="table">
      <div role="row" className="visually-hidden">{players.map((player) => <span key={player} role="columnheader">{nameFor(state, player)}</span>)}</div>
      {reasonsIn(now).map((reason) => (
        <div key={reason} role="row">
          <p role="rowheader"><Sign of={reason} /><span><strong>{GOAL[reason][0]}</strong>{!ended && ` ${GOAL[reason][1]}`}</span></p>
          <div className="friends">{players.map((player) => <b key={player} role="cell">{pointsFor(reason, now, player)}</b>)}</div>
        </div>
      ))}
    </div>
  );
}

/** What you play with: your landmarks and your card, with the houses on it that you still have to build. Once they stand on the map, you are done in the same place. */
export function VillageControls(props: BoardProps) {
  const { game, state, past, onMove, sending = false, onPick } = props;
  const turn = turnSoFar(props);
  const { now, words, done, asked, helper, from, places } = turn;
  if (game.ended || past || !isPlayer(game, state.you)) return null;
  const { card } = now.seats[state.you]!;
  const canHelp = onMove && !sending ? helpersNow(now) : [];
  const count = onMove ? mustBuild(now) : 0;
  const isFull = helper === null && count > 0 && places.length === 0;
  const ask = (what: string): void => onPick?.(write(words, what === asked ? '' : what));
  return (
    <>
      {onMove && words.length > 0 && <button type="button" className="undo" aria-label="Undo" disabled={sending} onClick={() => onPick?.(write(wordsBefore(turn)))}><Icon of="undo" /></button>}
      <div className={onMove ? 'dock plays' : 'dock'} role="group" aria-label="Your card and landmarks">
        {helpersIn(now).map((one) => {
          const many = countOf(now, state.you, one);
          const still = onMove ? now.ready.filter((other) => other === one).length : many;
          const isCalled = helper === one;
          return (
            many > 0 && (
              <button
                key={one}
                type="button"
                className={canHelp.includes(one) || isCalled ? 'tile helps' : 'tile'}
                aria-pressed={isCalled || asked === `helper ${one}`}
                aria-label={`${canHelp.includes(one) ? `Use the ${one}` : capital(the(one))}${still > 1 ? ', twice' : ''}`}
                onClick={() => (canHelp.includes(one) || isCalled ? onPick?.(write(isCalled ? done : [...done, one])) : ask(`helper ${one}`))} // In the place of one you called before, who hasn't done anything yet.
              >
                <svg aria-hidden="true" viewBox="-11.6 -15 23.2 28.5"><Tile of={one} tiles={Math.max(1, still)} /></svg>
                {onMove && still > 1 && <b>{still}</b>}
              </button>
            )
          );
        })}
        {card && onMove && (count === 0 || isFull) ? (
          <button type="button" className={canHelp.length > 0 ? 'done' : 'done your-move'} disabled={sending || from !== null} onClick={() => onMove([card, ...done].join(' '))}>{isFull ? 'New card' : 'Done'}</button>
        ) : (
          card && (
            <button type="button" className="your-card" data-on={card} aria-pressed={asked === 'card'} aria-label={`Your card: ${card}`} onClick={() => ask('card')}>
              <LandOf card={card} />
              <span style={{ color: paintOf(game.players, state.you) }}>{Array.from({ length: count }, (_, house) => <svg key={house} className="house" viewBox="-9 -10 18 17"><House /></svg>)}</span>
            </button>
          )
        )}
      </div>
    </>
  );
}

// ---- What you asked about, or have to do next ---------------------------------------

/** In the place of whose turn it is, from the first house you build until you are done. */
export function aboutTurn(props: BoardProps): ReactNode {
  const { onMove, onPick } = props;
  const { now, words, asked, helper, from, places } = turnSoFar(props);
  if (asked) return <div className="answer"><p className="grow" role="status">{wordsAbout(props, now, asked)}</p><IconButton icon="close" label="Close" onClick={() => onPick?.(write(words))} /></div>;
  const { card } = now.seats[now.player]!;
  const count = mustBuild(now);
  const isFull = helper === null && count > 0 && places.length === 0;
  if (!onMove || !card || (words.length === 0 && !isFull)) return null;
  return (
    <p className="grow says" role="status">
      {from !== null ? 'Where does it go?'
      : helper ? <><strong>{capital(helper)}</strong>: {isMover(helper) ? 'move a house' : 'one more house'} {HELP[helper]}.</>
      : isFull ? `There is no room left ${WHERE[card]}.`
      : count > 0 ? `${count} more ${WHERE[card]}.`
      : helpersNow(now).length > 0 ? 'Use a landmark, or finish.'
      : 'That is your turn.'}
    </p>
  );
}

function wordsAbout({ game, state, onMove }: BoardProps, now: Village, asked: string): ReactNode {
  const [what, which] = asked.split(' ');
  if (what === 'card') return <><strong>Your card</strong>: you build {WHERE[now.seats[state.you]!.card!]}{now.player === state.you ? '' : ' next turn'}. Nobody else sees it before that.</>;
  if (what === 'friend') {
    const player = Number(which);
    const { left } = now.seats[player]!;
    const helpers = helpersIn(now).flatMap((one) => [[], [one], [`two ${one.replace(/is$/, 'e')}s`]][countOf(now, player, one)]!);
    return <><strong>{nameFor(state, player)}</strong>: {totalOf(now, player)} points, {left} house{left === 1 ? '' : 's'} left{helpers.length > 0 ? `. Landmarks: ${helpers.join(', ')}` : ', and no landmarks yet'}.</>;
  }
  if (what === 'castles') return <><strong>Castles</strong>: {GOAL.castles[1]}</>;
  const helper = helpersIn(now).find((one) => one === which)!;
  return <>With <strong>{the(helper)}</strong> you {isMover(helper) ? 'move one of your houses' : 'build one more house'} {HELP[helper]}. {helpSays(now, isPlayer(game, state.you) ? state.you : null, helper, onMove !== undefined)}</>;
}

/** Whether you have this helper, and when they can start. */
function helpSays(now: Village, you: number | null, helper: Helper, isYours: boolean): string {
  if (you === null || countOf(now, you, helper) === 0) return 'Build a house beside one, and it helps you every turn after that. Each has room for two friends.';
  if (!isYours) return `It helps you ${countOf(now, you, helper) > 1 ? 'twice' : 'once'} every turn.`;
  if (now.ready.includes(helper)) return mustBuild(now) > 0 && helpersNow(now).length === 0 ? 'It helps before your three houses or after them, not in between.' : 'There is nothing it can do right now.';
  return now.fresh.some((place) => now.help[place] === helper) ? 'It helps from your next turn on.' : 'It has helped you this turn.';
}
