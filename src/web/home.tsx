import { useEffect, useState } from 'react';
import type { Mine } from '../shared/protocol';
import { post } from './api';
import { inApp } from './device';
import { Cottage } from './art';
import { Page } from './entry';
import type { Code } from './route';
import { go, homeLink } from './route';

/**
 * Workaround: an iPhone gives an app on the Home Screen its own empty storage, so being signed in doesn't follow
 * along from Safari. What does is the address of the page that was saved, so that carries a code for each group.
 * Loads the page anew, because its manifest is what makes the iPhone use that address (see vite.config.ts).
 * Better: a sign-in that you can do again in the app itself.
 */
export async function moveToHomeScreen(): Promise<string | null> {
  const answer = await post<Code[]>('/mine/codes');
  if ('problem' in answer) return answer.problem;
  location.assign(homeLink(answer.ok));
  return null;
}

export function HomeScreen({ codes }: { codes: readonly Code[] }) {
  return codes.length > 0 && !inApp ? <HowToAdd /> : <Launch codes={codes} />;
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

/** Every start of the app comes through here. The codes work only the first time; after that you are signed in. */
function Launch({ codes }: { codes: readonly Code[] }) {
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (): Promise<void> => {
    setProblem(null);
    let mine = await post<Mine[]>('/mine');
    if ('ok' in mine && mine.ok.length === 0 && codes.length > 0) {
      await Promise.all(codes.map(({ group, code }) => post(`/${group}/device`, { code })));
      mine = await post<Mine[]>('/mine');
    }
    if ('problem' in mine) return setProblem(mine.problem);
    const [only, ...more] = mine.ok;
    go(only && more.length === 0 ? `/g/${only.id}` : '/', { replace: true });
  };
  useEffect(() => void open(), []);

  return (
    <Page title="Spelstugan" art={<Cottage people={[]} />}>
      {problem === null ? (
        <p className="lead">Opening your group.</p>
      ) : (
        <>
          <p className="problem" role="alert">{problem}</p>
          <button type="button" className="primary" onClick={() => void open()}>Try again</button>
        </>
      )}
    </Page>
  );
}
