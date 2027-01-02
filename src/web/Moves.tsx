import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { Part } from '../shared/game';
import { listOf } from '../shared/words';
import { trying } from './kept';
import type { RoundOf, Stretch } from './log';
import { foldedUntil, roundsOf, startsRound } from './log';
import { go, useHash } from './route';
import { Icon } from './ui';

/** What a game shows beside its board. */
export type View = 'chat' | 'moves' | 'both';
const VIEWS: Readonly<Record<View, string>> = { chat: 'Chat', moves: 'Moves', both: 'Both' };
const KEPT_AS = 'game-view';

/** The same for every game on this device. */
export function useView(): [View, (view: View) => void] {
  const [view, setView] = useState<View>(() => {
    const kept = trying(() => localStorage.getItem(KEPT_AS));
    return kept !== null && kept in VIEWS ? (kept as View) : 'chat';
  });
  const choose = (next: View): void => {
    setView(next);
    trying(() => localStorage.setItem(KEPT_AS, next));
  };
  // A notification about a message leads to the chat, whatever you like to see otherwise.
  const hash = useHash();
  useEffect(() => {
    if (hash !== '#chat') return;
    if (view === 'moves') setView('chat');
    go(location.pathname, { replace: true });
  }, [hash]);
  return [view, choose];
}

export function ViewSwitch({ view, onView, unseen }: { view: View; onView: (view: View) => void; unseen: boolean }) {
  return (
    <div className="views" role="group" aria-label="Show">
      {(Object.keys(VIEWS) as View[]).map((one) => (
        <button key={one} type="button" aria-pressed={one === view} onClick={() => onView(one)}>
          {VIEWS[one]}
          {one === 'chat' && unseen && <span className="unseen" role="img" aria-label="New messages" />}
        </button>
      ))}
    </div>
  );
}

/** The log knows nothing about the game, only that it is played in moves, and that these are made of parts that have names. */
interface Props {
  /** How many moves have been played. */
  readonly played: number;
  readonly partsOf: (move: number) => readonly Part[];
  readonly roundOf: RoundOf;
  /** Whose round it is, when it is someone's own. */
  readonly markOf: ((move: number) => ReactNode) | undefined;
  /** How many moves had been played at the moment on the board, and which part of the last one that is, if not the whole move. */
  readonly shown: number;
  readonly part: number | undefined;
  readonly onMove: (ply: number, part: number) => void;
}

/** Each part of a move, with what stands before the first one and after the last. */
function Move({ played, partsOf, shown, part, onMove, move, before, after }: Props & { move: number; before?: ReactNode; after?: ReactNode }) {
  const ply = move + 1;
  const parts = partsOf(move);
  return parts.map(({ name, words: [, ...more] }, index) => {
    const isLast = index === parts.length - 1;
    const isShown = ply === shown && index + 1 === (part ?? parts.length);
    return (
      <span key={index}>
        {index === 0 && before}
        <button type="button" className={`move${isShown ? (isLast && ply === played ? ' now' : ' chosen') : ''}`} aria-current={isShown} onClick={() => onMove(ply, index + 1)}>
          {name}{more.length > 0 && <small> {more.join(', ')}</small>}
        </button>
        {isLast && after}
      </span>
    );
  });
}

/** Moves in the chat, in a line between the messages. */
export function MoveLine({ stretch, ...props }: Props & { stretch: Stretch }) {
  const [unfolded, setUnfolded] = useState(false);
  const { shown, roundOf, markOf } = props;
  const [from, to] = stretch;
  const fold = foldedUntil(stretch, roundOf);
  const lookingInside = shown > from && shown <= fold;
  const first = unfolded || lookingInside ? from : fold;
  if (from === to) return null;
  return (
    <li className="move-line">
      {first > from && <button type="button" className="fold" onClick={() => setUnfolded(true)}>{markOf ? 'Turns' : 'Moves'} {roundOf(from)}–{roundOf(first - 1)}</button>}
      {Array.from({ length: to - first }, (_, index) => first + index).map((move) => (
        <Move
          key={move}
          {...props}
          move={move}
          before={
            <>
              {startsRound(move, roundOf) ? <i>{roundOf(move)}.</i> : move === first && <i>{roundOf(move)}…</i>}
              {(startsRound(move, roundOf) || move === first) && markOf?.(move)}
            </>
          }
        />
      ))}
    </li>
  );
}

/** Every move in the game, a round at a time. */
export function MoveList({ comments, onComments, ...props }: Props & { comments: ReadonlyMap<number, number>; onComments: (ply: number) => void }) {
  const { played, partsOf, roundOf, markOf } = props;
  if (played === 0) return <p className="quiet empty">No moves yet.</p>;
  return (
    <ol className={markOf ? 'move-list turns' : 'move-list'} aria-label="Moves">
      {roundsOf(played, roundOf).map((round) => (
        <li key={round[0]}>
          <i>{roundOf(round[0]!)}.</i>
          {markOf?.(round[0]!)}
          <div>
            {round.map((move) => {
              const count = comments.get(move + 1);
              return (
                <Move
                  key={move}
                  {...props}
                  move={move}
                  after={
                    count !== undefined && (
                      <button type="button" className="comments" aria-label={`${count} ${count === 1 ? 'comment' : 'comments'} on ${listOf(partsOf(move).map(({ name }) => name))}`} onClick={() => onComments(move + 1)}>
                        <Icon of="comment" />{count}
                      </button>
                    )
                  }
                />
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}
