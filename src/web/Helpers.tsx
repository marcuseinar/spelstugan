import type { ReactNode } from 'react';
import { useState } from 'react';
import { isPlayer } from '../shared/game';
import type { Helper } from '../shared/land';
import { HELPERS } from '../shared/land';
import type { Reason, Village } from '../shared/village';
import { canStop, helpersNow, isMover, mustBuild, pointsFor, reasonsIn, totalOf, WHERE } from '../shared/village';
import { Face } from './art';
import type { BoardProps } from './Board';
import { Picture } from './landmarks';
import { memberWith, nameFor } from './state';
import { Dialog, IconButton } from './ui';
import { LandOf, turnSoFar, wordsBefore, write } from './Village';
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

/** Your card and your helpers, and next to them what gives points in this game. A tap on that tells the rest. */
export function VillageControls(props: BoardProps) {
  const { game, state, past, onMove, sending = false, onPick } = props;
  const [isReading, setReading] = useState(false);
  const { now, words, asked, helper } = turnSoFar(props);
  const you = isPlayer(game, state.you) ? state.you : null;
  const card = you === null ? null : now.seats[you]!.card;
  const canHelp = onMove && !sending ? helpersNow(now) : [];
  const ask = (what: string): void => onPick?.(write(words, what === asked ? '' : what));
  /** Calls a helper, in the place of one who was called before and hasn't done anything yet. */
  const call = (one: Helper): void => {
    const done = helper === null ? words : words.slice(0, words.lastIndexOf(helper));
    onPick?.(write(one === helper ? done : [...done, one]));
  };
  const read = (): void => setReading(true);
  const rest = isReading && <Dialog title="What gives points" onClose={() => setReading(false)}><Score {...props} now={now} /></Dialog>;
  if (game.ended && !past) return <><div className="kept"><Score {...props} now={now} onRead={read} /></div>{rest}</>;
  return (
    <>
      <div className="market" role="group" aria-label={you === null ? 'Landmarks' : 'Your card and landmarks'}>
        {card && (
          <button type="button" className="your-card" data-on={card} aria-pressed={asked === 'card'} aria-label={`Your card: ${card}`} onClick={() => ask('card')}>
            <LandOf card={card} />
          </button>
        )}
        {helpersIn(now).map((one) => {
          const count = you === null ? 1 : countOf(now, you, one);
          const isCalled = helper === one;
          return (
            <button
              key={one}
              type="button"
              className={`helper${canHelp.includes(one) || isCalled ? ' helps' : count === 0 ? ' none' : ''}`}
              aria-pressed={isCalled || asked === `helper ${one}`}
              aria-label={canHelp.includes(one) ? `Use the ${one}` : capital(the(one))}
              onClick={() => (canHelp.includes(one) || isCalled ? call(one) : ask(`helper ${one}`))}
            >
              <Picture of={one} />{count > 1 && <b>{count}</b>}
            </button>
          );
        })}
        <button type="button" className="goals" aria-label="What gives points" onClick={read}>
          {now.goals.map((goal) => <span key={goal}>{GOAL[goal][0]}{you !== null && <b>{pointsFor(goal, now, you)}</b>}</span>)}
        </button>
      </div>
      {rest}
    </>
  );
}

/** What everyone gets their points for, and when. Under the map there is no room to say when: then a tap on a goal does. */
function Score({ game, state, now, onRead }: BoardProps & { now: Village; onRead?: () => void }) {
  return (
    <table className="score">
      <thead><tr><td />{game.players.map((player) => <th key={player} scope="col"><Face member={memberWith(state, player)} size="tiny" color={paintOf(game.players, player)} /><span className="visually-hidden">{nameFor(state, player)}</span></th>)}</tr></thead>
      <tbody>
        {reasonsIn(now).map((reason) => (
          <tr key={reason}>
            <th scope="row">{onRead ? <button type="button" onClick={onRead}>{GOAL[reason][0]}</button> : <><strong>{GOAL[reason][0]}</strong><p>{GOAL[reason][1]}</p></>}</th>
            {game.players.map((player) => <td key={player}>{pointsFor(reason, now, player)}</td>)}
          </tr>
        ))}
      </tbody>
      {!onRead && <tfoot><tr><th scope="row">Total</th>{game.players.map((player) => <td key={player}>{totalOf(now, player)}</td>)}</tr></tfoot>}
    </table>
  );
}

// ---- What you asked about, or have to do next ---------------------------------------

/** In the place of whose turn it is, from the first house you build until you are done. */
export function aboutTurn(props: BoardProps): ReactNode {
  const { onMove, sending = false, onPick } = props;
  const { now, words, asked, helper, from, places } = turnSoFar(props);
  if (asked) return <><p className="grow says" role="status">{wordsAbout(props, now, asked)}</p><IconButton icon="close" label="Close" onClick={() => onPick?.(write(words))} /></>;
  const { card } = now.seats[now.player]!;
  const count = mustBuild(now);
  const isFull = helper === null && count > 0 && places.length === 0;
  if (!onMove || !card || (words.length === 0 && !isFull)) return null;
  const text =
    from !== null ? 'Where does it go?'
    : helper ? `${isMover(helper) ? 'Which house? It goes' : 'One more house'} ${HELP[helper]}.`
    : isFull ? `There is no room left ${WHERE[card]}.`
    : count > 0 ? `${count} more ${WHERE[card]}.`
    : helpersNow(now).length > 0 ? 'Done, or use a landmark?'
    : 'That is your turn.';
  return (
    <>
      <p className="grow says" role="status">{text}</p>
      {words.length > 0 && <button type="button" className="small" disabled={sending} onClick={() => onPick?.(write(wordsBefore(words)))}>Undo</button>}
      <button type="button" className="small go-on your-move" disabled={sending || helper !== null || !canStop(now)} onClick={() => onMove([card, ...words].join(' '))}>{isFull ? 'Draw another card' : 'Done'}</button>
    </>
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
