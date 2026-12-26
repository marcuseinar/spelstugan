import type { FormEvent, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { LIMITS } from '../shared/protocol';
import { post } from './api';
import { inApp, onIPhone } from './device';
import { go, parseLink } from './route';
import { SignInButton, useMe } from './me';
import { Field } from './ui';

const PROMISE = 'No password, no email. We keep your name and what you write, and you can delete both.';

/** Sends a form, shows what went wrong, and goes on when it worked. */
function useEntry(path: string, next: (id: string) => string = (id) => `/g/${id}`) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enter = async (body: unknown): Promise<void> => {
    setBusy(true);
    const answer = await post<{ id: string }>(path, body);
    if ('ok' in answer) return go(next(answer.ok.id), { replace: true });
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

export function StartScreen() {
  const [me, askAgain] = useMe();
  const { problem, busy, enter } = useEntry('/groups');
  const [badLink, setBadLink] = useState(false);

  return (
    <Page title="Spelstugan">
      {me?.signedIn === false && (
        <section>
          <h2>Been here before?</h2>
          <SignInButton onSignedIn={askAgain} />
          <p className="quiet">
            {onIPhone && inApp
              ? 'No passkey yet? This app is kept apart from Safari. Open your group in Safari, tap “You and this device” and save one there.'
              : 'No passkey yet? Save one where you are signed in, under “You and this device”.'}
          </p>
        </section>
      )}
      {me !== null && me.groups.length > 0 && (
        <nav aria-label="Your groups" className="groups">
          {me.groups.map(({ id, name }) => (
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
      {me !== null && me.passkeys > 0 && <SignOut deletable={me.groups.length === 0} onDone={askAgain} />}
    </Page>
  );
}

/** Only for those with a passkey. Without one there would be no way back. */
function SignOut({ deletable, onDone }: { deletable: boolean; onDone: () => void }) {
  return (
    <section>
      <h2>This device</h2>
      <button type="button" onClick={() => void post('/me/sign-out').then(onDone)}>Sign out</button>
      {deletable && <button type="button" onClick={() => void post('/me/delete').then(onDone)}>Delete my sign-in</button>}
    </section>
  );
}

type Preview = { name: string; members: readonly string[]; alreadyIn: boolean; signedIn: boolean };

export function JoinScreen({ group, code }: { group: string; code: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const { problem, busy, enter } = useEntry(`/groups/${group}/join`);
  useEffect(() => {
    void post<Preview>(`/groups/${group}/invite`, { code }).then((answer) => {
      if ('problem' in answer) setBroken(answer.problem);
      else if (answer.ok.alreadyIn) go(`/g/${group}`, { replace: true });
      else setPreview(answer.ok);
    });
  }, [group, code, round]);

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
      {!preview.signedIn && (
        <section>
          <h2>Been here before?</h2>
          <SignInButton onSignedIn={() => setRound(round + 1)} />
        </section>
      )}
    </Page>
  );
}

/** Asks for a tap first, so that a link preview or a stray load can't use up the code. */
export function DeviceScreen({ code }: { code: string }) {
  const { problem, busy, enter } = useEntry('/code/use', () => '/home');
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

/** Someone at the door of a group. They may be known after all, or have a passkey. */
export function SignInFirst({ group, onSignedIn }: { group: string; onSignedIn: () => void }) {
  const [me, askAgain] = useMe();
  const isIn = me?.groups.some(({ id }) => id === group) ?? false;
  useEffect(() => {
    if (isIn) onSignedIn();
  }, [isIn]);
  if (me === null || isIn) return <Page title="Spelstugan"><p className="quiet">One moment.</p></Page>;
  return (
    <Page title="Sign in">
      <p>{me.signedIn ? "You're not in this group. Open its invite link to join." : "You're not signed in here. Use your passkey, or open the group's invite link."}</p>
      {!me.signedIn && <SignInButton onSignedIn={askAgain} />}
      <button type="button" onClick={() => go('/', { replace: true })}>Go to the start</button>
    </Page>
  );
}
