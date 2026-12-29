import type { ReactNode } from 'react';
import { useState } from 'react';
import { isPlayer } from '../shared/game';
import type { Helper } from '../shared/land';
import { HELPERS } from '../shared/land';
import type { Reason, Village } from '../shared/village';
import { helpersNow, isMover, mustBuild, pointsFor, reasonsIn, totalOf, WHERE } from '../shared/village';
import { Face } from './art';
import type { BoardProps } from './Board';
import { Picture, Sign } from './landmarks';
import { memberWith, nameFor } from './state';
import { Dialog, Icon, IconButton } from './ui';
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
  tavern: 'at the end of three or more in a straight row',
  barn: 'to the land of your card',
  harbour: 'out onto a lake',
  paddock: 'two steps straight, over anything',
};

const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);
const the = (helper: Helper): string => `the ${helper}`;
/** The four on this map. */
const helpersIn = ({ help }: Village): Helper[] => HELPERS.filter((one) => Object.values(help).includes(one));
/** How many of this kind help someone. */
const countOf = ({ help, seats }: Village, player: number, helper: Helper): number => seats[player]!.helpers.filter((place) => help[place] === helper).length;

/** Who is ahead, and what gives points in this game. All of it is one button, for a sheet that says the rest. */
export function Tally(props: BoardProps) {
  const { game, state, past } = props;
  const [isReading, setReading] = useState(false);
  const { now } = turnSoFar(props);
  return (
    <>
      <button type="button" className="scores" aria-label="What gives points" onClick={() => setReading(true)}>
        {game.players.map((player) => {
          const { left } = now.seats[player]!;
          const points = totalOf(now, player);
          return (
            <span key={player} className={`friend${player === now.player && (past || !game.ended) ? ' turn' : ''}${now.gone.includes(player) ? ' gone' : ''}`}>
              <Face member={memberWith(state, player)} size="small" color={paintOf(game.players, player)} look={state.online.includes(player) && player !== state.you ? 'lit' : 'plain'} />
              <span><Points of={points} />{left <= FEW && <i><svg className="house" viewBox="-9 -10 18 17"><House /></svg>{left}</i>}</span>
            </span>
          );
        })}
        <span className="goals">
          {now.goals.map((goal) => {
            const points = isPlayer(game, state.you) ? pointsFor(goal, now, state.you) : null;
            return <span key={goal}><Sign of={goal} />{points !== null && <Points of={points} />}</span>;
          })}
        </span>
      </button>
      {isReading && <Dialog title="What gives points" onClose={() => setReading(false)}><Score {...props} now={now} /></Dialog>}
    </>
  );
}
const FEW = 12; // From here on it matters how many houses someone has left.

/** A number that jumps when it changes, but not when you come to the table. */
function Points({ of }: { of: number }) {
  const [first] = useState(of);
  return <b key={of} className={of === first ? undefined : 'jumps'}>{of}</b>;
}

/** What you hold: your landmarks and your card, with the houses on it that you still have to build. Once they stand on the map, you are done in the same place. */
export function VillageControls(props: BoardProps) {
  const { game, state, past, onMove, sending = false, onPick } = props;
  const { now, words, asked, helper, places } = turnSoFar(props);
  if (game.ended && !past) return <div className="final"><Score {...props} now={now} isShort /></div>;
  if (!isPlayer(game, state.you)) return null;
  const { card } = now.seats[state.you]!;
  const canHelp = onMove && !sending ? helpersNow(now) : [];
  const count = onMove ? mustBuild(now) : 0;
  const isFull = helper === null && count > 0 && places.length === 0;
  const ask = (what: string): void => onPick?.(write(words, what === asked ? '' : what));
  /** Calls a helper, in the place of one who was called before and hasn't done anything yet. */
  const call = (one: Helper): void => {
    const done = helper === null ? words : words.slice(0, words.lastIndexOf(helper));
    onPick?.(write(one === helper ? done : [...done, one]));
  };
  return (
    <div className={onMove ? 'your-hand plays' : 'your-hand'} role="group" aria-label="Your card and landmarks">
      {onMove && words.length > 0 && <button type="button" className="undo" aria-label="Undo" disabled={sending} onClick={() => onPick?.(write(wordsBefore(words)))}><Icon of="undo" /></button>}
      {helpersIn(now).map((one) => {
        const many = countOf(now, state.you, one);
        const isCalled = helper === one;
        return (
          many > 0 && (
            <button
              key={one}
              type="button"
              className={canHelp.includes(one) || isCalled ? 'tile helps' : 'tile'}
              aria-pressed={isCalled || asked === `helper ${one}`}
              aria-label={canHelp.includes(one) ? `Use the ${one}` : capital(the(one))}
              onClick={() => (canHelp.includes(one) || isCalled ? call(one) : ask(`helper ${one}`))}
            >
              <svg aria-hidden="true" viewBox="-10.5 -14.5 21 27.5"><Tile of={one} tiles={many} /></svg>
            </button>
          )
        );
      })}
      {card && onMove && (count === 0 || isFull) ? (
        <button type="button" className="done your-move" disabled={sending || helper !== null} onClick={() => onMove([card, ...words].join(' '))}>{isFull ? 'Draw another card' : 'Done'}</button>
      ) : (
        card && (
          <button type="button" className="your-card" data-on={card} aria-pressed={asked === 'card'} aria-label={`Your card: ${card}`} onClick={() => ask('card')}>
            <LandOf card={card} />
            <span style={{ color: paintOf(game.players, state.you) }}>{Array.from({ length: count }, (_, house) => <svg key={house} className="house" viewBox="-9 -10 18 17"><House /></svg>)}</span>
          </button>
        )
      )}
    </div>
  );
}

/** What everyone gets their points for, and when. */
function Score({ game, state, now, isShort = false }: BoardProps & { now: Village; isShort?: boolean }) {
  const { players } = game;
  return (
    <table className="score">
      <thead><tr><td />{players.map((player) => <th key={player} scope="col"><Face member={memberWith(state, player)} size="small" color={paintOf(players, player)} /><span className="visually-hidden">{nameFor(state, player)}</span></th>)}</tr></thead>
      <tbody>
        {reasonsIn(now).map((reason) => (
          <tr key={reason}>
            <th scope="row"><Sign of={reason} /><span><strong>{GOAL[reason][0]}</strong>{!isShort && <p>{GOAL[reason][1]}</p>}</span></th>
            {players.map((player) => <td key={player}>{pointsFor(reason, now, player)}</td>)}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><th scope="row">Total</th>{players.map((player) => <td key={player}>{totalOf(now, player)}</td>)}</tr>
        {!isShort && (
          <>
            <tr><th scope="row">Houses left</th>{players.map((player) => <td key={player}>{now.seats[player]!.left}</td>)}</tr>
            <tr><th scope="row">Landmarks</th>{players.map((player) => <td key={player}>{now.seats[player]!.helpers.map((place) => <Picture key={place} of={now.help[place]!} />)}</td>)}</tr>
          </>
        )}
      </tfoot>
    </table>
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
      : helper ? `${isMover(helper) ? 'Which house? It goes' : 'One more house'} ${HELP[helper]}.`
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
  if (!isYours) return 'It helps you once every turn.';
  if (now.ready.includes(helper)) return mustBuild(now) > 0 && helpersNow(now).length === 0 ? 'It helps before your three houses or after them, not in between.' : 'There is nothing it can do right now.';
  return now.fresh.some((place) => now.help[place] === helper) ? 'It helps from your next turn on.' : 'It has helped you this turn.';
}
