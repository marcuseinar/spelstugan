import { useState } from 'react';
import type { Member } from '../shared/protocol';

const COLORS = ['#0F6E6E', '#8A2F7A', '#2456C7', '#9A4A12', '#4B6B1E', '#A32A4B', '#5A44B0', '#3B5A78'];
const WINDOWS = 4;
const MOST_WINDOWS = 8;

export const initial = (name: string | null | undefined): string => Array.from(name ?? '')[0]?.toUpperCase() ?? '';

export const colorOf = (member: Member | undefined): string => (member?.name ? COLORS[member.id % COLORS.length]! : '#6B7076');

/** Hands out the colours of a game: to each player the one nearest to their own that the others leave free. `nearest` has one for each of our own colours. */
export const handingOut = (colors: readonly string[], nearest: readonly string[]) => (players: readonly number[], player: number): string | undefined => {
  const free = new Set(colors);
  for (const one of players.toSorted((a, b) => a - b)) {
    const wanted = nearest[one % COLORS.length]!;
    const color = free.has(wanted) ? wanted : [...free][0];
    if (one === player) return color;
    free.delete(color!);
  }
  return undefined;
};

interface FaceProps {
  readonly member: Member | undefined;
  readonly look?: 'lit' | 'dark' | 'plain';
  readonly size?: 'tiny' | 'small' | 'medium' | 'large' | 'huge';
  /** Their colour in a game, which also frames their picture. */
  readonly color?: string | undefined;
}

/** A friend's window in the cottage: lit while they are here, dark while they are away. Plain where neither matters. Shows their picture, or else their letter. */
export function Face({ member, look = 'plain', size = 'medium', color }: FaceProps) {
  const [missing, setMissing] = useState<string | null>(null);
  const picture = member?.picture;
  const style = { '--face': color ?? colorOf(member) } as React.CSSProperties;
  // At its smallest a picture is only a smudge, and the letter isn't.
  if (picture && picture !== missing && size !== 'tiny') {
    return <img src={picture} alt="" draggable={false} className={`face ${look} ${size}${color ? ' framed' : ''}`} style={style} onError={() => setMissing(picture)} />;
  }
  return (
    <span className={`face ${look} ${size}`} aria-hidden="true" style={style}>
      {initial(member?.name) || '–'}
    </span>
  );
}

export interface Someone {
  readonly name: string;
  readonly here: boolean;
}

/** The cottage itself, with a window for everyone in the group and a few to spare. */
export function Cottage({ people }: { people: readonly Someone[] }) {
  const room = Math.min(MOST_WINDOWS, Math.max(WINDOWS, Math.ceil(people.length / WINDOWS) * WINDOWS));
  const over = people.length - room;
  return (
    <div className="cottage" aria-hidden="true">
      <div className="roof" />
      <div className="wall">
        {Array.from({ length: room }, (_, index) => {
          const last = over > 0 && index === room - 1;
          const someone = last ? undefined : people[index];
          return <span key={index} className={someone?.here ? 'window lit' : 'window'}>{last ? `+${over + 1}` : initial(someone?.name)}</span>;
        })}
      </div>
    </div>
  );
}

// What you'd paint a cottage with. All of them stand out against the street, and none looks like the orange of your turn.
const PAINTS = ['#B04A36', '#4F86B0', '#6D9C7B', '#8A79C0', '#A05C86', '#3F9490', '#7C8B96', '#A06F4C'];

/** A colour for a group: always the same, unless one of the cottages before it already has it. */
export function paintFor(group: string, taken: readonly string[]): string {
  const first = Array.from(group).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % PAINTS.length;
  const choices = [...PAINTS.slice(first), ...PAINTS.slice(0, first)];
  return choices.find((paint) => !taken.includes(paint)) ?? choices[0]!;
}

/** A group seen from the street. A window is lit for each friend who is there, as far as there are windows. */
export function SmallCottage({ paint, lit = 0 }: { paint: string; lit?: number }) {
  return (
    <svg className="small-cottage" aria-hidden="true" viewBox="0 0 46 42" style={{ '--paint': paint } as React.CSSProperties}>
      <CottageFront lit={lit} />
    </svg>
  );
}

/** The same cottage in a larger picture. It is 46 wide and 42 high there. */
export const CottageFront = ({ lit }: { lit: number }) => (
  <>
    <path className="chimney" d="M31 4h5.5v11H31Z" />
    <path className="gable" d="M21.2 2.7a2.8 2.8 0 0 1 3.6 0l18.3 15.2c1.5 1.3.6 3.7-1.4 3.7H4.3c-2 0-2.9-2.4-1.4-3.7Z" />
    <path className="front" d="M7 21.6h32V36a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4Z" />
    {[11.5, 20, 28.5].map((x, index) => (
      <g key={x} className={index < lit ? 'lit' : undefined}>
        <rect className="far glow" x={x - 4} y="22" width="14" height="16" rx="6" />
        <rect className="glow" x={x - 2} y="24" width="10" height="12" rx="3.5" />
        <rect className="pane" x={x} y="26" width="6" height="8" rx="1.5" />
      </g>
    ))}
  </>
);

/** Where a cottage could stand. */
export function EmptyPlot() {
  return (
    <svg className="small-cottage plot" aria-hidden="true" viewBox="0 0 46 42">
      <path d="M7 20.5V36a4 4 0 0 0 4 4h24a4 4 0 0 0 4-4V20.5M3 21 23 4l20 17" />
      <path className="plus" d="M23 22v11M17.5 27.5h11" />
    </svg>
  );
}
