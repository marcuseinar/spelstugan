import { useEffect, useState } from 'react';
import type { Game, Kind } from '../shared/game';
import { GAMES, isPlayer, KINDS } from '../shared/game';
import { canManage, LIMITS } from '../shared/protocol';
import type { Time } from '../shared/time';
import { TIMES } from '../shared/time';
import { listOf, oneLine } from '../shared/words';
import { Face } from './art';
import { inApp, onIPhone } from './device';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import type { Look } from './look';
import { choose, LOOKS, useLook } from './look';
import { PictureDialog, YourPicture } from './Picture';
import { go, linkTo } from './route';
import { onDuo } from './screen';
import { set, useSettings } from './settings';
import { turnSound, useSound } from './sound';
import type { GroupState } from './state';
import { memberWith, nameFor } from './state';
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

const ANSWERS_WITHIN = 6_000;

/** What you asked the server for, until it is refused or lost. Meanwhile a second tap is only impatience. */
function useAsked<T>(): [T | null, (asked: T | null) => void] {
  const [asked, setAsked] = useState<T | null>(null);
  useEffect(() => {
    if (asked === null) return;
    const timer = setTimeout(() => setAsked(null), ANSWERS_WITHIN);
    return () => clearTimeout(timer);
  }, [asked]);
  return [asked, setAsked];
}

/** Starts a game and opens it as soon as the server has made it. */
export function useStartGame(live: LiveGroup, state: GroupState, opened: () => void = () => {}): (kind: Kind, against: readonly number[], time?: Time) => void {
  const [asked, setAsked] = useAsked<{ kind: Kind; against: readonly number[]; after: number }>();
  const isIt = (game: Game | null): boolean =>
    game?.kind === asked?.kind && !game?.ended && game?.players.length === asked!.against.length + 1 && [state.you, ...asked!.against].every((member) => isPlayer(game!, member));
  const made = asked && state.channels.find(({ id, game }) => id > asked.after && game && isIt(game));
  useEffect(() => {
    if (!made) return;
    setAsked(null);
    opened();
    go(`/g/${live.id}/${made.id}`);
  }, [made]);
  return (kind, against, time) => {
    if (asked?.kind === kind && asked.against.join() === against.join()) return;
    if (state.connected) setAsked({ kind, against, after: Math.max(0, ...state.channels.map(({ id }) => id)) });
    live.send({ type: 'new-game', kind, against, time });
  };
}

