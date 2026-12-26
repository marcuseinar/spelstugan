import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChannelView } from './ChannelView';
import { DeadEnd } from './entry';
import { GroupHome } from './GroupHome';
import { waitingElsewhere } from './kept';
import type { LiveGroup } from './live';
import { useLiveGroup } from './live';
import { go } from './route';
import type { GroupState } from './state';
import { isYourTurn } from './state';
import { showWaiting } from './telling';

const WIDE = matchMedia('(min-width: 700px)');

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      WIDE.addEventListener('change', changed);
      return () => WIDE.removeEventListener('change', changed);
    },
    () => WIDE.matches,
  );
}

export function GroupScreen({ id, channel: chosen }: { id: string; channel: number | null }) {
  const [live, state] = useLiveGroup(id);
  const wide = useWide();
  const turns = state.channels.filter((channel) => isYourTurn(state, channel)).length;
  const waiting = state.channels.reduce((sum, { unread }) => sum + unread, turns);

  useEffect(() => {
    document.title = `${waiting > 0 ? `(${waiting}) ` : ''}${state.name || 'Spelstugan'}`;
    return () => void (document.title = 'Spelstugan');
  }, [waiting, state.name]);
  useEffect(() => {
    if (state.connected) showWaiting(turns + waitingElsewhere(id));
  }, [state.connected, turns, id]);
  useEffect(() => {
    if (state.ended === 'left') go('/', { replace: true });
  }, [state.ended]);

  if (state.ended === 'not-signed-in') {
    return <DeadEnd reason="You're not signed in to this group here. Open your invite link, or use the link from “Use on another device” where you are signed in." />;
  }
  if (state.ended === 'no-group') return <DeadEnd reason="This group doesn't exist any more." />;
  if (state.you === 0) return <Opening />;

  const open = state.channels.find((channel) => channel.id === chosen) ?? (wide ? state.channels.find(({ game }) => !game) : undefined);
  return (
    <div className="group">
      {(wide || !open) && <GroupHome live={live} state={state} open={open?.id} />}
      {open && <ChannelView key={open.id} live={live} state={state} channel={open} back={wide ? null : `/g/${id}`} />}
      <Notice live={live} state={state} />
    </div>
  );
}

/** The shape of the group page, for the moment before it is there. */
function Opening() {
  return (
    <main className="home opening" aria-busy="true" aria-label="Opening your group">
      <div className="card blank" />
      <div className="card blank" />
      <div className="card blank" />
    </main>
  );
}

const WORTH_TELLING = 2_000;

function Notice({ live, state }: { live: LiveGroup; state: GroupState }) {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (state.connected) return setLost(false);
    const timer = setTimeout(() => setLost(true), WORTH_TELLING);
    return () => clearTimeout(timer);
  }, [state.connected]);
  useEffect(() => {
    if (state.notice === null) return;
    const timer = setTimeout(() => live.apply({ type: 'notice', text: null }), 6000);
    return () => clearTimeout(timer);
  }, [live, state.notice]);
  return <div className="notice" role="status">{state.notice ?? (lost ? 'Reconnecting' : null)}</div>;
}
