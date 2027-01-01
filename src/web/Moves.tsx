import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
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

/** The log knows nothing about the game, only that it is played in moves that have names. */
interface Props {
  readonly moves: readonly string[];
  /** What else came of a move: "got a farm". */
  readonly noteOf: (move: number) => string;
  readonly roundOf: RoundOf;
  /** Whose round it is, when it is someone's own. */
  readonly markOf: ((move: number) => ReactNode) | undefined;
  /** How many moves had been played at the moment on the board. */
  readonly shown: number;
  readonly onMove: (ply: number) => void;
}

function Move({ moves, noteOf, shown, onMove, move }: Props & { move: number }) {
  const ply = move + 1;
  const note = noteOf(move);
  const isNow = ply === moves.length;
  return (
    <button type="button" className={`move${ply === shown ? (isNow ? ' now' : ' chosen') : ''}`} aria-current={ply === shown} onClick={() => onMove(ply)}>
      {moves[move]}{note && <small> {note}</small>}
    </button>
  );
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
        <span key={move}>
          {startsRound(move, roundOf) ? <i>{roundOf(move)}.</i> : move === first && <i>{roundOf(move)}…</i>}
          {(startsRound(move, roundOf) || move === first) && markOf?.(move)}
          <Move {...props} move={move} />
        </span>
      ))}
    </li>
  );
}

/** Every move in the game, a round at a time. */
export function MoveList({ comments, onComments, ...props }: Props & { comments: ReadonlyMap<number, number>; onComments: (ply: number) => void }) {
  const { moves, roundOf, markOf } = props;
  if (moves.length === 0) return <p className="quiet empty">No moves yet.</p>;
  return (
    <ol className={markOf ? 'move-list turns' : 'move-list'} aria-label="Moves">
      {roundsOf(moves.length, roundOf).map((round) => (
        <li key={round[0]}>
          <i>{roundOf(round[0]!)}.</i>
          {markOf?.(round[0]!)}
          <div>
            {round.map((move) => {
              const count = comments.get(move + 1);
              return (
                <span key={move}>
                  <Move {...props} move={move} />
                  {count !== undefined && (
                    <button type="button" className="comments" aria-label={`${count} ${count === 1 ? 'comment' : 'comments'} on ${moves[move]}`} onClick={() => onComments(move + 1)}>
                      <Icon of="comment" />{count}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}
