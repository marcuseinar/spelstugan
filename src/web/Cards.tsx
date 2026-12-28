import type { ReactNode } from 'react';
import { playerOf, roundOf } from '../shared/game';
import type { Card, Score } from '../shared/rails';
import { cardOf, choicesIn, isMade, nameOfTrack, POINTS, priceOf, railsAt, scoresIn } from '../shared/rails';
import type { Color } from '../shared/world';
import { COLORS, TRACKS, TRIPS } from '../shared/world';
import type { BoardProps } from './Board';
import { Engine, Wagon } from './fluent';
import { nameFor } from './state';
import { Icon, IconButton } from './ui';
import { isChoosing, keeping, PAINT, shownIn, Trips } from './World';

const SHADES: Partial<Record<Color, string>> = { black: '#4b575e', white: '#a9b4b9' };
const Picture = ({ of }: { of: Card }) => (of === 'engine' ? <Engine colors={Object.values(PAINT)} /> : <Wagon color={PAINT[of]} shade={SHADES[of]} />);

const points = (count: number): string => `${count} point${count === 1 ? '' : 's'}`;
const cards = (count: number, card: Card): string => `${count} ${card === 'engine' && count !== 1 ? 'engines' : card}`;
const signed = (number: number): string => `${number < 0 ? '−' : '+'}${Math.abs(number)}`;

