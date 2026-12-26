import type { FormEvent, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { LIMITS } from '../shared/protocol';
import { post } from './api';
import { inApp, onIPhone } from './device';
import { go, parseLink } from './route';
import { Field } from './ui';

const PROMISE = 'No password, no email. We keep your name and what you write, and you can delete both.';

/** Sends a form, shows what went wrong, and goes to the group when it worked. */
function useEntry(path: string) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enter = async (body: unknown): Promise<void> => {
    setBusy(true);
    const answer = await post<{ id: string }>(path, body);
    if ('ok' in answer) return go(`/g/${answer.ok.id}`, { replace: true });
    setBusy(false);
    setProblem(answer.problem);
  };
  return { problem, busy, enter };
}

const fieldsOf = (event: FormEvent<HTMLFormElement>): Record<string, unknown> => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
};

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="page">
      <h1>{title}</h1>
      {children}
    </main>
  );
}

const Problem = ({ children }: { children: string | null }) => (children ? <p className="problem" role="alert">{children}</p> : null);

export interface Mine {
  readonly id: string;
  readonly name: string;
}

export function StartScreen() {
  const [mine, setMine] = useState<readonly Mine[] | null>(null);
  const { problem, busy, enter } = useEntry('');
  const [badLink, setBadLink] = useState(false);
  useEffect(() => {
    void post<readonly Mine[]>('/mine').then((answer) => 'ok' in answer && setMine(answer.ok));
  }, []);

  return (
    <Page title="Spelstugan">
      {onIPhone && inApp && mine?.length === 0 && (
        <section>
          <h2>Already in a group?</h2>
          <p>An iPhone keeps this app apart from Safari, so it doesn't know you yet. Open your group in Safari, tap “Add to Home Screen” there, and use the new icon instead of this one.</p>
        </section>
      )}
      {mine !== null && mine.length > 0 && (
        <nav aria-label="Your groups" className="groups">
          {mine.map(({ id, name }) => (
            <button key={id} type="button" onClick={() => go(`/g/${id}`)}>{name}</button>
          ))}
        </nav>
      )}
      <form onSubmit={(event) => void enter(fieldsOf(event))}>
        <h2>Start a group</h2>
        <Field label="What is the group called?" name="group" placeholder="Friday games" maxLength={LIMITS.groupName} required />
        <Field label="Your name" name="name" maxLength={LIMITS.name} required />
        <Problem>{problem}</Problem>
        <button className="primary" disabled={busy}>Start group</button>
        <p className="quiet">{PROMISE}</p>
      </form>
      {/* An app on the Home Screen has no address bar, so this is how a link gets in. */}
      <form
        onSubmit={(event) => {
          const path = parseLink(String(fieldsOf(event).link));
          setBadLink(path === null);
          if (path !== null) go(path);
        }}
      >
        <h2>Got a link?</h2>
        <Field label="Paste it here" name="link" inputMode="url" required />
        <Problem>{badLink ? "That isn't a link to a group here." : null}</Problem>
        <button>Open link</button>
      </form>
    </Page>
  );
}

type Preview = { name: string; members: readonly string[]; alreadyIn: boolean };

export function JoinScreen({ group, code }: { group: string; code: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const { problem, busy, enter } = useEntry(`/${group}/join`);
  useEffect(() => {
    void post<Preview>(`/${group}/invite`, { code }).then((answer) => {
      if ('problem' in answer) setBroken(answer.problem);
      else if (answer.ok.alreadyIn) go(`/g/${group}`, { replace: true });
      else setPreview(answer.ok);
    });
  }, [group, code]);

  if (broken !== null) return <DeadEnd reason={broken} />;
  if (preview === null) return <Page title="Opening the invite"><p className="quiet">One moment.</p></Page>;
  return (
    <Page title={`Join ${preview.name}`}>
      <p className="quiet">{new Intl.ListFormat('en').format(preview.members)} {preview.members.length === 1 ? 'is' : 'are'} here.</p>
      <form onSubmit={(event) => void enter({ ...fieldsOf(event), code })}>
        <Field label="Your name" name="name" maxLength={LIMITS.name} autoFocus required />
        <Problem>{problem}</Problem>
        <button className="primary" disabled={busy}>Join</button>
        <p className="quiet">{PROMISE}</p>
      </form>
    </Page>
  );
}

/** Asks for a tap first, so that a link preview or a stray load can't use up the code. */
export function DeviceScreen({ group, code }: { group: string; code: string }) {
  const { problem, busy, enter } = useEntry(`/${group}/device`);
  if (problem !== null) return <DeadEnd reason={problem} />;
  return (
    <Page title="Use this device">
      <p>You'll be signed in here as yourself, and stay signed in on your other device.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void enter({ code })}>Sign in here</button>
    </Page>
  );
}

export function DeadEnd({ reason }: { reason: string }) {
  return (
    <Page title="That didn't work">
      <p>{reason}</p>
      <button type="button" className="primary" onClick={() => go('/', { replace: true })}>Go to the start</button>
    </Page>
  );
}
