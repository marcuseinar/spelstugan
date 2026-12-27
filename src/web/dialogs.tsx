import { useEffect, useState } from 'react';
import type { Game, Kind } from '../shared/game';
import { GAMES, isPlayer, KINDS } from '../shared/game';
import { canManage, LIMITS } from '../shared/protocol';
import { listOf } from '../shared/words';
import { Face } from './art';
import { inApp, onIPhone } from './device';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import type { Look } from './look';
import { choose, LOOKS, useLook } from './look';
import { PictureDialog, YourPicture } from './Picture';
import { go, linkTo } from './route';
import { turnSound, useSound } from './sound';
import type { GroupState } from './state';
import { nameFor } from './state';
import { TellSwitches } from './TellMe';
import { Dialog, Field, Icon, ShareLink } from './ui';

export interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly onClose: () => void;
}

export function InviteDialog({ live, state, onClose }: Props) {
  return (
    <Dialog title="Invite friends" onClose={onClose}>
      <p>Anyone with this link can join, so send it only to people you want here.</p>
      <ShareLink link={linkTo('join', live.id, state.invite)} title={`Join ${state.name}`} />
      {canManage(state, state.you) && (
        <>
          <button type="button" onClick={() => live.send({ type: 'replace-invite' })}>Make a new link</button>
          <p className="quiet">Making a new link stops the old one from working. Everyone already here stays.</p>
        </>
      )}
    </Dialog>
  );
}

/** Starts a game and opens it as soon as the server has made it. */
export function useStartGame(live: LiveGroup, state: GroupState, opened: () => void = () => {}): (kind: Kind, against: readonly number[]) => void {
  const [asked, setAsked] = useState<{ kind: Kind; against: readonly number[]; after: number } | null>(null);
  const isIt = (game: Game | null): boolean =>
    game?.kind === asked?.kind && game?.players.length === asked!.against.length + 1 && [state.you, ...asked!.against].every((member) => isPlayer(game!, member));
  const made = asked && state.channels.find(({ id, game }) => id > asked.after && game && isIt(game));
  useEffect(() => {
    if (!made) return;
    setAsked(null);
    opened();
    go(`/g/${live.id}/${made.id}`);
  }, [made]);
  return (kind, against) => {
    setAsked({ kind, against, after: Math.max(0, ...state.channels.map(({ id }) => id)) });
    live.send({ type: 'new-game', kind, against });
  };
}

/** What to play, and with whom. A game for two starts when you tap a friend; for more you pick them first. */
export function NewGameDialog({ live, state, onClose, against }: Props & { against?: number | undefined }) {
  const start = useStartGame(live, state, onClose);
  const [kind, setKind] = useState<Kind>('chess');
  const [picked, setPicked] = useState<readonly number[]>(against === undefined ? [] : [against]);
  const { title, pitch, seats: [, most] } = GAMES[kind];
  const severalFit = most > 2;
  const friends = state.members.filter(({ id, name }) => name !== null && id !== state.you && (severalFit || id === (against ?? id)));
  const isFull = picked.length >= most - 1;
  const pick = (member: number): void => setPicked(picked.includes(member) ? picked.filter((id) => id !== member) : [...picked, member]);
  return (
    <Dialog title="New table" onClose={onClose}>
      <div className="views wide" role="group" aria-label="Game">
        {KINDS.map((one) => <button key={one} type="button" aria-pressed={one === kind} onClick={() => setKind(one)}>{GAMES[one].title}</button>)}
      </div>
      <p className="quiet">{pitch}</p>
      <ul className="people">
        {friends.map((member) => {
          const here = state.online.includes(member.id);
          const isPicked = severalFit && picked.includes(member.id);
          return (
            <li key={member.id}>
              <button
                type="button"
                className="row"
                aria-pressed={severalFit ? isPicked : undefined}
                disabled={severalFit && isFull && !isPicked}
                onClick={() => (severalFit ? pick(member.id) : start(kind, [member.id]))}
              >
                <Face member={member} look={here ? 'lit' : 'dark'} />
                <span className="grow"><strong>{member.name}</strong>{here && <span className="quiet"> is here now</span>}</span>
                {severalFit ? <span className="tick" aria-hidden="true">{isPicked && <Icon of="check" />}</span> : <span className="go" aria-hidden="true">Play</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {severalFit && (
        <button type="button" className="primary" disabled={picked.length === 0} onClick={() => start(kind, picked)}>
          {picked.length === 0 ? 'Pick who to play with' : `Play ${title} with ${listOf(picked.map((id) => nameFor(state, id)))}`}
        </button>
      )}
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

/** What is the same in all your groups. */
export function YouDialog({ live, state, onClose }: Props) {
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  if (photo) return <PictureDialog photo={photo} onClose={() => setPhoto(null)} />;
  return (
    <Dialog title="You and this device" onClose={onClose}>
      <YourPicture state={state} onPhoto={setPhoto} />
      <LookChoice />
      <SoundSwitch />
      <TellSwitches live={live} />
      {onIPhone && !inApp && (
        <button type="button" className="soft" onClick={() => void moveToHomeScreen().then((text) => live.apply({ type: 'notice', text }))}>
          Add to Home Screen
        </button>
      )}
    </Dialog>
  );
}

export function OtherDeviceDialog({ live, state, onClose }: Props) {
  useEffect(() => () => live.apply({ type: 'forget-device-code' }), [live]);
  return (
    <Dialog title="Use on another device" onClose={onClose}>
      {state.deviceCode === null ? (
        <>
          <p>Get a link that signs you in to {state.name} on another phone or computer.</p>
          <button type="button" className="primary" onClick={() => live.send({ type: 'device-code' })}>Get a link</button>
        </>
      ) : (
        <>
          <p>Open this on your other device within 10 minutes. It works once. Don't share it: it signs in as you.</p>
          <ShareLink link={linkTo('device', live.id, state.deviceCode)} title="Sign in to Spelstugan" />
        </>
      )}
    </Dialog>
  );
}

export function LeaveDialog({ live, state, onClose }: Props) {
  const [erase, setErase] = useState(false);
  const alone = state.members.filter(({ name }) => name !== null).length === 1;
  return (
    <Dialog title={`Leave ${state.name}?`} onClose={onClose}>
      <p>{alone ? "You're the last one here, so the group and everything in it will be deleted." : 'Your name and picture will be deleted. To come back you need a new invite.'}</p>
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

function LookChoice() {
  const look = useLook();
  return (
    <div className="field">
      <strong id="look">Look</strong>
      <div className="views wide" role="group" aria-labelledby="look">
        {(Object.keys(LOOKS) as Look[]).map((one) => <button key={one} type="button" aria-pressed={one === look} onClick={() => choose(one)}>{LOOKS[one]}</button>)}
      </div>
    </div>
  );
}

function SoundSwitch() {
  const on = useSound();
  return (
    <div className="tell sound">
      <div>
        <p className="grow">
          <strong id="sound">Sound</strong>
          <span className="quiet">When a chess piece lands.</span>
        </p>
        <button type="button" role="switch" className="switch" aria-labelledby="sound" aria-checked={on} onClick={() => turnSound(!on)} />
      </div>
    </div>
  );
}
