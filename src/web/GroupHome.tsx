import type { ReactNode } from 'react';
import { useState } from 'react';
import { isPlayer, opponentOf, turnOf } from '../shared/chess';
import type { Channel, Member } from '../shared/protocol';
import { Face } from './art';
import { MiniBoard } from './Board';
import { AddChannelDialog, InviteDialog, NewGameDialog, YouDialog } from './dialogs';
import { inApp, onIPhone } from './device';
import { resultOf } from './GamePanel';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import { go } from './route';
import type { GroupState } from './state';
import { isYourTurn, lastActive, nameFor, titleOf, writingIn } from './state';
import { Icon, IconButton } from './ui';
import { shortly } from './words';

type Open = 'invite' | 'channel' | 'you' | { readonly gameAgainst: number | undefined } | null;

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  /** The channel shown next to this, when there is room for both. */
  readonly open: number | undefined;
}

/** What is waiting for you first, then everything else with the latest on top. */
export function GroupHome({ live, state, open }: Props) {
  const [dialog, setDialog] = useState<Open>(null);
  const close = (): void => setDialog(null);
  const props = { live, state, onClose: close };

  const recent = state.channels.toSorted((a, b) => lastActive(b) - lastActive(a) || b.id - a.id);
  const waiting = recent.filter((channel) => isYourTurn(state, channel));
  const finished = recent.filter(({ game }) => game?.ended);
  const rest = recent.filter((channel) => !waiting.includes(channel) && !finished.includes(channel));
  const alone = state.members.filter(({ name }) => name !== null).length === 1;

  const row = (channel: Channel) => (
    <li key={channel.id}>
      <Conversation state={state} channel={channel} current={channel.id === open} onOpen={() => go(`/g/${live.id}/${channel.id}`)} />
    </li>
  );
  return (
    <nav className="home" aria-label={state.name}>
      <div className="scroll">
        <header>
          <h1>{state.name}</h1>
          <IconButton icon="more" label="You and this device" onClick={() => setDialog('you')} />
        </header>
        <Windows
          state={state}
          onPick={(member) => setDialog(member.id === state.you ? 'you' : { gameAgainst: member.id })}
          onInvite={() => setDialog('invite')}
        />
        {alone && (
          <section className="card welcome">
            <strong>It's just you so far</strong>
            <p className="quiet">Send your friends a link. They pick a name, and they're in.</p>
          </section>
        )}
        {waiting.length > 0 && <ul className="waiting" aria-label="Your turn">{waiting.map(row)}</ul>}
        <ul aria-label="Chats and games">{rest.map(row)}</ul>
        {finished.length > 0 && (
          <details open={finished.some(({ id }) => id === open)}>
            <summary>Finished games <span>{finished.length}</span></summary>
            <ul>{finished.map(row)}</ul>
          </details>
        )}
        {onIPhone && !inApp && (
          <button type="button" className="soft to-home" onClick={() => void moveToHomeScreen().then((text) => live.apply({ type: 'notice', text }))}>
            Add to Home Screen
          </button>
        )}
      </div>
      <footer>
        {alone ? (
          <button type="button" className="primary" onClick={() => setDialog('invite')}>Invite friends</button>
        ) : (
          <button type="button" className="primary" onClick={() => setDialog({ gameAgainst: undefined })}>New game</button>
        )}
        <button type="button" className="soft" onClick={() => setDialog('channel')}><Icon of="add" />Channel</button>
      </footer>
      {dialog === 'invite' && <InviteDialog {...props} />}
      {dialog === 'channel' && <AddChannelDialog {...props} />}
      {dialog === 'you' && <YouDialog {...props} />}
      {typeof dialog === 'object' && dialog !== null && <NewGameDialog {...props} against={dialog.gameAgainst} />}
    </nav>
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
          <button type="button" onClick={() => onPick(member)}>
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

function Conversation({ state, channel, current, onOpen }: { state: GroupState; channel: Channel; current: boolean; onOpen: () => void }) {
  const { game, unread } = channel;
  const at = lastActive(channel);
  return (
    <button type="button" className={unread > 0 ? 'conversation unread' : 'conversation'} aria-current={current ? 'page' : undefined} onClick={onOpen}>
      {game ? <MiniBoard moves={game.moves} flipped={game.black === state.you} /> : <span className="tile" aria-hidden="true">#</span>}
      <span className="grow">
        <strong>{titleOf(state, channel)}</strong>
        <span className="latest">{latestIn(state, channel)}</span>
        {isYourTurn(state, channel) && <span className="your-turn">Your turn</span>}
      </span>
      <span className="aside">
        {at > 0 && <time dateTime={new Date(at).toISOString()}>{shortly(at)}</time>}
        {unread > 0 && <span className="count" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
      </span>
    </button>
  );
}

/** The one line that says most: something new to read, else how the game stands. */
function latestIn(state: GroupState, channel: Channel): ReactNode {
  const { game, last, unread } = channel;
  const writing = writingIn(state, channel.id);
  if (writing !== null) return <em>{writing}</em>;
  // Against Bo, what Bo says needs no name.
  const known = game && isPlayer(game, state.you) && last?.member === opponentOf(game, state.you);
  const message = last && <>{!known && <b>{nameFor(state, last.member)} </b>}{last.text}</>;
  if (!game) return message ?? 'Nothing here yet';
  if (message && unread > 0) return message;
  const turn = turnOf(game);
  if (turn === null) return resultOf(state, game);
  if (turn !== state.you) return `${nameFor(state, turn)} to move`;
  const move = game.moves.at(-1);
  return move === undefined ? 'You make the first move' : `${titleOf(state, channel)} ${move.startsWith('O-O') ? 'castled' : `played ${move}`}`;
}
