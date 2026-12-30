import type { ReactNode } from 'react';
import type { Goal, Reason } from '../shared/village';
import { painted } from './painted';

const small = (x: number, y: number): string => `M${x - 3.6} ${y}l3.6-3.4l3.6 3.4v4.4h-7.2z`;
const Houses = ({ at }: { at: readonly (readonly [x: number, y: number])[] }) => <path className="own" d={at.map(([x, y]) => small(x, y)).join('')} />;
const hexAt = (x: number, y: number): string => `M${x} ${y - 5.6}l4.8 2.8v5.6l-4.8 2.8l-4.8-2.8v-5.6z`;
const Places = ({ at }: { at: readonly (readonly [x: number, y: number])[] }) => <path fill="#fff3d3" stroke="#e0a21f" strokeWidth="1.8" d={at.map(([x, y]) => hexAt(x, y)).join('')} />;

/** What each goal asks for, as you would see it on the map. */
const SIGNS: Readonly<Record<Goal, ReactNode>> = {
  lakeside: <><path fill="#6fbdf0" d="M1.5 16.5q2.6-2.8 5.2 0t5.3 0t5.3 0t5.2 0V21a2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2z" /><path className="own" d="M5.6 7.6L12 1.6l6.4 6v6.2H5.6z" /></>,
  mountainside: <><path fill="#8f9ca5" d="M8.5 22L16 5.5L23.5 22z" /><path fill="#e9eef1" d="M8.5 22L16 5.5L15.4 22z" /><path className="own" d="M.8 15.4l5.4-5.2l5.4 5.2V22H.8z" /></>,
  neighbours: <><Places at={[[17, 12]]} /><path className="own" d="M.8 11.4l5.2-5l5.2 5V18H.8z" /></>,
  rows: <><path stroke="currentColor" strokeWidth="1.4" opacity="0.45" d="M1 7.4h22M1 15h22M1 22.6h22" /><Houses at={[[17.5, 3.4], [7, 11], [14, 18.6]]} /></>,
  street: <><path stroke="currentColor" strokeWidth="1.4" opacity="0.45" d="M1 5h22M1 20.4h22" /><Houses at={[[4.2, 12], [12, 12], [19.8, 12]]} /></>,
  hamlets: <><path fill="currentColor" opacity="0.28" d="M7 1.2a5.8 5.8 0 1 0 .01 0M18.6 6.2a5 5 0 1 0 .01 0M8.4 13.4a5.2 5.2 0 1 0 .01 0" /><path className="own" d="M3.4 7L7 3.6L10.6 7v4H3.4zM15.4 11.2l3.2-3l3.2 3v3.6h-6.4zM5.2 18.6l3.2-3l3.2 3v3.6H5.2z" /></>,
  town: <Houses at={[[8, 4.6], [16, 4.6], [4.2, 11.4], [12, 11.4], [19.8, 11.4], [8, 18.2], [16, 18.2]]} />,
  roads: <><Places at={[[5.6, 6.6], [18.4, 17.4]]} /><Houses at={[[13.4, 6.2], [10.8, 15]]} /></>,
  quarters: <><path fill="currentColor" opacity="0.28" d="M1 1h10.2v10.2H1zm11.8 0H23v10.2H12.8zM1 12.8h10.2V23H1z" /><path fill="#ffd36b" d="M12.8 12.8H23V23H12.8z" /><path fill="#1d2623" d="m14.3 20.8l-.6-5l2.3 1.9l1.9-2.9l1.9 2.9l2.3-1.9l-.6 5z" /></>,
  everywhere: <><path fill="currentColor" opacity="0.28" d="M.8.8h10.6v10.6H.8zm11.8 0h10.6v10.6H12.6zM.8 12.6h10.6v10.6H.8zm11.8 0h10.6v10.6H12.6z" /><Houses at={[[6.1, 5.6], [17.9, 5.6], [6.1, 17.4], [17.9, 17.4]]} /></>,
};

export const Sign = ({ of }: { of: Reason }) => (of === 'castles' ? <img className="goal" alt="" src={painted('castle')} /> : <svg aria-hidden="true" className="goal" viewBox="0 0 24 24">{SIGNS[of]}</svg>);
