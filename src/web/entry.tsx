import type { FormEvent, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { Invitation } from '../shared/protocol';
import { LIMITS } from '../shared/protocol';
import { listOf } from '../shared/words';
import type { Failure } from './api';
import { post } from './api';
import type { Someone } from './art';
import { Cottage } from './art';
import { inApp, onIPhone } from './device';
import { go, parseLink } from './route';
import { renew } from './telling';
import { Dialog, Field, Icon } from './ui';

const PROMISE = 'No password, no email. We keep your name and what you write, and you can delete both.';

/** Sends a form, shows what went wrong, and goes to the group when it worked. */
function useEntry(path: string) {
  const [problem, setProblem] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const enter = async (body: unknown): Promise<void> => {
    setBusy(true);
    const answer = await post<{ id: string }>(path, body);
    if ('ok' in answer) {
      void renew();
      return go(`/g/${answer.ok.id}`, { replace: true });
    }
    setBusy(false);
    setProblem(answer);
  };
  return { problem, busy, enter };
}

const fieldsOf = (event: FormEvent<HTMLFormElement>): Record<string, unknown> => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
};

export function Page({ title, art, children }: { title: string; art?: ReactNode; children: ReactNode }) {
  return (
    <main className="page">
      {art}
      <h1>{title}</h1>
      {children}
    </main>
  );
}

const Problem = ({ children }: { children: string | null | undefined }) => (children ? <p className="problem" role="alert">{children}</p> : null);

// ---- Start ----------------------------------------------------------------

/** To start a group from inside the app, or to get into one by link. */
export function NewGroupDialog({ onClose }: { onClose: () => void }) {
  const [linking, setLinking] = useState(false);
  if (linking) return <LinkDialog onClose={onClose} />;
  return (
    <Dialog title="Start a new group" onClose={onClose}>
      <StartForm />
      <button type="button" className="soft" onClick={() => setLinking(true)}><Icon of="link" />I have a link</button>
    </Dialog>
  );
}

export function FirstVisit() {
  const [name, setName] = useState('');
  const [linking, setLinking] = useState(false);
  return (
    <Page title="Spelstugan" art={<Cottage people={[{ name, here: name.trim() !== '' }]} />}>
      <p className="lead">A cottage of your own, to play and talk with your friends.</p>
      {onIPhone && inApp && (
        <p className="note">Already in a group? An iPhone keeps this app apart from Safari. Open your group in Safari, tap “Add to Home Screen” there, and use the new icon instead of this one.</p>
      )}
      <StartForm onName={setName} />
      {/* An app on the Home Screen has no address bar, so this is how a link gets in. */}
      <button type="button" className="soft" onClick={() => setLinking(true)}><Icon of="link" />I have a link</button>
      {linking && <LinkDialog onClose={() => setLinking(false)} />}
    </Page>
  );
}

function StartForm({ onName }: { onName?: (name: string) => void }) {
  const { problem, busy, enter } = useEntry('');
  return (
    <form onSubmit={(event) => void enter(fieldsOf(event))}>
      <Field label="What is the group called?" name="group" placeholder="Friday games" maxLength={LIMITS.groupName} required />
      <Field label="Your name" name="name" maxLength={LIMITS.name} onChange={(event) => onName?.(event.target.value)} required />
      <Problem>{problem?.problem}</Problem>
      <button className="primary" disabled={busy}>Start group</button>
      <p className="quiet">{PROMISE}</p>
    </form>
  );
}

function LinkDialog({ onClose }: { onClose: () => void }) {
  const [bad, setBad] = useState(false);
  return (
    <Dialog title="I have a link" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const path = parseLink(String(fieldsOf(event).link));
          setBad(path === null);
          if (path !== null) go(path);
        }}
      >
        <Field label="Paste it here" name="link" inputMode="url" autoFocus required />
        <Problem>{bad ? "That isn't a link to a group here." : null}</Problem>
        <button className="primary">Open link</button>
      </form>
    </Dialog>
  );
}

// ---- Coming in by link ------------------------------------------------------

export function JoinScreen({ group, code }: { group: string; code: string }) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [broken, setBroken] = useState<Failure | null>(null);
  const [name, setName] = useState('');
  const { problem, busy, enter } = useEntry(`/${group}/join`);
  const open = async (): Promise<void> => {
    setBroken(null);
    const answer = await post<Invitation>(`/${group}/invite`, { code });
    if ('problem' in answer) setBroken(answer);
    else if (answer.ok.alreadyIn) go(`/g/${group}`, { replace: true });
    else setInvitation(answer.ok);
  };
  useEffect(() => void open(), [group, code]);

  if (broken) return <DeadEnd reason={broken.problem} onAgain={broken.passes ? open : undefined} />;
  if (invitation === null) return <Page title="Opening the invite" art={<Cottage people={[]} />}><p className="lead">One moment.</p></Page>;

  const people = invitation.members
    .map((member): Someone => ({ name: member.name ?? '', here: invitation.online.includes(member.id) }))
    .sort((a, b) => Number(b.here) - Number(a.here));
  // Your own window lights up as you type.
  const you: Someone[] = name.trim() === '' ? [] : [{ name: name.trim(), here: true }];
  return (
    <Page title={invitation.name} art={<Cottage people={[...people, ...you]} />}>
      <p className="lead">{whoIsIn(people)}</p>
      <form onSubmit={(event) => void enter({ ...fieldsOf(event), code })}>
        <Field label="Your name" name="name" maxLength={LIMITS.name} onChange={(event) => setName(event.target.value)} autoFocus required />
        <Problem>{problem?.problem}</Problem>
        <button className="primary" disabled={busy}>Join the group</button>
        <p className="quiet">{PROMISE}</p>
      </form>
    </Page>
  );
}

function whoIsIn(people: readonly Someone[]): string {
  const here = people.filter((someone) => someone.here);
  const away = people.filter((someone) => !someone.here);
  const say = (some: readonly Someone[], one: string, many: string): string => `${listOf(some.map(({ name }) => name))} ${some.length === 1 ? one : many}`;
  if (here.length === 0) return `${say(away, 'is', 'are')} in this group.`;
  const now = `${say(here, 'is', 'are')} here now.`;
  return away.length === 0 ? now : `${now} ${listOf(away.map(({ name }) => name))} will be back.`;
}

/** Asks for a tap first, so that a link preview or a stray load can't use up the code. */
export function DeviceScreen({ group, code }: { group: string; code: string }) {
  const { problem, busy, enter } = useEntry(`/${group}/device`);
  if (problem && !problem.passes) return <DeadEnd reason={problem.problem} />;
  return (
    <Page title="Use this device" art={<Cottage people={[{ name: '', here: true }]} />}>
      <p className="lead">You'll be signed in here as yourself, and stay signed in on your other device.</p>
      <Problem>{problem?.problem}</Problem>
      <button type="button" className="primary" disabled={busy} onClick={() => void enter({ code })}>Sign in here</button>
    </Page>
  );
}

export function DeadEnd({ title = "That didn't work", reason, onAgain }: { title?: string; reason: string; onAgain?: (() => Promise<void>) | undefined }) {
  return (
    <Page title={title} art={<Cottage people={[]} />}>
      <p className="lead">{reason}</p>
      {onAgain && <button type="button" className="primary" onClick={() => void onAgain()}>Try again</button>}
      <button type="button" className={onAgain ? undefined : 'primary'} onClick={() => go('/', { replace: true })}>Go to the start</button>
    </Page>
  );
}
