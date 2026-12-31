import type { PointerEvent, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Game } from '../shared/game';
import type { Channel, Message } from '../shared/protocol';
import { colorOf, Face } from './art';
import { colorIn } from './Board';
import { HOLD, STILL } from './camera';
import type { Moment } from './GamePanel';
import { earlierBoard } from './GamePanel';
import type { LiveGroup } from './live';
import type { GroupState } from './state';
import { memberWith, momentOf, nameFor } from './state';
import { claimSwipes } from './swipe';

/** What your next message is about: a move, or a place on the board as it was after that move. */
export interface About {
  readonly ply: number;
  readonly spot: string | null;
}

interface Mark {
  readonly member: number;
  readonly spot: string;
  /** Whether you asked for it, so that a map should go there. */
  readonly wanted?: boolean;
}

/** What is marked on the board you see: by the message you look at, by friends who point right now, and by you. One each. */
export function marksOn(state: GroupState, channel: number, shown: number, about: About | null, marked: Message | undefined, wanted: boolean): readonly Mark[] {
  const friends = state.pointing.filter((pointer) => pointer.channel === channel && pointer.ply === shown);
  const yours = about?.ply === shown ? [{ member: state.you, spot: about.spot }] : [];
  const marks = new Map<number, Mark>();
  for (const { member, spot } of [...friends, ...yours]) if (spot) marks.set(member, { member, spot });
  if (marked?.spot && !marks.has(marked.member)) marks.set(marked.member, { member: marked.member, spot: marked.spot, wanted });
  return [...marks.values()];
}

/** Friends who have the game open see your mark for as long as it is there. It is sent again whenever someone comes back, since nobody else keeps it. */
export function useShowing(live: LiveGroup, channel: number, about: About | null, online: readonly number[]): void {
  const { ply = 0, spot = null } = about ?? {};
  const shows = spot !== null;
  useEffect(() => void (shows && live.point(channel, ply, spot)), [live, channel, ply, spot, online]);
  useEffect(() => (shows ? () => live.point(channel, ply, null) : undefined), [live, channel, shows]);
}

/**
 * The message whose mark is on the board, until you look at something else, and whether you asked for it.
 * One that comes with a new message shows by itself, if it is about the board you see.
 */
export function useMarked(state: GroupState, channel: Channel, shown: number): [Message | undefined, boolean, (message: number | null) => void] {
  const messages = state.threads[channel.id]?.messages ?? [];
  const [{ chosen, wanted }, choose] = useState<{ readonly chosen: number | null; readonly wanted: boolean }>({ chosen: null, wanted: false });
  const [seen, setSeen] = useState(channel.read);
  const fresh = messages.findLast(({ id, member, spot }) => id > seen && spot && member !== state.you);
  if (fresh) {
    setSeen(fresh.id);
    if (momentOf(fresh) === shown) choose({ chosen: fresh.id, wanted: false });
  }
  return [messages.find((message) => message.id === chosen && momentOf(message) === shown), wanted, (message) => choose({ chosen: message, wanted: true })];
}

export interface PointingProps {
  readonly marks: readonly Mark[];
  /** A finger landed on the board, whatever it goes on to do. */
  readonly onTouch: () => void;
  /** The place you point at, every time it changes. Null once you are off the board. */
  readonly onPoint: (spot: string | null) => void;
}

