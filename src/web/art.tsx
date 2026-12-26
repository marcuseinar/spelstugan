import type { Member } from '../shared/protocol';

const COLORS = ['#0F6E6E', '#8A2F7A', '#2456C7', '#9A4A12', '#4B6B1E', '#A32A4B', '#5A44B0', '#3B5A78'];
const WINDOWS = 4;
const MOST_WINDOWS = 8;

const initial = (name: string | null | undefined): string => Array.from(name ?? '')[0]?.toUpperCase() ?? '';

/** A friend's window in the cottage: lit while they are here, dark while they are away. Plain where neither matters. */
export function Face({ member, look = 'plain', size = 'medium' }: { member: Member | undefined; look?: 'lit' | 'dark' | 'plain'; size?: 'tiny' | 'small' | 'medium' | 'large' }) {
  const color = member?.name ? COLORS[member.id % COLORS.length] : '#6B7076';
  return (
    <span className={`face ${look} ${size}`} aria-hidden="true" style={{ '--face': color } as React.CSSProperties}>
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

export function Logo() {
  return (
    <svg className="logo" aria-hidden="true" viewBox="0 0 48 48">
      <path d="M3 23.5 24 6l21 17.5V26H3Z" />
      <path d="M8 25h32v17H8Z" />
      <rect x="14" y="29.5" width="8" height="8" rx="1.8" />
      <rect x="26" y="29.5" width="8" height="8" rx="1.8" />
    </svg>
  );
}
