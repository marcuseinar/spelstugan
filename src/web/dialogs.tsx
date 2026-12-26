import { useEffect, useState } from 'react';
import { isPlayer } from '../shared/chess';
import { LIMITS } from '../shared/protocol';
import type { LiveGroup } from './live';
import type { Me } from './me';
import { savePasskey } from './me';
import { deviceLink, go, inviteLink } from './route';
import { post } from './api';
import type { GroupState } from './state';
import { Avatar, Dialog, Field, ShareLink } from './ui';

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly onClose: () => void;
}

export function InviteDialog({ live, state, onClose }: Props) {
  return (
    <Dialog title="Invite friends" onClose={onClose}>
      <p>Anyone with this link can join, so send it only to people you want here.</p>
      <ShareLink link={inviteLink(live.id, state.invite)} title={`Join ${state.name}`} />
      <button type="button" onClick={() => live.send({ type: 'replace-invite' })}>Make a new link</button>
      <p className="quiet">Making a new link stops the old one from working. Everyone already here stays.</p>
    </Dialog>
  );
}

/** Starts a game and opens it as soon as the server has made it. */
export function useStartGame(live: LiveGroup, state: GroupState, opened: () => void = () => {}): (against: number) => void {
  const [asked, setAsked] = useState<{ against: number; after: number } | null>(null);
  const made = asked && state.channels.find(({ id, game }) => id > asked.after && game && isPlayer(game, state.you) && isPlayer(game, asked.against));
  useEffect(() => {
    if (!made) return;
    setAsked(null);
    opened();
    go(`/g/${live.id}/${made.id}`);
  }, [made]);
  return (against) => {
    setAsked({ against, after: Math.max(0, ...state.channels.map(({ id }) => id)) });
    live.send({ type: 'new-game', against });
  };
}

export function NewGameDialog({ live, state, onClose }: Props) {
  const start = useStartGame(live, state, onClose);
  const others = state.members.filter(({ id, name }) => name !== null && id !== state.you);
  return (
    <Dialog title="Play chess against" onClose={onClose}>
      <ul className="opponents">
        {others.map((member) => (
          <li key={member.id}>
            <button type="button" className="row" onClick={() => start(member.id)}>
              <Avatar member={member} />
              <span className="grow">{member.name}</span>
              {state.online.includes(member.id) && <span className="here">Here now</span>}
            </button>
          </li>
        ))}
      </ul>
      {others.length === 0 && <p>Nobody else is here yet. Invite a friend, then start a game.</p>}
    </Dialog>
  );
}

export function AddChannelDialog({ live, state, onClose }: Props) {
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => () => live.apply({ type: 'notice', text: null }), [live]);
  const made = state.channels.find(({ name }) => name === asked);
  useEffect(() => {
    if (!made) return;
    onClose();
    go(`/g/${live.id}/${made.id}`);
  }, [made]);
  return (
    <Dialog title="New channel" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get('name')).replace(/\s+/g, ' ').trim();
          live.send({ type: 'add-channel', name });
          setAsked(name);
        }}
      >
        <Field label="What is it about?" name="name" maxLength={LIMITS.channelName} pattern=".*\S.*" autoFocus required />
        {state.notice && <p className="problem" role="alert">{state.notice}</p>}
        <button className="primary">Add channel</button>
      </form>
    </Dialog>
  );
}

export function YouDialog({ live, state, onClose, me, askMeAgain }: Props & { me: Me | null; askMeAgain: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [erase, setErase] = useState(false);
  const alone = state.members.filter(({ name }) => name !== null).length === 1;
  const [outcome, setOutcome] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    const problem = await savePasskey(state.members.find(({ id }) => id === state.you)?.name ?? '');
    setOutcome(problem ?? 'Saved. You can now sign in on your other devices.');
    askMeAgain();
  };
  const getLink = async (): Promise<void> => {
    const answer = await post<{ code: string }>('/code/new');
    if ('ok' in answer) setLink(deviceLink(answer.ok.code));
    else setOutcome(answer.problem);
  };

  if (leaving) {
    return (
      <Dialog title={`Leave ${state.name}?`} onClose={onClose}>
        <p>{alone ? "You're the last one here, so the group and everything in it will be deleted." : 'Your name will be deleted. To come back you need a new invite.'}</p>
        {!alone && (
          <label className="check">
            <input type="checkbox" checked={erase} onChange={(event) => setErase(event.target.checked)} />
            Delete my messages too
          </label>
        )}
        <button type="button" className="danger" onClick={() => live.send({ type: 'leave', erase })}>{alone ? 'Delete the group' : 'Leave'}</button>
      </Dialog>
    );
  }
  return (
    <Dialog title="You and this device" onClose={onClose}>
      <h3>Sign in anywhere</h3>
      {(me?.passkeys ?? 0) === 0 ? (
        <>
          <p>Right now only this device knows you. Save a passkey, and you sign in anywhere with your face, finger or screen lock.</p>
          <button type="button" className="primary" onClick={() => void save()}>Save a passkey</button>
        </>
      ) : (
        <>
          <p>You have a passkey. On your other device, open Spelstugan and tap “Sign in with a passkey”. If it isn't there, choose to use another phone and scan the code with this one.</p>
          <button type="button" onClick={() => void save()}>Add a passkey on this device</button>
        </>
      )}
      {outcome !== null && <p role="status">{outcome}</p>}
      {link === null ? (
        <button type="button" onClick={() => void getLink()}>Use a one-time link instead</button>
      ) : (
        <>
          <p>Open this on your other device within 10 minutes. It works once. Don't share it: it signs in as you.</p>
          <ShareLink link={link} title="Sign in to Spelstugan" />
        </>
      )}
      <h3>Other groups</h3>
      <button type="button" onClick={() => go('/')}>All my groups</button>
      <h3>Leave</h3>
      <button type="button" onClick={() => setLeaving(true)}>Leave {state.name}</button>
    </Dialog>
  );
}
