import { Menu } from '@base-ui/react/menu';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { opponentsOf, playerOf, turnOf, wordsFor } from '../shared/game';
import type { Channel, Member } from '../shared/protocol';
import { canManage } from '../shared/protocol';
import { Face } from './art';
import { MiniBoard } from './Board';
import { LeftInList } from './Clock';
import { inApp, onIPhone } from './device';
import { rematchAskedBy, resultOf } from './GamePanel';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import type { Opens } from './OpenDialog';
import { go } from './route';
import { inSight } from './screen';
import type { GroupState } from './state';
import { askingYou, isSending, isYourTurn, lastActive, latestFirst, nameFor, titleOf, writingIn } from './state';
import { Icon, IconButton } from './ui';
import { shortly } from './words';

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  /** The channel shown next to this, when there is room for both. */
  readonly open: number | undefined;
  readonly onOpen: (dialog: Opens) => void;
}

/** One group: who is in it, the games waiting for you, and then its channels and games, each in a place of their own. */
export function GroupHome({ live, state, open, onOpen }: Props) {
  const [looksBack, setLooksBack] = useState(false);

  const channels = state.channels.filter(({ game }) => !game);
  const games = state.channels.filter(({ game }) => game).sort(latestFirst);
  const turns = games.filter((channel) => isYourTurn(state, channel));
  const finished = games.filter(({ game }) => game?.ended && askingYou(state, game).length === 0);
  const running = games.filter((channel) => !turns.includes(channel) && !finished.includes(channel));
  const alone = state.members.filter(({ name }) => name !== null).length === 1;

  const openChannel = ({ id }: Channel) => () => go(`/g/${live.id}/${id}`);
  const gameRow = (channel: Channel) => (
    <li key={channel.id}>
      <Conversation sign={<BoardOf state={state} channel={channel} />} title={titleOf(state, channel)} detail={latestIn(state, channel)} channel={channel} current={channel.id === open} onOpen={openChannel(channel)} />
    </li>
  );
  return (
    <nav className="home" aria-label={state.name}>
      <div className="scroll">
        <header>
          <GroupMenu name={state.name} manages={canManage(state, state.you)} onPick={onOpen} />
          <IconButton icon="invite" label="Invite friends" onClick={() => onOpen('invite')} />
        </header>
        <Windows state={state} onPick={(member) => onOpen({ gameAgainst: member.id })} onInvite={() => onOpen('invite')} />
        {alone && (
          <section className="card welcome">
            <strong>It's just you so far</strong>
            <p className="quiet">Send your friends a link. They pick a name, and they're in.</p>
          </section>
        )}
        {turns.length > 0 && (
          <ul className="turn-cards" aria-label="Your turn">
            {turns.map((channel) => (
              <li key={channel.id}>
                <button type="button" className="card" aria-current={channel.id === open ? 'page' : undefined} onClick={openChannel(channel)}>
                  <BoardOf state={state} channel={channel} />
                  <span className="grow">
                    <strong>{titleOf(state, channel)}</strong>
                    <span className="latest">{latestIn(state, channel)}</span>
                    <span className="your-turn">Your turn{channel.game && <LeftInList state={state} game={channel.game} />}</span>
                  </span>
                  <Unread channel={channel} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <header className="section">
          <h2>Channels</h2>
          <IconButton icon="add" label="New channel" onClick={() => onOpen('channel')} />
        </header>
        <ul>
          {channels.map((channel) => (
            <li key={channel.id}>
              <Conversation
                sign={<span className="sign" aria-hidden="true">#</span>}
                title={channel.name}
                detail={channel.unread > 0 || writingIn(state, channel.id) !== null ? latestIn(state, channel) : null}
                channel={channel}
                current={channel.id === open}
                onOpen={openChannel(channel)}
              />
            </li>
          ))}
        </ul>
        {running.length > 0 && (
          <>
            <header className="section"><h2>Tables</h2></header>
            <ul>{running.map(gameRow)}</ul>
          </>
        )}
        {finished.length > 0 && (
          <details open={finished.some(({ id }) => id === open)} onToggle={({ currentTarget }) => setLooksBack(currentTarget.open)}>
            <summary>Finished tables <span>{finished.length}</span></summary>
            {looksBack && <ul>{finished.map(gameRow)}</ul>}
          </details>
        )}
        {onIPhone && !inApp && (
          <button type="button" className="soft to-home" onClick={() => void moveToHomeScreen().then((text) => live.apply({ type: 'notice', text }))}>
            Add to Home Screen
          </button>
        )}
      </div>
      {alone ? (
        <button type="button" className="primary next" onClick={() => onOpen('invite')}><Icon of="invite" />Invite friends</button>
      ) : (
        <button type="button" className="primary next" onClick={() => onOpen({ gameAgainst: undefined })}><Icon of="add" />New table</button>
      )}
    </nav>
  );
}

/** The name of the group, and behind it what you seldom need. */
function GroupMenu({ name, manages, onPick }: { name: string; manages: boolean; onPick: (dialog: Opens) => void }) {
  return (
    <Menu.Root>
      <h1 className="grow">
        <Menu.Trigger className="group-name"><span>{name}</span><Icon of="open" /></Menu.Trigger>
      </h1>
      <Menu.Portal>
        <Menu.Backdrop className="menu-backdrop" />
        <Menu.Positioner className="menu-place" positionMethod="fixed" align="start" sideOffset={4} collisionPadding={12} collisionBoundary={inSight()}>
          <Menu.Popup className="menu">
            {manages && <Menu.Item className="choice" onClick={() => onPick('edit')}><Icon of="edit" />Edit group</Menu.Item>}
            <Menu.Item className="choice" onClick={() => onPick('invite')}><Icon of="invite" />Invite friends</Menu.Item>
            <Menu.Item className="choice" onClick={() => onPick('channel')}><Icon of="add" />New channel</Menu.Item>
            <Menu.Item className="choice" onClick={() => onPick('device')}><Icon of="device" />Use on another device</Menu.Item>
            <Menu.Item className="choice bad" onClick={() => onPick('leave')}><Icon of="leave" />Leave this group</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Everyone in the group. A window is lit while its owner is here. */
function Windows({ state, onPick, onInvite }: { state: GroupState; onPick: (member: Member) => void; onInvite: () => void }) {
  const isHere = ({ id }: Member): boolean => id === state.you || state.online.includes(id);
  const rank = (member: Member): number => (member.id === state.you ? 0 : isHere(member) ? 1 : 2);
  const people = state.members.filter(({ name }) => name !== null).sort((a, b) => rank(a) - rank(b));
  return (
    <ul className="windows" aria-label="People">
      {people.map((member) => (
        <li key={member.id}>
          <button type="button" disabled={member.id === state.you} onClick={() => onPick(member)}>
            <Face member={member} look={isHere(member) ? 'lit' : 'dark'} size="large" />
            <span>{member.id === state.you ? 'You' : member.name}</span>
            {isHere(member) && member.id !== state.you && <span className="visually-hidden">, here now</span>}
          </button>
        </li>
      ))}
      <li>
        <button type="button" onClick={onInvite}>
          <span className="face large free"><Icon of="add" /></span>
          <span>Invite</span>
        </button>
      </li>
    </ul>
  );
}

const BoardOf = ({ state, channel: { game } }: { state: GroupState; channel: Channel }) =>
  game && <MiniBoard game={game} you={state.you} />;

export const Unread = ({ channel: { unread } }: { channel: Channel }) =>
  unread > 0 && <span className="count" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>;

interface ConversationProps {
  readonly sign: ReactNode;
  readonly title: ReactNode;
  /** A second line, for when there is something to tell. A channel where nothing happens stays small. */
  readonly detail: ReactNode;
  readonly channel: Channel;
  readonly current?: boolean;
  readonly onOpen: () => void;
}

export function Conversation({ sign, title, detail, channel, current = false, onOpen }: ConversationProps) {
  const at = lastActive(channel);
  return (
    <button type="button" className={channel.unread > 0 ? 'conversation unread' : 'conversation'} aria-current={current ? 'page' : undefined} onClick={onOpen}>
      {sign}
      <span className="grow">
        <strong>{title}</strong>
        {detail !== null && <span className="latest">{detail}</span>}
      </span>
      {detail !== null && (
        <span className="aside">
          {at > 0 && <time dateTime={new Date(at).toISOString()}>{shortly(at)}</time>}
          <Unread channel={channel} />
        </span>
      )}
    </button>
  );
}

/** The one line that says most: something new to read, else how the game stands. */
export function latestIn(state: GroupState, channel: Channel): ReactNode {
  const { game, last, unread } = channel;
  const writing = writingIn(state, channel.id);
  if (writing !== null) return <em>{writing}</em>;
  // Against Bo, what Bo says needs no name.
  const others = game ? opponentsOf(game, state.you) : [];
  const known = others.length === 1 && last?.member === others[0];
  const message = last && <>{!known && <b>{nameFor(state, last.member)} </b>}{last.text}</>;
  if (!game) return message ?? 'Nothing here yet';
  if (message && unread > 0) return message;
  const turn = turnOf(game);
  if (turn === null) return rematchAskedBy(state, game) ?? resultOf(state, game);
  if (turn !== state.you) return <>{nameFor(state, turn)} to move<LeftInList state={state} game={game} short /></>;
  if (isSending(state, channel.id)) return 'Sending your move';
  const move = game.moves.length - 1;
  return move < 0 ? 'You make the first move' : `${nameFor(state, playerOf(game, move))} ${wordsFor(game, move)}`;
}
