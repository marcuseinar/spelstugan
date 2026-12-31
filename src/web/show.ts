import { useEffect, useMemo, useState } from 'react';
import type { Game } from '../shared/game';
import { beatIn, buzzIn, catchUpFrom } from './Board';
import type { Moment } from './GamePanel';
import { keepShown, recallShown } from './kept';
import { settings } from './settings';
import { roundAt } from './state';

/** How far your board has come in a game: how many moves it has shown, and whether the dice for the next one have landed. */
export interface Place {
  readonly ply: number;
  readonly thrown: boolean;
}

/** One thing that happens on a board, on its way from one place to the next. */
export interface Beat {
  readonly kind: 'roll' | 'climb' | 'fall' | 'anchor';
  readonly dice: readonly number[];
  /** How many moves had been played before it. */
  readonly from: number;
  readonly to: Place;
  /** In milliseconds, at normal speed. */
  readonly lasts: number;
  readonly speed: number;
  readonly says?: string;
}

export interface Shown {
  /** What you look at: a moment, or null for now. */
  readonly then: Moment | null;
  readonly goal: Place;
  readonly at: Place;
  readonly beat: Beat | null;
  /** Whether there was more to show than the latest move. */
  readonly behind: boolean;
}

/** What the board does when the game goes on, or when you look at another moment. The same object means nothing. */
export function follow(shown: Shown, game: Game, then: Moment | null, goal: Place, calm: boolean, playsMissed = true): Shown {
  let { at, beat, behind } = shown;
  if (then !== shown.then) {
    // One step forward shows the move, without its dice: they would only hold you up. Anything else goes there at once.
    at = goal.ply === shown.goal.ply + 1 ? { ply: shown.goal.ply, thrown: true } : goal;
    [beat, behind] = [null, false];
  }
  if (!beat) {
    behind ||= goal.ply - at.ply > 1;
    beat = calm || (behind && !playsMissed) ? null : beatIn(game, at, goal, behind);
    if (!beat) [at, behind] = [goal, false];
  }
  const same = then === shown.then && goal === shown.goal && at === shown.at && beat === shown.beat && behind === shown.behind;
  return same ? shown : { then, goal, at, beat, behind };
}

export const isCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays out what happens in a game on a board, one thing at a time. It starts from the place that `from` picks, given where the game is. */
export function usePlaying(game: Game, then: Moment | null, from: (now: Place) => Place) {
  const ply = then?.ply ?? game.moves.length;
  const thrown = then === null && game.dice !== undefined;
  const goal = useMemo(() => ({ ply, thrown }), [ply, thrown]);
  const [shown, setShown] = useState<Shown>(() => ({ then, goal, at: from(goal), beat: null, behind: false }));
  const next = follow(shown, game, then, goal, isCalm(), settings().missed);
  if (next !== shown) setShown(next);
  const { at, beat, behind } = next;
  useEffect(() => {
    if (!beat) return;
    return eachFrame((ms) => {
      if (ms * beat.speed >= beat.lasts) setShown((now) => (now.beat === beat ? { ...now, at: beat.to, beat: null } : now));
    });
  }, [beat]);
  return { at, beat, behind, skip: () => setShown((now) => ({ ...now, at: now.goal, beat: null })) };
}

/** Your board in a game. It also plays what you missed since you last saw it. */
export function useShow(group: string, channel: number, game: Game, then: Moment | null) {
  const round = roundAt(game);
  const show = usePlaying(game, then, (now) => {
    if (!settings().missed) return now;
    const ply = Math.max(recallShown(group, channel, round), catchUpFrom(game));
    return ply < now.ply ? { ply, thrown: false } : now;
  });
  const { at, beat, behind } = show;
  useEffect(() => {
    if (beat && !behind) navigator.vibrate?.(buzzIn(game, beat));
  }, [beat]);
  useEffect(() => {
    if (then === null) keepShown(group, channel, round, at.ply);
  }, [group, channel, round, then, at.ply]);
  return show;
}

/** How long a beat has been going, in its own time. */
export function useClock(beat: Beat | null): number {
  const [clock, setClock] = useState({ beat, ms: 0 });
  useEffect(() => (beat ? eachFrame((ms) => setClock({ beat, ms: ms * beat.speed })) : undefined), [beat]);
  return clock.beat === beat ? clock.ms : 0;
}

const PACES = { slow: 0.6, normal: 1, fast: 2.2 };

/** Tells how many milliseconds have passed, on every frame, at the pace you chose. It waits while the app is out of sight, and so does the show. */
function eachFrame(tell: (ms: number) => void): () => void {
  let first: number | undefined;
  let frame = requestAnimationFrame(function tick(now) {
    first ??= now;
    frame = requestAnimationFrame(tick);
    tell((now - first) * PACES[settings().pace]);
  });
  return () => cancelAnimationFrame(frame);
}
