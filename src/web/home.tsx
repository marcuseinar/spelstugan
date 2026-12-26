import { useEffect, useState } from 'react';
import { post } from './api';
import { inApp } from './device';
import { Page } from './entry';
import { askMe } from './me';
import { go, homeLink } from './route';

/**
 * An iPhone gives an app on the Home Screen its own empty storage, so being signed in doesn't follow
 * along from Safari. What does is the address of the page that was saved, so that carries a code.
 * Loads the page anew, because its manifest is what makes the iPhone use that address (see vite.config.ts).
 */
export async function moveToHomeScreen(): Promise<string | null> {
  const answer = await post<{ code: string }>('/code/new', { home: true });
  if ('problem' in answer) return answer.problem;
  location.assign(homeLink(answer.ok.code));
  return null;
}

export function HomeScreen({ code }: { code: string }) {
  return code !== '' && !inApp ? <HowToAdd /> : <Launch code={code} />;
}

function HowToAdd() {
  return (
    <Page title="Add to Home Screen">
      <ol className="how">
        <li>Remove any old Spelstugan icon that isn't signed in.</li>
        <li>On this page, tap the Share button. It can be behind the ••• button.</li>
        <li>Choose “Add to Home Screen”. Leave “Open as Web App” on.</li>
        <li>Open Spelstugan from its new icon. You'll be signed in.</li>
      </ol>
      <p className="quiet">Open it within a day. Don't share this page: its address can sign in as you, once.</p>
      <button type="button" onClick={() => location.assign('/')}>Back to my groups</button>
    </Page>
  );
}

/** Every start of the app comes through here. The code works only the first time; after that you are signed in. */
function Launch({ code }: { code: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (): Promise<void> => {
    setProblem(null);
    let me = await askMe();
    if ('ok' in me && !me.ok.signedIn && code !== '') {
      await post('/code/use', { code });
      me = await askMe();
    }
    if ('problem' in me) return setProblem(me.problem);
    const [only, ...more] = me.ok.groups;
    go(only && more.length === 0 ? `/g/${only.id}` : '/', { replace: true });
  };
  useEffect(() => void open(), []);

  return (
    <Page title="Spelstugan">
      {problem === null ? (
        <p className="quiet">Opening your group.</p>
      ) : (
        <>
          <p className="problem" role="alert">{problem}</p>
          <button type="button" className="primary" onClick={() => void open()}>Try again</button>
        </>
      )}
    </Page>
  );
}
