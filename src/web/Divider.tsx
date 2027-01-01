import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Kind } from '../shared/game';
import { isTabletop } from './Board';
import { keepPulled, recallPulled } from './kept';
import { claimSwipes } from './swipe';

const SMALLEST = 200;
const STEP = 24; // An arrow key.
const STILL = 5; // How far a finger may slip in a tap.

/**
 * The line between a board and the chat under it. You pull it up for more chat, or down for a larger board. How far it goes is
 * in style.css. Each game remembers where you left it, on every width a table can have: an iPhone Duo has three.
 */
export function Divider({ kind }: { kind: Kind }) {
  const line = useRef<HTMLDivElement>(null);
  const grip = useRef<{ at: number | null; pulls: boolean }>({ at: null, pulls: false }); // Where on the line your finger is, and whether it is more than a tap.
  const [share, setShare] = useState(50);
  const what = isTabletop(kind) ? 'table' : kind; // A tabletop is always as wide as the screen, so there you pull its height.
  const table = (): HTMLElement => line.current!.parentElement!;
  const board = (): HTMLElement => table().querySelector<HTMLElement>('.game > :first-child')!;
  const lookAgain = (): void => setShare(Math.round((100 * (line.current!.nextElementSibling as HTMLElement).offsetHeight) / table().offsetHeight));

  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => {
      const size = recallPulled(what, table().offsetWidth);
      table().style.setProperty('--pulled', size ? `${size}px` : '');
      lookAgain();
    });
    watch.observe(table());
    return () => watch.disconnect();
  }, [kind]);

  useEffect(() => claimSwipes(line.current), []);

  const pull = (by: number): void => {
    const { width, height } = board().getBoundingClientRect();
    const size = what === 'table' ? Math.max(1.5 * SMALLEST, height + by) : Math.max(SMALLEST, width + (by * width) / height);
    table().style.setProperty('--pulled', `${size}px`);
  };
  /** Keeps what you asked for. That can be more than fits right now. */
  const leave = (): void => {
    keepPulled(what, table().offsetWidth, parseFloat(table().style.getPropertyValue('--pulled')));
    lookAgain();
  };
  const top = (): number => line.current!.getBoundingClientRect().top;
  const grab = ({ currentTarget, pointerId, clientY }: PointerEvent): void => {
    currentTarget.setPointerCapture(pointerId);
    grip.current = { at: clientY - top(), pulls: false };
  };
  const move = ({ clientY }: PointerEvent): void => {
    const { at, pulls } = grip.current;
    if (at === null) return;
    const by = clientY - at - top();
    if (!pulls && Math.abs(by) < STILL) return;
    grip.current.pulls = true;
    pull(by);
  };
  const letGo = (): void => {
    if (grip.current.pulls) leave();
    grip.current.at = null;
  };
  /** A tap was for the message that lies under it. */
  const pass = ({ clientX, clientY }: MouseEvent): void => {
    const [, under] = document.elementsFromPoint(clientX, clientY);
    if (!grip.current.pulls) under?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  return (
    <div
      ref={line}
      className="divider"
      role="slider"
      tabIndex={0}
      aria-label="Size of the chat"
      aria-orientation="vertical"
      aria-valuenow={share}
      onPointerDown={grab}
      onPointerMove={move}
      onLostPointerCapture={letGo}
      onClick={pass}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        pull(event.key === 'ArrowUp' ? -STEP : STEP);
        leave();
      }}
    />
  );
}