/** How long players may take. Most games have no limit, so it stays small until you ask for it. */
function TimeChoice({ time, onChoose }: { time: Time | undefined; onChoose: (time: Time | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const chosen = TIMES.find((one) => one.time.each === time?.each);
  const [clock, strict, seconds] = [time?.back !== undefined, time?.back === 0, (chosen?.time.back ?? 0) / 1000];
  const choices = (clocks: boolean) =>
    TIMES.filter((one) => (one.time.back !== undefined) === clocks).map((one) => (
      <button key={one.name} type="button" aria-pressed={one === chosen} onClick={() => onChoose(clocks && strict ? { ...one.time, back: 0 } : one.time)}>{one.name}</button>
    ));
  return (
    <div className="time-choice">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon of="clock" />
        <span className="grow">{!chosen ? 'No time limit' : !clock ? `${chosen.name} for each turn` : `${chosen.name} each, ${strict ? 'strict' : `+${seconds} sec a turn`}`}</span>
        <Icon of="open" />
      </button>
      {open && (
        <div>
          <h3>Time for each turn</h3>
          <div className="views wide" role="group" aria-label="Time for each turn">
            <button type="button" aria-pressed={!chosen} onClick={() => onChoose(undefined)}>No limit</button>
            {choices(false)}
          </div>
          <h3>Or a clock for the whole game</h3>
          <div className="views wide" role="group" aria-label="A clock for the whole game">{choices(true)}</div>
          {chosen && clock && (
            <div className="views wide" role="group" aria-label="Bonus time">
              <button type="button" aria-pressed={!strict} onClick={() => onChoose(chosen.time)}>Bonus, +{seconds} sec</button>
              <button type="button" aria-pressed={strict} onClick={() => onChoose({ ...chosen.time, back: 0 })}>Strict</button>
            </div>
          )}
          <p className="quiet">
            {!chosen ? 'The game waits for as long as it takes.'
              : strict ? 'No time back, ever. Whoever runs out is out at once.'
              : `${clock ? `Each turn you finish puts ${seconds} seconds back on your clock.` : 'You get a reminder when a third of it is left.'} If someone runs out, the others choose what happens.`}
            {clock && ' The clock starts when everyone has had a turn.'}
          </p>
        </div>
      )}
    </div>
  );
}

/** What to play, and with whom. A game for two starts when you tap a friend; for more you pick them first. */
export function NewGameDialog({ live, state, onClose, against }: Props & { against?: number | undefined }) {
  const start = useStartGame(live, state, onClose);
  const [kind, setKind] = useState<Kind>('chess');
  const [chosen, setChosen] = useState<readonly number[]>(against === undefined ? [] : [against]);
  const picked = chosen.filter((id) => memberWith(state, id)?.name); // Someone can leave while you pick.
  const [time, setTime] = useState<Time>();
  const { title, pitch, seats: [, most] } = GAMES[kind];
  const severalFit = most > 2;
  const friends = state.members.filter(({ id, name }) => name !== null && id !== state.you && (severalFit || id === (against ?? id)));
  const isFull = picked.length >= most - 1;
  const pick = (member: number): void => setChosen(picked.includes(member) ? picked.filter((id) => id !== member) : [...picked, member]);
  return (
    <Dialog title="New table" onClose={onClose}>
      <div className="views wide" role="group" aria-label="Game">
        {KINDS.map((one) => <button key={one} type="button" aria-pressed={one === kind} onClick={() => setKind(one)}>{GAMES[one].title}</button>)}
      </div>
      <p className="quiet">{pitch}</p>
      <TimeChoice time={time} onChoose={setTime} />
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
                onClick={() => (severalFit ? pick(member.id) : start(kind, [member.id], time))}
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
        <button type="button" className="primary" disabled={picked.length === 0} onClick={() => start(kind, picked, time)}>
          {picked.length === 0 ? 'Pick who to play with' : `Play ${title} with ${listOf(picked.map((id) => nameFor(state, id)))}`}
        </button>
      )}
    </Dialog>
  );
}

export function AddChannelDialog({ live, state, onClose }: Props) {
  const [asked, setAsked] = useAsked<string>();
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
          const name = oneLine(String(new FormData(event.currentTarget).get('name')));
          if (name === '' || name === asked) return;
          live.send({ type: 'add-channel', name });
          if (state.connected) setAsked(name);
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
      <DeviceSwitches />
      <TellSwitches live={live} />
      {onIPhone && !inApp && (
        <button type="button" className="soft" onClick={() => void moveToHomeScreen().then((text) => live.apply({ type: 'notice', text }))}>
          Add to Home Screen
        </button>
      )}
      <Licences />
    </Dialog>
  );
}

/** Read here and not behind a link: on an iPhone's Home Screen a page of our own can take the place of the app, with no way back. */
function Licences() {
  const [text, setText] = useState('');
  const load = async (): Promise<void> => {
    const answers = await Promise.all(['/licences.txt', '/licences-code.txt'].map((address) => fetch(address)));
    setText((await Promise.all(answers.map((answer) => answer.text()))).join('\n'));
  };
  return (
    <details
      className="licences"
      onToggle={({ currentTarget }) => {
        if (!currentTarget.open) return;
        currentTarget.scrollIntoView({ behavior: 'smooth' });
        load().catch(() => setText("Can't reach the server right now."));
      }}
    >
      <summary>Made with what others have shared</summary>
      <pre>{text}</pre>
    </details>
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

function DeviceSwitches() {
  const sound = useSound();
  const { pages } = useSettings();
  return (
    <div className="tell sound">
      <Switch name="sound" title="Sound" text="When a chess piece lands." on={sound} onTurn={turnSound} />
      {onDuo() && <Switch name="pages" title="Two pages" text="A game gets one half of the open phone, and its chat the other." on={pages} onTurn={(on) => set({ pages: on })} />}
    </div>
  );
}

function Switch({ name, title, text, on, onTurn }: { name: string; title: string; text: string; on: boolean; onTurn: (on: boolean) => void }) {
  return (
    <div>
      <p className="grow">
        <strong id={name}>{title}</strong>
        <span className="quiet">{text}</span>
      </p>
      <button type="button" role="switch" className="switch" aria-labelledby={name} aria-checked={on} onClick={() => onTurn(!on)} />
    </div>
  );
}
