import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { EmptyPlot, Face, SmallCottage } from './art';
import { YouDialog } from './dialogs';
import { NewGroupDialog } from './entry';
import type { MyGroup } from './groups';
import { countNew } from './news';
import { hop } from './route';
import { isYourTurn, memberWith, othersHere } from './state';
import { Icon } from './ui';

interface Props {
  readonly groups: readonly MyGroup[];
  /** The group you are in, or null when you look at what waits for you in all of them. */
  readonly at: string | null;
}

/** Your groups side by side, always within reach. You see from outside where someone is in, and where a game waits for you. */
export function Street({ groups, at }: Props) {
  const [dialog, setDialog] = useState<'new' | 'you' | null>(null);
  const close = (): void => setDialog(null);
  useEffect(close, [at]);
  useSky();
  const current = groups.find(({ live }) => live.id === at) ?? groups[0]!;
  const turns = groups.reduce((sum, group) => sum + turnsIn(group), 0);

  return (
    <nav className="street" aria-label="Your groups">
      <Place name="For you" current={at === null} turns={turns} news={at !== null && countNew() > 0 && 'something new in the app'} onOpen={() => hop('/')}>
        <span className="tray"><Icon of="tray" /></span>
      </Place>
      <hr />
      {groups.map((group) => {
        const { live, state, paint } = group;
        const news = state.channels.some(({ unread }) => unread > 0) && 'new messages';
        return (
          <Place key={live.id} name={state.name} current={live.id === at} turns={turnsIn(group)} here={othersHere(state).length} news={news} onOpen={() => hop(`/g/${live.id}`)}>
            <SmallCottage paint={paint} lit={othersHere(state).length} />
          </Place>
        );
      })}
      <button type="button" className="place" aria-label="New group" onClick={() => setDialog('new')}>
        <EmptyPlot />
        <span className="under">New</span>
      </button>
      <button type="button" className="place you" aria-label="You and this device" onClick={() => setDialog('you')}>
        <Face member={memberWith(current.state, current.state.you)} look="lit" />
      </button>
      {dialog === 'new' && <NewGroupDialog onClose={close} />}
      {dialog === 'you' && <YouDialog live={current.live} state={current.state} onClose={close} />}
    </nav>
  );
}

const turnsIn = ({ state }: MyGroup): number => state.channels.filter((channel) => isYourTurn(state, channel)).length;

interface PlaceProps {
  readonly name: string;
  readonly current: boolean;
  /** How many games wait for you there. */
  readonly turns: number;
  readonly here?: number;
  /** What there is to read, if there is something new. */
  readonly news?: string | false;
  readonly onOpen: () => void;
  readonly children: ReactNode;
}

function Place({ name, current, turns, here = 0, news = false, onOpen, children }: PlaceProps) {
  const about = [here > 0 && `${here} here now`, turns > 0 && `your turn in ${turns === 1 ? 'a game' : `${turns} games`}`, news];
  return (
    <button
      type="button"
      className={news ? 'place news' : 'place'}
      aria-current={current ? 'page' : undefined}
      aria-label={[name, ...about.filter(Boolean)].join(', ')}
      onClick={onOpen}
    >
      {children}
      {turns > 0 ? <span key={turns} className="turns">{turns}</span> : news && <span className="dot" />}
      <span className="under">{name}</span>
    </button>
  );
}

const NIGHT = ['#1B4336', '#0F1A16']; // --night in style.css, in the order of the two in index.html

/** The strip where a phone shows the time takes the colour of what's below it: the street while that is on screen, else the page. */
function useSky(): void {
  useEffect(() => {
    const strips = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = strips.map(({ content }) => content);
    for (const [index, strip] of strips.entries()) strip.content = NIGHT[index]!;
    return () => {
      for (const [index, strip] of strips.entries()) strip.content = before[index]!;
    };
  }, []);
}
