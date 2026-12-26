import type { ReactNode } from 'react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChannelView } from './ChannelView';
import { AddChannelDialog, InviteDialog, NewGameDialog, YouDialog } from './dialogs';
import { inApp, onIPhone } from './device';
import { DeadEnd, SignInFirst } from './entry';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import { useLiveGroup } from './live';
import type { Me } from './me';
import { useMe } from './me';
import { go } from './route';
import type { Channel } from '../shared/protocol';
import type { GroupState } from './state';
import { isYourTurn, memberWith, titleOf } from './state';
import { Avatar, IconButton } from './ui';

const WIDE = matchMedia('(min-width: 700px)');

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      WIDE.addEventListener('change', changed);
      return () => WIDE.removeEventListener('change', changed);
    },
    () => WIDE.matches,
  );
}

interface ScreenProps {
  readonly id: string;
  readonly channel: number | null;
}

/** Starts over after signing in, because a turned-away connection doesn't try again by itself. */
export function GroupScreen(props: ScreenProps) {
  const [round, setRound] = useState(0);
  return <OpenGroup key={round} {...props} onSignedIn={() => setRound(round + 1)} />;
}

function OpenGroup({ id, channel: chosen, onSignedIn }: ScreenProps & { onSignedIn: () => void }) {
  const [me, askMeAgain] = useMe();
  const [live, state] = useLiveGroup(id);
  const wide = useWide();
  const waiting = state.channels.reduce((sum, channel) => sum + channel.unread + (isYourTurn(state, channel) ? 1 : 0), 0);

  useEffect(() => {
    document.title = `${waiting > 0 ? `(${waiting}) ` : ''}${state.name || 'Spelstugan'}`;
    return () => void (document.title = 'Spelstugan');
  }, [waiting, state.name]);
  useEffect(() => {
    if (state.ended === 'left') go('/', { replace: true });
  }, [state.ended]);

  if (state.ended === 'not-signed-in') return <SignInFirst group={id} onSignedIn={onSignedIn} />;
  if (state.ended === 'no-group') return <DeadEnd reason="This group doesn't exist any more." />;
  if (state.session === 0) return <main className="page"><p className="quiet">Opening your group.</p></main>;

  const open = state.channels.find((channel) => channel.id === chosen) ?? (wide ? state.channels.find(({ game }) => !game) : undefined);
  return (
    <div className="group">
      {(wide || !open) && <Sidebar live={live} state={state} open={open?.id} me={me} askMeAgain={askMeAgain} />}
      {open && <ChannelView key={open.id} live={live} state={state} channel={open} back={wide ? null : `/g/${id}`} />}
      <Notice live={live} state={state} />
    </div>
  );
}

type Open = 'game' | 'invite' | 'channel' | 'you' | null;

interface SidebarProps {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly open: number | undefined;
  readonly me: Me | null;
  readonly askMeAgain: () => void;
}

function Sidebar({ live, state, open, me, askMeAgain }: SidebarProps) {
  const [dialog, setDialog] = useState<Open>(null);
  const close = (): void => setDialog(null);
  const you = state.members.find(({ id }) => id === state.you);
  const people = state.members.filter(({ name }) => name !== null);
  const props = { live, state, onClose: close };

  const linkProps = (channel: Channel) => ({ channel, current: channel.id === open, onOpen: () => go(`/g/${live.id}/${channel.id}`) });
  const games = state.channels.filter(({ game }) => game).reverse();
  const running = games.filter(({ game }) => !game?.ended).sort((a, b) => Number(isYourTurn(state, b)) - Number(isYourTurn(state, a)));
  const finished = games.filter(({ game }) => game?.ended);
  const gameRow = (channel: Channel) => (
    <li key={channel.id}>
      <ChannelButton {...linkProps(channel)}>
        <span className="pair">
          <Avatar member={memberWith(state, channel.game!.white)} />
          <Avatar member={memberWith(state, channel.game!.black)} />
        </span>
        <span className="grow">{titleOf(state, channel)}</span>
        {isYourTurn(state, channel) && <span className="your-turn">Your turn</span>}
      </ChannelButton>
    </li>
  );

  return (
    <nav className="sidebar" aria-label={state.name}>
      <header>
        <h1>{state.name}</h1>
        <button type="button" onClick={() => setDialog('invite')}>Invite</button>
      </header>
      <section>
        <div className="heading"><h2>Games</h2></div>
        {running.length === 0 && <p className="quiet hint">No games right now.</p>}
        <ul>{running.map(gameRow)}</ul>
        <button type="button" className="primary new-game" onClick={() => setDialog('game')}>New game</button>
        {finished.length > 0 && (
          <details open={finished.some(({ id }) => id === open)}>
            <summary className="row">Finished games <span className="quiet">{finished.length}</span></summary>
            <ul>{finished.map(gameRow)}</ul>
          </details>
        )}
      </section>
      <section>
        <div className="heading">
          <h2>Channels</h2>
          <IconButton icon="add" label="New channel" onClick={() => setDialog('channel')} />
        </div>
        <ul>
          {state.channels.filter(({ game }) => !game).map((channel) => (
            <li key={channel.id}>
              <ChannelButton {...linkProps(channel)}>
                <span aria-hidden="true" className="hash">#</span>
                <span className="grow">{channel.name}</span>
              </ChannelButton>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <div className="heading"><h2>People</h2></div>
        <ul>
          {people.map((member) => (
            <li key={member.id} className="row">
              <Avatar member={member} />
              <span className="grow">{member.name}{member.id === state.you && <span className="quiet"> (you)</span>}</span>
              {state.online.includes(member.id) && <span className="here">Here now</span>}
            </li>
          ))}
        </ul>
        {people.length === 1 && <p className="quiet hint">It's just you so far. Invite someone to talk to.</p>}
      </section>
      <footer>
        {onIPhone && !inApp && (
          <button type="button" className="row" onClick={() => void moveToHomeScreen().then((text) => live.apply({ type: 'notice', text }))}>
            Add to Home Screen
          </button>
        )}
        <button type="button" className="row" onClick={() => setDialog('you')}>
          <Avatar member={you} />
          <span className="grow">You and this device</span>
          {me?.passkeys === 0 && <span className="quiet">Save your sign-in</span>}
        </button>
      </footer>
      {dialog === 'game' && <NewGameDialog {...props} />}
      {dialog === 'invite' && <InviteDialog {...props} />}
      {dialog === 'channel' && <AddChannelDialog {...props} />}
      {dialog === 'you' && <YouDialog {...props} me={me} askMeAgain={askMeAgain} />}
    </nav>
  );
}

interface ChannelButtonProps {
  readonly channel: Channel;
  readonly current: boolean;
  readonly onOpen: () => void;
  readonly children: ReactNode;
}

function ChannelButton({ channel: { unread }, current, onOpen, children }: ChannelButtonProps) {
  return (
    <button type="button" className={unread > 0 ? 'row unread' : 'row'} aria-current={current ? 'page' : undefined} onClick={onOpen}>
      {children}
      {unread > 0 && <span className="count" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
    </button>
  );
}

function Notice({ live, state }: { live: LiveGroup; state: GroupState }) {
  useEffect(() => {
    if (state.notice === null) return;
    const timer = setTimeout(() => live.apply({ type: 'notice', text: null }), 6000);
    return () => clearTimeout(timer);
  }, [live, state.notice]);
  return <div className="notice" role="status">{state.notice ?? (state.connected ? null : 'Reconnecting')}</div>;
}
