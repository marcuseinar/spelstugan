import type { Game } from './game';
import { stillIn, turnOf } from './game';

/** How long players may take. */
export interface Time {
  /** For one turn, or with `back` for the whole game. */
  readonly each: number;
  /** This much is given back after each turn. Nothing at all on a strict clock, and there whoever runs out is out. */
  readonly back?: number;
}

const [SECOND, MINUTE, HOUR, DAY] = [1_000, 60_000, 3_600_000, 86_400_000];

/** What you can choose from. A clock can be strict as well, and then gives nothing back. */
export const TIMES: readonly { readonly name: string; readonly time: Time }[] = [
  { name: '1 day', time: { each: DAY } },
  { name: '3 days', time: { each: 3 * DAY } },
  { name: '1 week', time: { each: 7 * DAY } },
  { name: '5 min', time: { each: 5 * MINUTE, back: 5 * SECOND } },
  { name: '10 min', time: { each: 10 * MINUTE, back: 5 * SECOND } },
  { name: '30 min', time: { each: 30 * MINUTE, back: 10 * SECOND } },
];

export const isClock = ({ time }: Game): boolean => time?.back !== undefined;
export const isStrict = ({ time }: Game): boolean => time?.back === 0;

/** A new game with this limit. A clock doesn't run yet: it waits until everyone has had a turn, so that nobody has to be there when a game begins. */
export const withTime = (game: Game, time: Time, now: number): Game => ({ ...game, time, ...(time.back === undefined && { since: now }) });

/** What someone has left right now, which is below zero when they are late. */
export function leftFor(game: Game, member: number, now: number): number {
  const { time, left, since } = game;
  if (!time) return Infinity;
  const had = left?.[member] ?? time.each;
  return since !== undefined && turnOf(game) === member ? had - (now - since) : had;
}

/** When the time of whoever's turn it is runs out, or never. */
export function upAt(game: Game): number {
  const turn = turnOf(game);
  return turn === null || !game.time || game.since === undefined ? Infinity : game.since + leftFor(game, turn, game.since);
}

/** When to remind them. On a clock that would be of no use. */
export const remindAt = (game: Game): number => (isClock(game) ? Infinity : upAt(game) - (game.time?.each ?? 0) / 3);

export const isLate = (game: Game, now: number): boolean => upAt(game) <= now;

/** The clocks after something happened in a game. Within a turn nothing changes. */
export function tick(before: Game, after: Game, now: number): Game {
  const [mover, { time, since }] = [turnOf(before), before];
  if (!time || mover === null || after.ended || turnOf(after) === mover) return after;
  const { each, back } = time;
  const left = { ...before.left, [mover]: back === undefined || since === undefined ? each : Math.max(0, leftFor(before, mover, now)) + back };
  const runs = since !== undefined || stillIn(after).every((player) => player in left);
  return { ...after, left, ...(runs && { since: now }) };
}

/** Whoever is late gets a whole new turn, or on a clock a fifth of what they began with. */
export function withMoreTime(game: Game, now: number): Game {
  const { each } = game.time!;
  return { ...game, since: now, left: { ...game.left, [turnOf(game)!]: isClock(game) ? each / 5 : each } };
}

const some = (count: number, what: string): string => `${count} ${what}${count === 1 ? '' : 's'}`;

/** "3 days", or "4:59" on a clock. */
export function inWords(ms: number, { back }: Time): string {
  if (back !== undefined) {
    const seconds = Math.max(0, Math.ceil(ms / SECOND));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
  if (ms > 1.5 * DAY) return some(Math.round(ms / DAY), 'day');
  if (ms > 1.5 * HOUR) return some(Math.round(ms / HOUR), 'hour');
  return some(Math.max(1, Math.round(ms / MINUTE)), 'minute');
}