/** Hold a finger on a board and move it, to point. Works for any game: its board only has to say where its places are, with data-place. */
export function Pointing({ state, game, marks, onTouch, onPoint, children }: PointingProps & { state: GroupState; game: Game; children: ReactNode }) {
  const board = useRef<HTMLDivElement>(null);
  const press = useRef({ phase: 'up' as 'up' | 'down' | 'pointing' | 'let go', timer: 0, x: 0, y: 0, spot: null as string | null });
  const [held, setHeld] = useState(false);

  const pointAt = (x: number, y: number): void => {
    const spot = placeAt(board.current!, x, y);
    if (spot === press.current.spot) return;
    press.current.spot = spot;
    onPoint(spot);
  };
  const land = ({ isPrimary }: PointerEvent): void => {
    clearTimeout(press.current.timer); // Two fingers don't point.
    if (!isPrimary) return;
    onTouch();
    press.current.phase = 'up';
  };
  const begin = ({ isPrimary, button, target, pointerId, clientX: x, clientY: y }: PointerEvent): void => {
    const on = target as Element;
    if (!isPrimary || button !== 0 || on.closest('button:not([data-place])')) return;
    const timer = window.setTimeout(() => {
      on.setPointerCapture(pointerId); // Or a mouse would lose the board at its edge.
      press.current.phase = 'pointing';
      setHeld(true);
      pointAt(x, y);
    }, HOLD);
    press.current = { phase: 'down', timer, x, y, spot: null };
  };
  const move = ({ isPrimary, clientX, clientY }: PointerEvent): void => {
    if (!isPrimary) return;
    const { phase, timer, x, y } = press.current;
    if (phase === 'pointing') pointAt(clientX, clientY);
    else if (Math.hypot(clientX - x, clientY - y) > STILL) clearTimeout(timer);
  };
  /** Leaves the mark where it is. */
  const end = ({ isPrimary, type }: PointerEvent): void => {
    if (!isPrimary) return;
    clearTimeout(press.current.timer);
    press.current.phase = press.current.phase === 'pointing' && type === 'pointerup' ? 'let go' : 'up';
    setHeld(false);
  };
  // While you point, the movement is ours. A phone would take letting go for a swipe, and then swallow your next tap.
  useEffect(() => {
    const claim = (event: TouchEvent): void => void (press.current.phase === 'pointing' && event.preventDefault());
    const on = board.current!;
    on.addEventListener('touchmove', claim, { passive: false }); // React only listens in, and couldn't claim it.
    return () => on.removeEventListener('touchmove', claim);
  }, []);
  useEffect(() => claimSwipes(board.current), []);
  return (
    <div
      ref={board}
      className="pointing"
      onPointerDownCapture={land}
      onPointerDown={begin} // Doesn't hear of a finger that the board itself has a use for.
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={() => press.current.phase === 'down' && clearTimeout(press.current.timer)}
      onContextMenu={(event) => (press.current.phase === 'up' || press.current.phase === 'down' ? clearTimeout(press.current.timer) : event.preventDefault())}
      onTouchEnd={(event) => press.current.phase === 'let go' && event.preventDefault()} // Or the phone's keyboard would close.
      onClickCapture={(event) => {
        if (press.current.phase !== 'let go') return;
        press.current.phase = 'up';
        event.stopPropagation(); // That was no tap.
      }}
    >
      {children}
      {marks.map((mark) => <Ring key={mark.member} state={state} game={game} {...mark} held={held && mark.member === state.you} />)}
    </div>
  );
}

const REACH = 40; // How many pixels off a finger may be, on a board with room between its places.

/** Goes by where the places are, since a finger goes straight through a square that can't be pressed. */
function placeAt(board: Element, x: number, y: number): string | null {
  const [area, ...places] = [board, ...board.querySelectorAll('[data-place]')].map((one) => ({ one: one as HTMLElement, far: farFrom(one, x, y) }));
  const nearest = places.reduce((best, place) => (place.far <= best.far ? place : best), { one: board as HTMLElement, far: REACH });
  return area!.far > 0 ? null : (nearest.one.dataset.place ?? null);
}

function farFrom(one: Element, x: number, y: number): number {
  const { left, right, top, bottom } = one.getBoundingClientRect();
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

/** Yours has no letter on it. */
function Ring({ state, game, member, spot, wanted, held }: Mark & { state: GroupState; game: Game; held: boolean }) {
  const ring = useRef<HTMLSpanElement>(null);
  const someone = memberWith(state, member);
  const color = colorIn(game, member) ?? colorOf(someone);
  useLayoutEffect(() => {
    const { parentElement: board, style } = ring.current!;
    const lies = board!.querySelector(`[data-place="${CSS.escape(spot)}"]`);
    ring.current!.hidden = lies === null;
    if (!lies) return;
    const follow = (): void => {
      const place = lies.getBoundingClientRect();
      const { left, top, width, height } = board!.getBoundingClientRect();
      // In parts of the board, so that it stays in place when the board changes size.
      Object.assign(style, {
        left: `${(100 * (place.left - left)) / width}%`,
        top: `${(100 * (place.top - top)) / height}%`,
        width: `${(100 * place.width) / width}%`,
        height: `${(100 * place.height) / height}%`,
      });
    };
    follow();
    board!.addEventListener('moved', follow); // A map can move under it.
    if (wanted) lies.dispatchEvent(new Event('wanted', { bubbles: true }));
    return () => board!.removeEventListener('moved', follow);
  }, [spot, wanted]);
  return (
    <span ref={ring} className={held ? 'ring held' : 'ring'} style={{ '--face': color } as React.CSSProperties}>
      {member !== state.you && <Face member={someone} size="tiny" color={color} />}
    </span>
  );
}

/** A friend points at another moment than the one you see. Your board only goes there if you say so. */
export function PointsElsewhere({ state, channel, game, shown, onLook }: { state: GroupState; channel: number; game: Game; shown: number | null; onLook: (moment: Moment | null) => void }) {
  const played = game.moves.length;
  const pointer = state.pointing.findLast((one) => one.channel === channel && one.ply !== shown && one.ply <= played);
  if (!pointer) return null;
  const { member, ply } = pointer;
  return (
    <div className="offer">
      <Face member={memberWith(state, member)} size="small" color={colorIn(game, member)} />
      <p className="grow">{nameFor(state, member)} points at {earlierBoard(state, game, ply)}</p>
      <button type="button" className="small go-on" onClick={() => onLook(ply < played ? { ply, undone: false } : null)}>Look</button>
    </div>
  );
}
