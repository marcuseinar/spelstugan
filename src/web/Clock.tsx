import { useEffect, useReducer, useRef, useState } from 'react';
import type { Game } from '../shared/game';
import { canWin, isPlayer, stillIn, turnOf } from '../shared/game';
import { inWords, isClock, isLate, isStrict, leftFor } from '../shared/time';
import type { LiveGroup } from './live';
import type { GroupState } from './state';
import { nameFor } from './state';

const HURRY = 30_000; // From here a clock is red.

/** What time it is for the server. Draws again as often as it takes to see time run out. */
function useNow({ ahead }: GroupState, game: Game): number {
  const [, draw] = useReducer((times: number) => times + 1, 0);
  const every = game.ended || game.since === undefined ? null : isClock(game) ? 250 : 15_000;
  useEffect(() => {
    if (every === null) return;
    const timer = setInterval(draw, every);
    return () => clearInterval(timer);
  }, [every]);
  return Date.now() + ahead;
}

interface Props {
  readonly state: GroupState;
  readonly game: Game;
}

/** After whose turn it is, in a list: " · 5 hours left", or without "left" where there is little room. */
export function LeftInList({ state, game, short = false }: Props & { short?: boolean }) {
  const now = useNow(state, game);
  const turn = turnOf(game);
  if (!game.time || turn === null) return null;
  return <> · {isLate(game, now) ? "time's up" : `${inWords(leftFor(game, turn, now), game.time)}${short ? '' : ' left'}`}</>;
}

/** The same next to a board, where a clock has a place of its own. */
export function TimeLeft({ state, game }: Props) {
  const now = useNow(state, game);
  const turn = turnOf(game);
  if (!game.time || turn === null) return null;
  const says = isLate(game, now)
    ? turn !== state.you ? 'Their time is up' : isStrict(game) ? "Time's up" : "Time's up. Move now!"
    : !isClock(game) ? `${inWords(leftFor(game, turn, now), game.time)} left`
    : game.since === undefined ? 'Clock waits' : null;
  return says && <span className="quiet">{says}</span>;
}

/** Everyone's clock, each in a place of its own, so that you see your bonus arrive when your turn is over. */
export function Clocks({ state, game }: Props) {
  const now = useNow(state, game);
  const before = useRef(game);
  const [paid, setPaid] = useState<number | null>(null);
  useEffect(() => {
    const [mover, ran] = [turnOf(before.current), before.current.since !== undefined];
    before.current = game;
    if (ran && mover !== turnOf(game)) setPaid(mover);
  }, [game]);

  const back = game.time?.back;
  if (back === undefined || game.ended) return null;
  const players = stillIn(game).toSorted((a, b) => Number(b === state.you) - Number(a === state.you));
  const bonus = `+${back / 1000}`;
  return (
    <ul className={players.length > 2 ? 'clocks many' : 'clocks'} aria-label="Clocks">
      {players.map((id) => {
        const left = leftFor(game, id, now);
        const runs = id === turnOf(game);
        return (
          <li key={id} className={!runs ? undefined : id === state.you ? 'runs yours' : 'runs'}>
            <span className="grow">{nameFor(state, id)}</span>
            {back > 0 && game.since !== undefined && (runs ? <em>{bonus}</em> : id === paid && <em className="paid" onAnimationEnd={() => setPaid(null)}>{bonus}</em>)}
            <b className={left < HURRY ? 'short' : undefined}>{inWords(left, game.time!)}</b>
          </li>
        );
      })}
    </ul>
  );
}

/** What those who wait can do when someone's time is up. On a strict clock there is nothing to choose. */
export function TimeIsUp({ live, state, game, channel }: Props & { live: LiveGroup; channel: number }) {
  const now = useNow(state, game);
  const [late, playing] = [turnOf(game), stillIn(game)];
  if (late === null || late === state.you || !isPlayer(game, state.you) || !playing.includes(state.you) || isStrict(game) || !isLate(game, now)) return null;
  return (
    <div className="time-up">
      <button type="button" className="small" onClick={() => live.send({ type: 'more-time', channel })}>Give more time</button>
      <button type="button" className="small go-on" onClick={() => live.send({ type: 'time-out', channel })}>{playing.length > 2 ? `Go on without ${nameFor(state, late)}` : canWin(game, state.you) ? 'Take the win' : 'Call it a draw'}</button>
    </div>
  );
}
