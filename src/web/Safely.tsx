import type { ReactNode } from 'react';
import { Component, useEffect } from 'react';
import { startOver } from './kept';
import { report } from './report';

interface Props {
  readonly children: ReactNode;
  /** What can't be shown when this fails, for whoever makes the app. */
  readonly what: string;
  readonly instead: (failure: Failure, again: () => void) => ReactNode;
  /** When this changes, it is worth another try. */
  readonly on: unknown;
}

interface Failure {
  readonly error: unknown;
  /** What we were told about it, or null when that didn't get through. */
  readonly sent?: string | null;
}

interface State {
  readonly failed: Failure | null;
}

/** Keeps what goes wrong in one part of the screen inside that part. Without it, React takes everything off the screen. */
export class Safely extends Component<Props, State> {
  override state: State = { failed: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: { error } };
  }

  override componentDidCatch(error: unknown): void {
    void report(this.props.what, error).then((sent) => this.setState(({ failed }) => (failed?.error === error ? { failed: { error, sent } } : null)));
  }

  override componentDidUpdate(before: Props, { failed }: State): void {
    if (failed && before.on !== this.props.on) this.setState({ failed: null });
  }

  override render(): ReactNode {
    const { failed } = this.state;
    return failed ? this.props.instead(failed, () => this.setState({ failed: null })) : this.props.children;
  }
}

function Told({ error, sent }: Failure) {
  if (sent === undefined) return null;
  if (sent === null) return <p className="quiet">If it stays like this, send a picture of it to whoever makes the app. <code>{String(error)}</code></p>;
  return (
    <div className="told">
      <p className="quiet">We've been told, so you don't have to do anything.</p>
      <details>
        <summary>What was sent</summary>
        <p className="sent">{sent}</p>
        <p className="quiet">Not your name, your messages or your moves.</p>
      </details>
    </div>
  );
}

/** In the place of a board that can't be shown. */
export function NoBoard({ failure, onAgain }: { failure: Failure; onAgain: () => void }) {
  return (
    <section className="game" aria-label="Game">
      <div className="no-board" role="alert">
        <h2>This board can't be shown right now</h2>
        <p>Your game is safe, and you can still write here.</p>
        <button type="button" onClick={onAgain}>Try again</button>
        <Told {...failure} />
      </div>
    </section>
  );
}

/** In the place of the whole app, so it uses nothing else of it. */
export function StartOver({ failure }: { failure: Failure }) {
  useEffect(startOver, []);
  return (
    <main className="page">
      <h1>Something went wrong</h1>
      <p className="lead">Your games and messages are safe.</p>
      <button type="button" className="primary" onClick={() => location.replace('/')}>Start again</button>
      <Told {...failure} />
    </main>
  );
}
