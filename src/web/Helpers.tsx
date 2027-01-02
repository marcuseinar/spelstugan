import type { ReactNode } from 'react';
import { useState } from 'react';
import { isPlayer } from '../shared/game';
import type { Helper } from '../shared/land';
import { HELPERS } from '../shared/land';
import type { Reason, Village } from '../shared/village';
import { askedBy, helpersNow, HOUSES, inAll, isMover, mustBuild, pointsFor, reasonsIn, totalOf, villageAt, WHERE } from '../shared/village';
import { Face } from './art';
import type { BoardProps } from './Board';
import { Drawer } from './Drawer';
import { Sign } from './signs';
import { memberWith, nameFor } from './state';
import { Icon, IconButton } from './ui';
import { capital, eitherOf, House, LandOf, Tile, turnSoFar, wordsBefore, write } from './Village';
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

/** Your card always lies in the same corner. While you wait your landmarks lie there too. On your turn the map shows what those can do, and beside the card are the houses it still asks for. */
export function VillageControls(props: BoardProps) {
  const { game, state, past, onMove, sending = false, tips = false, onPick } = props;
  const turn = turnSoFar(props);
  const { now, words, done, asked, from, ways, open, isFull } = turn;
  if (game.ended || past || !isPlayer(game, state.you)) return null;
  const { card } = now.seats[state.you]!;
  const count = onMove ? mustBuild(now) : 0;
  const landmarks = onMove ? [] : helpersIn(now).filter((one) => countOf(now, state.you, one) > 0);
  return (
    <>
      {words.length > 0 && <button type="button" className="undo" aria-label="Undo" disabled={sending} onClick={() => onPick?.(write(open === null ? wordsBefore(turn) : words))}><Icon of="undo" /></button>}
      {onMove && open === null && (count === 0 || isFull) && (
        <button type="button" className={ways.size > 0 ? 'small done' : 'small done go-on your-move'} disabled={sending || from !== null} onClick={() => onMove([card, ...done].join(' '))}>{isFull ? 'New card' : 'Done'}</button>
      )}
      {(card || landmarks.length > 0) && (
        <button type="button" className="have" disabled={!tips} aria-label={count > 0 ? `Your card: ${askedBy(now)}` : 'Your card and landmarks'} aria-pressed={asked === 'have'} onClick={() => onPick?.(write(words, asked === 'have' ? '' : 'have'))}>
          {landmarks.map((one) => <svg key={one} aria-hidden="true" viewBox="-11.6 -15 23.2 28.5"><Tile of={one} tiles={countOf(now, state.you, one)} /></svg>)}
          {onMove && [3, 2, 1].map((house) => <svg key={house} className={house > count ? 'house built' : 'house'} aria-hidden="true" viewBox="-9 -10 18 17" style={{ color: paintOf(game.players, state.you) }}><House /></svg>)}
          {card && <span className="your-card" data-on={card}><LandOf card={card} /></span>}
        </button>
      )}
    </>
  );
}

// ---- What you asked about, or have to do next ---------------------------------------

/** In the place of whose turn it is, from the first thing you do until you are done. Without tips it only tells you what you couldn't know. */
export function aboutTurn(props: BoardProps): ReactNode {
  const { onMove, tips = false, onPick } = props;
  const { now, words, lost, asked, from, ways, open, isFull } = turnSoFar(props);
  const { card } = now.seats[now.player]!;
  const count = mustBuild(now);
  const toMove = [...ways.keys()].filter((hex) => hex in now.houses).length;
  if (asked && open === null) return <div className="answer"><p className="grow" role="status">{wordsAbout(props, now, asked)}</p><IconButton icon="close" label="Close" onClick={() => onPick?.(write(words))} /></div>;
  if (!onMove || !card) return null;
  const ask = open !== null ? `${open in now.houses ? 'Move it' : 'Build here'} with ${eitherOf(ways.get(open)!)}?`
    : from !== null && <><strong>{capital(words.at(-2)!)}</strong>: move it {HELP[words.at(-2) as Helper]}.</>;
  const news = isFull ? `There is no room left ${WHERE[card]}.`
    : lost.length > 0 && <><strong>You lose {inAll(lost)} for good</strong>: no house beside {lost.length > 1 ? 'them' : 'it'}.</>;
  const next = count > 0 ? `${count} more ${WHERE[card]}${now.ready.length > 0 && helpersNow(now).length === 0 ? `, then your ${now.ready.length === 1 ? now.ready[0] : 'landmarks'}` : ''}.`
    : ways.size > 0 ? `${toMove === 0 ? 'Build one more' : toMove === ways.size ? 'Move a house' : 'Use a landmark'}, or finish.`
    : 'That is your turn.';
  const says = (tips && ask) || news || (tips && words.length > 0 && next);
  return says ? <p className="grow says" role="status">{says}</p> : null;
}

function wordsAbout({ game, state, onMove }: BoardProps, now: Village, asked: string): ReactNode {
  const [what, which] = asked.split(' ');
  const landmarksOf = (player: number): string => inAll(now.seats[player]!.helpers.map((place) => now.help[place]!)) || 'none';
  if (what === 'have') {
    const { card } = now.seats[state.you]!;
    const yours = !onMove ? card && <>Next turn you build <strong>{WHERE[card]}</strong>. Nobody else sees that before.</> : mustBuild(now) > 0 ? <>Build <strong>{askedBy(now)}</strong>, beside your own if you can.</> : 'You have built all that your card asks for.';
    return <>{yours} Your landmarks: {landmarksOf(state.you)}.</>;
  }
  if (what === 'friend') {
    const player = Number(which);
    const { left } = now.seats[player]!;
    return <><strong>{nameFor(state, player)}</strong>: {totalOf(now, player)} points and {left} house{left === 1 ? '' : 's'} left. Landmarks: {landmarksOf(player)}.</>;
  }
  if (what === 'castles') return <><strong>Castles</strong>: {GOAL.castles[1]}</>;
  const helper = helpersIn(now).find((one) => one === which)!;
  return <>With <strong>{the(helper)}</strong> you {isMover(helper) ? 'move one of your houses' : 'build one more house'} {HELP[helper]}. {helpSays(now, isPlayer(game, state.you) ? state.you : null, helper, onMove !== undefined)}</>;
}

/** Whether you have this helper, and when they can start. */
function helpSays(now: Village, you: number | null, helper: Helper, isYours: boolean): string {
  const had = you === null ? [] : now.seats[you]!.had.filter((place) => now.help[place] === helper);
  if (you === null || countOf(now, you, helper) === 0) return had.length > 0 ? 'You had one, and lost it for good when your last house beside it moved away.' : 'Build a house beside one, and it helps you every turn after that. Each has room for two friends.';
  if (!isYours) return `It helps you ${countOf(now, you, helper) > 1 ? 'twice' : 'once'} every turn.`;
  if (now.ready.includes(helper)) return mustBuild(now) > 0 && helpersNow(now).length === 0 ? 'It helps before your three houses or after them, not in between.' : 'There is nothing it can do right now.';
  return now.fresh.some((place) => now.help[place] === helper) ? 'It helps from your next turn on.' : 'It has helped you this turn.';
}
