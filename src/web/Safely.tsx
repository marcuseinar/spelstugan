import type { ReactNode } from 'react';
import { Component, useEffect } from 'react';
import { startOver } from './kept';

interface Props {
  readonly children: ReactNode;
  readonly instead: (error: unknown, again: () => void) => ReactNode;
  /** When this changes, it is worth another try. */
  readonly on: unknown;
}

interface State {
  readonly failed: { readonly error: unknown } | null;
}

/** Keeps what goes wrong in one part of the screen inside that part. Without it, React takes everything off the screen. */
export class Safely extends Component<Props, State> {
  override state: State = { failed: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: { error } };
  }

  override componentDidUpdate(before: Props, { failed }: State): void {
    if (failed && before.on !== this.props.on) this.setState({ failed: null });
  }

  override render(): ReactNode {
    const { failed } = this.state;
    return failed ? this.props.instead(failed.error, () => this.setState({ failed: null })) : this.props.children;
  }
}

/** Nobody hears of it otherwise: we keep no logs. */
const TellUs = ({ error }: { error: unknown }) => (
  <p className="quiet">If it stays like this, send a picture of it to whoever makes the app. <code>{String(error)}</code></p>
);

/** In the place of a board that can't be shown. */
export function NoBoard({ error, onAgain }: { error: unknown; onAgain: () => void }) {
  return (
    <section className="game" aria-label="Game">
      <div className="no-board" role="alert">
        <h2>This board can't be shown right now</h2>
        <p>Your game is safe, and you can still write here.</p>
        <button type="button" onClick={onAgain}>Try again</button>
        <TellUs error={error} />
      </div>
    </section>
  );
}

/** In the place of the whole app, so it uses nothing else of it. */
export function StartOver({ error }: { error: unknown }) {
  useEffect(startOver, []);
  return (
    <main className="page">
      <h1>Something went wrong</h1>
      <p className="lead">Your games and messages are safe.</p>
      <button type="button" className="primary" onClick={() => location.replace('/')}>Start again</button>
      <TellUs error={error} />
    </main>
  );
}
