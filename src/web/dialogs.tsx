import { useEffect, useState } from 'react';
import { LIMITS } from '../shared/protocol';
import type { LiveGroup } from './live';
import { go, linkTo } from './route';
import type { GroupState } from './state';
import { Dialog, Field, ShareLink } from './ui';

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly onClose: () => void;
}

export function InviteDialog({ live, state, onClose }: Props) {
  return (
    <Dialog title="Invite friends" onClose={onClose}>
      <p>Anyone with this link can join, so send it only to people you want here.</p>
      <ShareLink link={linkTo('join', live.id, state.invite)} title={`Join ${state.name}`} />
      <button type="button" onClick={() => live.send({ type: 'replace-invite' })}>Make a new link</button>
      <p className="quiet">Making a new link stops the old one from working. Everyone already here stays.</p>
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

export function YouDialog({ live, state, onClose }: Props) {
  const [leaving, setLeaving] = useState(false);
  const [erase, setErase] = useState(false);
  const alone = state.members.filter(({ name }) => name !== null).length === 1;
  useEffect(() => () => live.apply({ type: 'forget-device-code' }), [live]);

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
      <h3>Use on another device</h3>
      {state.deviceCode === null ? (
        <>
          <p>Get a link that signs you in on another phone or computer, or in the app on your Home Screen.</p>
          <button type="button" className="primary" onClick={() => live.send({ type: 'device-code' })}>Get a link</button>
        </>
      ) : (
        <>
          <p>Open this on your other device within 10 minutes. It works once. Don't share it: it signs in as you.</p>
          <ShareLink link={linkTo('device', live.id, state.deviceCode)} title="Sign in to Spelstugan" />
        </>
      )}
      <h3>Other groups</h3>
      <button type="button" onClick={() => go('/')}>All my groups</button>
      <h3>Leave</h3>
      <button type="button" onClick={() => setLeaving(true)}>Leave {state.name}</button>
    </Dialog>
  );
}
