import type { PointerEvent, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { claimSwipes } from './swipe';

const STILL = 5; // How far a finger may slip in a tap.
const FLICK = 0.3; // This many pixels in a millisecond, and it goes all the way.
const PAUSE = 1500; // Before it comes out by itself, in milliseconds. First you see on the table what happened.

interface Props {
  /** What you find in it. */
  readonly label: string;
  /** The least you want to know while you play. It is always in sight. */
  readonly front: ReactNode;
  /** Whether it is out when you come to the table, or comes out later by itself. You can push it back. */
  readonly falls?: boolean;
  readonly children: ReactNode;
}

/** A drawer along the top of a table, for any game. Tap its front or pull it down, and it brings the rest with it. While it is out it can be pushed back from anywhere on the map, and it goes back when you do something else at the table. */
export function Drawer({ label, front, falls = false, children }: Props) {
  const [isOut, setOut] = useState(falls);
  const [pull, inside] = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const grip = useRef({ from: 0, by: 0, speed: 0, at: 0, holds: false, pulls: false });
  const fell = useRef(falls);
  useEffect(() => {
    if (falls === fell.current) return;
    fell.current = falls;
    const timer = setTimeout(() => setOut(falls), falls ? PAUSE : 0);
    return () => clearTimeout(timer);
  }, [falls]);
  useEffect(() => {
    if (!isOut) return;
    const table = pull.current!.closest('section')!;
    const putBack = ({ target }: Event): void => void ((target as Element).closest('.drawer, .veil') === null && setOut(false));
    table.addEventListener('click', putBack);
    return () => table.removeEventListener('click', putBack);
  }, [isOut]);
  useEffect(() => claimSwipes(pull.current, () => grip.current.holds), []);
  useLayoutEffect(() => {
    const { scrollHeight, clientHeight, style } = inside.current!;
    style.touchAction = scrollHeight > clientHeight ? 'pan-y' : 'none'; // If there is more than fits you read on in it, or else a finger anywhere pulls it.
  });

  const grab = ({ target, clientY, timeStamp }: PointerEvent): void => {
    grip.current = { from: clientY, by: 0, speed: 0, at: timeStamp, holds: inside.current!.style.touchAction === 'none' || !inside.current!.contains(target as Node), pulls: false };
  };
  const move = ({ pointerId, clientY, timeStamp }: PointerEvent): void => {
    const held = grip.current;
    const by = clientY - held.from;
    if (!held.holds || (!held.pulls && Math.abs(by) < STILL)) return;
    if (!held.pulls) pull.current!.setPointerCapture(pointerId);
    grip.current = { ...held, by, speed: (held.speed + (by - held.by) / Math.max(1, timeStamp - held.at)) / 2, at: timeStamp, pulls: true };
    pull.current!.dataset.pulled = '';
    pull.current!.style.setProperty('--by', `${by}px`);
  };
  const letGo = ({ timeStamp }: PointerEvent): void => {
    const { by, speed, at, holds, pulls } = grip.current;
    grip.current.holds = false;
    if (!holds || !pulls) return;
    delete pull.current!.dataset.pulled;
    pull.current!.style.removeProperty('--by');
    const isFlick = Math.abs(speed) > FLICK && timeStamp - at < 60;
    if (isFlick ? speed > 0 !== isOut : (isOut ? -by : by) > inside.current!.offsetHeight / 3) setOut(!isOut);
  };

  const hand = { onPointerDown: grab, onPointerMove: move, onPointerUp: letGo, onPointerCancel: letGo };
  return (
    <>
      <div ref={claimSwipes} className={isOut ? 'veil down' : 'veil'} {...hand} onClick={() => !grip.current.pulls && setOut(false)} />
      <div className="drawer">
        <div ref={pull} className={isOut ? 'pull out' : 'pull'} {...hand}>
          <div ref={inside} className="inside" inert={!isOut}>{children}</div>
          <button type="button" className="front" aria-label={label} aria-expanded={isOut} onClick={({ detail }) => (detail === 0 || !grip.current.pulls) && setOut(!isOut)}>{front}</button>
        </div>
      </div>
    </>
  );
}
