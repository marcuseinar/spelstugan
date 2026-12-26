import type { FormEvent, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { Invitation, Mine } from '../shared/protocol';
import { LIMITS } from '../shared/protocol';
import { post } from './api';
import type { Someone } from './art';
import { Cottage, Face, Logo } from './art';
import { inApp, onIPhone } from './device';
import { go, parseLink } from './route';
import { renew, showWaiting } from './telling';
import { Dialog, Field, Icon } from './ui';
import { listOf } from './words';

const PROMISE = 'No password, no email. We keep your name and what you write, and you can delete both.';

/** Sends a form, shows what went wrong, and goes to the group when it worked. */
function useEntry(path: string) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enter = async (body: unknown): Promise<void> => {
    setBusy(true);
    const answer = await post<{ id: string }>(path, body);
    if ('ok' in answer) {
      void renew();
      return go(`/g/${answer.ok.id}`, { replace: true });
    }
    setBusy(false);
    setProblem(answer.problem);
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

const Problem = ({ children }: { children: string | null }) => (children ? <p className="problem" role="alert">{children}</p> : null);

// ---- Start ----------------------------------------------------------------

/** The groups you are in, asked for again whenever you come back to look. */
function useMine(): readonly Mine[] | null {
  const [mine, setMine] = useState<readonly Mine[] | null>(null);
  useEffect(() => {
    const ask = (): void => {
      if (document.visibilityState === 'visible') void post<readonly Mine[]>('/mine').then((answer) => setMine((before) => ('ok' in answer ? answer.ok : (before ?? []))));
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, []);
  return mine;
}

export function StartScreen() {
  const mine = useMine();
  const [dialog, setDialog] = useState<'start' | 'link' | null>(null);
  useEffect(() => {
    if (mine) showWaiting(mine.reduce((sum, { turns }) => sum + turns.length, 0));
  }, [mine]);
  if (mine?.length === 0) return <FirstVisit />;
  return (
    <main className="page start">
      <header className="brand">
        <Logo />
        <h1>Spelstugan</h1>
      </header>
      <nav aria-label="Your groups" aria-busy={mine === null}>
        {mine === null ? <div className="card blank" /> : mine.map((group) => <GroupCard key={group.id} group={group} />)}
      </nav>
      <footer>
        <button type="button" className="soft" onClick={() => setDialog('start')}><Icon of="add" />Start a new group</button>
        <button type="button" className="soft" onClick={() => setDialog('link')}><Icon of="link" />I have a link</button>
      </footer>
      {dialog === 'start' && <Dialog title="Start a new group" onClose={() => setDialog(null)}><StartForm /></Dialog>}
      {dialog === 'link' && <LinkDialog onClose={() => setDialog(null)} />}
    </main>
  );
}

function FirstVisit() {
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
      <Problem>{problem}</Problem>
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

const MOST_FACES = 3;

function GroupCard({ group }: { group: Mine }) {
  const { id, name, members, online, you, turns } = group;
  const others = members.filter((member) => member.id !== you).sort((a, b) => Number(online.includes(b.id)) - Number(online.includes(a.id)));
  return (
    <button type="button" className="card" onClick={() => go(`/g/${id}`)}>
      <span className="grow">
        <strong>{name}</strong>
        <span className="quiet">{newsIn(group)}</span>
      </span>
      <span className="faces">
        {others.slice(0, MOST_FACES).map((member) => <Face key={member.id} member={member} look={online.includes(member.id) ? 'lit' : 'dark'} size="small" />)}
      </span>
      {turns.length > 0 && <span className="turns" aria-hidden="true">{turns.length}</span>}
    </button>
  );
}

function newsIn({ members, online, you, turns, unread }: Mine): string {
  const nameOf = (id: number): string => members.find((member) => member.id === id)?.name ?? 'someone';
  if (turns.length === 1) return `Your turn against ${nameOf(turns[0]!)}`;
  if (turns.length > 1) return `${turns.length} games wait for you`;
  if (unread > 0) return unread === 1 ? '1 new message' : `${unread} new messages`;
  const here = online.filter((id) => id !== you).map(nameOf);
  return here.length > 0 ? `${listOf(here)} ${here.length === 1 ? 'is' : 'are'} here` : 'Nothing new';
}

// ---- Coming in by link ------------------------------------------------------

export function JoinScreen({ group, code }: { group: string; code: string }) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [name, setName] = useState('');
  const { problem, busy, enter } = useEntry(`/${group}/join`);
  useEffect(() => {
    void post<Invitation>(`/${group}/invite`, { code }).then((answer) => {
      if ('problem' in answer) setBroken(answer.problem);
      else if (answer.ok.alreadyIn) go(`/g/${group}`, { replace: true });
      else setInvitation(answer.ok);
    });
  }, [group, code]);

  if (broken !== null) return <DeadEnd reason={broken} />;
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
        <Problem>{problem}</Problem>
        <button className="primary" disabled={busy}>Join the group</button>
        <p className="quiet">{PROMISE}</p>
      </form>
    </Page>
  );
}

function whoIsIn(people: readonly Someone[]): string {
  const { true: here = [], false: away = [] } = Object.groupBy(people, (someone) => String(someone.here) as 'true' | 'false');
  const say = (some: readonly Someone[], one: string, many: string): string => `${listOf(some.map(({ name }) => name))} ${some.length === 1 ? one : many}`;
  if (here.length === 0) return `${say(away, 'is', 'are')} in this group.`;
  const now = `${say(here, 'is', 'are')} here now.`;
  return away.length === 0 ? now : `${now} ${listOf(away.map(({ name }) => name))} will be back.`;
}

/** Asks for a tap first, so that a link preview or a stray load can't use up the code. */
export function DeviceScreen({ group, code }: { group: string; code: string }) {
  const { problem, busy, enter } = useEntry(`/${group}/device`);
  if (problem !== null) return <DeadEnd reason={problem} />;
  return (
    <Page title="Use this device" art={<Cottage people={[{ name: '', here: true }]} />}>
      <p className="lead">You'll be signed in here as yourself, and stay signed in on your other device.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void enter({ code })}>Sign in here</button>
    </Page>
  );
}

export function DeadEnd({ reason }: { reason: string }) {
  return (
    <Page title="That didn't work" art={<Cottage people={[]} />}>
      <p className="lead">{reason}</p>
      <button type="button" className="primary" onClick={() => go('/', { replace: true })}>Go to the start</button>
    </Page>
  );
}