/** The wagons on the table, and under them what you have in your hand. */
export function RailsControls({ game, state, ply, past, onMove, sending = false, picked = null, onPick }: BoardProps) {
  const rails = railsAt(game, ply);
  const { open, player, seats } = rails;
  const who = shownIn(rails, state.you, picked);
  const { hand, kept } = seats[who ?? player]!;
  const { offered } = seats[player]!;
  const choices = new Set(onMove && !sending ? choicesIn(rails) : []);
  const isOver = game.ended !== null && !past;
  // What came in during the last turn stands out, until somebody else has moved.
  const got = game.moves.slice(0, ply).filter((_, move) => playerOf(game, move) === who && roundOf(game, move) === roundOf(game, ply - 1)).map(cardOf);
  return (
    <>
      {offered && isChoosing(rails, onMove) ? (
        <Offer offered={offered} chosen={keeping(picked)} disabled={sending} onChoose={(places) => onPick?.(places.length > 0 ? `keep ${places.join(' ')}` : null)} />
      ) : (
        !isOver && (
          <div className={onMove || past || who === null ? 'market' : 'market waits'} role="group" aria-label="On the table">
            {open.map((card, place) => card === null ? <span key={place} /> : (
              <button key={`${place} ${card}`} type="button" disabled={!choices.has(`take ${place}`)} aria-label={`Take ${card === 'engine' ? 'an engine' : `a ${card} card`}`} onClick={() => onMove?.(`take ${place}`)}><Picture of={card} /></button>
            ))}
            <button type="button" className="pile" disabled={!choices.has('take')} aria-label="Take a card from the pile" onClick={() => onMove?.('take')}>?</button>
            <button type="button" className="pile" disabled={!choices.has('ask')} aria-pressed={picked === 'ask'} aria-label="New trips" onClick={() => onPick?.(picked === 'ask' ? null : 'ask')}><Trips /></button>
          </div>
        )
      )}
      {who !== null && hand && kept && (
        <div className="kept">
          {isOver ? (
            <Tally name={nameFor(state, who)} score={scoresIn(rails)[who]!} />
          ) : (
            <ul className="hand" aria-label={who === state.you ? 'Your hand' : `${nameFor(state, who)}'s hand`}>
              {(['engine', ...COLORS] as const).map((card) => (
                <li key={`${card} ${got.filter((one) => one === card).length}`} className={got.includes(card) ? 'got' : hand[card] === 0 ? 'none' : undefined} aria-label={cards(hand[card], card)}><Picture of={card} />{hand[card] > 0 && hand[card]}</li>
              ))}
            </ul>
          )}
          <div className="trips" role="group" aria-label="Trips">
            {kept.map((trip) => {
              const [from, to, worth] = TRIPS[trip]!;
              const [made, isPicked] = [isMade(rails, who, trip), picked === `trip ${trip}`];
              return (
                <button key={trip} type="button" className={made ? 'made' : isOver ? 'missed' : undefined} disabled={game.ended !== null} aria-pressed={isPicked} onClick={() => onPick?.(isPicked ? null : `trip ${trip}`)}>
                  {made && <Icon of="check" />}{from}–{to}<b>{isOver ? signed(made ? worth : -worth) : worth}</b>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

/** What someone got their points for, once the game is over. */
const Tally = ({ name, score: { tracks, longest, trips } }: { name: string; score: Score }) => (
  <p className="tally"><strong>{name}</strong> got {tracks} for tracks{longest > 0 && `, ${longest} for the longest path`} and {signed(trips)} for trips</p>
);

/** The trips you may choose from. The ones you tap show on the map. */
function Offer({ offered, chosen, disabled, onChoose }: { offered: readonly number[]; chosen: readonly number[]; disabled: boolean; onChoose: (places: number[]) => void }) {
  return (
    <div className="offered" role="group" aria-label="Trips to choose from">
      {offered.map((trip, place) => {
        const [from, to, worth] = TRIPS[trip]!;
        const isChosen = chosen.includes(place);
        return (
          <button key={trip} type="button" disabled={disabled} aria-pressed={isChosen} aria-label={`${from}–${to}, ${points(worth)}`} onClick={() => onChoose(isChosen ? chosen.filter((one) => one !== place) : [...chosen, place].toSorted())}>
            <span>{from}<br />{to}</span>
            <b><Trips />{worth}</b>
          </button>
        );
      })}
    </div>
  );
}

// ---- What you picked ---------------------------------------------------------------

/** What is said about it in the place of whose turn it is, with a button if that is something you can do. */
export function aboutPicked(props: BoardProps): ReactNode {
  const { game, ply, onMove, sending = false, picked = null, onPick } = props;
  if (picked === null || game.ended) return null;
  const [text, button] = wordsAbout(props, picked);
  return (
    <>
      <p className="grow says" role="status">{text}</p>
      {button && onMove ? (
        <button type="button" className="small go-on your-move" disabled={sending || !choicesIn(railsAt(game, ply)).includes(picked)} onClick={() => onMove(picked)}>{button}</button>
      ) : (
        <IconButton icon="close" label="Close" onClick={() => onPick?.(null)} />
      )}
    </>
  );
}

function wordsAbout({ game, state, ply, past, onMove }: BoardProps, picked: string): readonly [text: ReactNode, button?: string] {
  const rails = railsAt(game, ply);
  const { half, laid, seats } = rails;
  const [what, first] = picked.split(' ') as [string, string?];
  const number = Number(first);
  if (what === 'ask') return ['It takes your turn: you are offered three new trips, and have to keep at least one.', 'Ask'];
  if (what === 'keep') {
    return ["Nobody else sees them. If you don't make a trip, you lose its points.", `Keep ${keeping(picked).length}`];
  }
  if (what === 'friend') {
    const { pieces, cards: inHand, trips } = seats[number]!;
    return [<><strong>{nameFor(state, number)}</strong>: {pieces} piece{pieces === 1 ? '' : 's'} of track left, {inHand} card{inHand === 1 ? '' : 's'} and {trips} secret trip{trips === 1 ? '' : 's'}.</>];
  }
  if (what === 'trip') {
    const [from, to, worth] = TRIPS[number]!;
    const name = <strong>{from}–{to}</strong>;
    return [isMade(rails, state.you, number) ? <>{name} is done. It gives {points(worth)} in the end.</> : <>{name} gives {points(worth)} if your tracks link them, or −{worth} if not.</>];
  }

  const track = TRACKS[number]!;
  const [, , color, spaces] = track;
  const name = <strong>{nameOfTrack(number)}</strong>;
  const owner = laid[number];
  if (owner !== undefined) return [<>{name} is {owner === state.you ? 'your' : `${nameFor(state, owner)}'s`} track.</>];
  const costs = <>{name} costs {cards(spaces, color)} and gives {points(POINTS[spaces]!)}.</>;
  const { hand = null, pieces = 0 } = seats[state.you] ?? {};
  if (!hand || past) return [costs];
  if (pieces < spaces) return [<>{name} takes {spaces} pieces of track. You have {pieces} left.</>];
  const price = priceOf(hand, track);
  if (!price) return [<>{costs} You need {spaces - hand[color] - hand.engine} more.</>];
  if (!onMove) return [<>{costs} You have the cards.</>];
  if (half) return [<>{costs} You can lay it next turn.</>];
  const pay = [price[0] > 0 && cards(price[0], color), price[1] > 0 && cards(price[1], 'engine')].filter(Boolean).join(' and ');
  return [<>{name} gives {points(POINTS[spaces]!)}. You pay {pay}.</>, 'Lay it'];
}
