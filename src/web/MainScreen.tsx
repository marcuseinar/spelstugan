import { useEffect, useState } from 'react';
import type { Channel } from '../shared/protocol';
import { ChannelView } from './ChannelView';
import { ROOMY, useRoomFor, WIDE } from './device';
import { DeadEnd, FirstVisit } from './entry';
import { ForYou } from './ForYou';
import { GroupHome } from './GroupHome';
import type { MyGroup } from './groups';
import { useMyGroups } from './groups';
import type { Opens } from './OpenDialog';
import { OpenDialog } from './OpenDialog';
import { cameFrom, go } from './route';
import { useTwoPages } from './screen';
import { isYourTurn } from './state';
import { Street } from './Street';
import { showWaiting, useTelling } from './telling';

/** The text channel you last looked at in each group, for when you come back to it. */
const lastOpen = new Map<string, number>();

/** Your groups, and what is open in one of them. On a phone that is one thing at a time, and side by side where there is room. */
export function MainScreen({ group: id, channel: chosen }: { group: string | null; channel: number | null }) {
  const { groups: all, asked } = useMyGroups(id);
  const [wide, roomy, twoPages] = [useRoomFor(WIDE), useRoomFor(ROOMY), useTwoPages()];
  const groups = all.filter(({ state }) => state.you !== 0 && state.ended === null);
  const here = all.find(({ live }) => live.id === id);

  const turns = groups.reduce((sum, { state }) => sum + state.channels.filter((channel) => isYourTurn(state, channel)).length, 0);
  const waiting = groups.reduce((sum, { state }) => sum + state.channels.reduce((unread, channel) => unread + channel.unread, 0), turns);
  const telling = useTelling();
  const onIcon = typeof telling === 'object' && telling.messages ? waiting : turns;
  useEffect(() => {
    if (asked) showWaiting(onIcon);
  }, [asked, onIcon]);
  useEffect(() => {
    document.title = `${waiting > 0 ? `(${waiting}) ` : ''}${here?.state.name || 'Spelstugan'}`;
    return () => void (document.title = 'Spelstugan');
  }, [waiting, here?.state.name]);
  /** The dialog over all of this. It is kept here, because the list it was opened from can go away when you fold the phone. */
  const [dialog, setDialog] = useState<{ readonly what: Opens; readonly group: string } | null>(null);
  useEffect(() => setDialog(null), [id, chosen]);
  const ended = here?.state.ended;
  useEffect(() => {
    if (ended === 'left') go('/', { replace: true });
  }, [ended]);

  const channels = here?.state.channels ?? [];
  const preferred = (): Channel | undefined => channels.find((channel) => channel.id === lastOpen.get(id ?? '')) ?? channels.find(({ game }) => !game);
  const open = channels.find((channel) => channel.id === chosen) ?? (wide ? preferred() : undefined);
  useEffect(() => {
    if (id !== null && open && !open.game) lastOpen.set(id, open.id);
  }, [id, open?.id]);

  if (ended === 'not-signed-in') {
    return <DeadEnd reason="You're not signed in to this group here. Open your invite link, or use the link from “Use on another device” where you are signed in." />;
  }
  if (ended === 'removed') return <DeadEnd title="You've been removed" reason={`You're no longer in ${here?.state.name}.`} />;
  if (ended === 'no-group') return <DeadEnd reason="This group doesn't exist any more." />;
  if (id === null && asked && all.every(({ state }) => state.ended !== null)) return <FirstVisit />;

  const bothPages = twoPages && open?.game; // One is for the game and the other for its chat.
  const listBeside = open?.game ? roomy && !twoPages : wide;
  const openDialog = (what: Opens): void => setDialog({ what, group: (groups.find(({ live }) => live.id === id) ?? groups[0]!).live.id });
  return (
    <div className="app">
      {groups.length > 0 && (wide || !open) && !bothPages && <Street groups={groups} at={id} onOpen={openDialog} />}
      <div className="stage">
        {id === null && groups.length > 0 ? (
          <ForYou groups={groups} />
        ) : here === undefined || here.state.you === 0 ? (
          <Opening />
        ) : (
          <>
            {(listBeside || !open) && <GroupHome key={id} live={here.live} state={here.state} open={open?.id} onOpen={openDialog} />}
            {open && <ChannelView key={`${id} ${open.id}`} live={here.live} state={here.state} channel={open} back={listBeside ? null : cameFrom(here.live.id)} />}
          </>
        )}
      </div>
      <Notice groups={all} here={here} asked={asked} />
      {groups.map(({ live, state }) => live.id === dialog?.group && <OpenDialog key={live.id} what={dialog.what} live={live} state={state} onClose={() => setDialog(null)} />)}
    </div>
  );
}

/** The shape of a group, for the moment before it is there. */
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

function Notice({ groups, here, asked }: { groups: readonly MyGroup[]; here: MyGroup | undefined; asked: boolean }) {
  const [lost, setLost] = useState(false);
  const connected = here ? here.state.connected : groups.length === 0 ? asked : groups.some(({ state }) => state.connected);
  useEffect(() => {
    if (connected) return setLost(false);
    const timer = setTimeout(() => setLost(true), WORTH_TELLING);
    return () => clearTimeout(timer);
  }, [connected]);
  const said = groups.find(({ state }) => state.notice !== null);
  const notice = said?.state.notice ?? null;
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => said?.live.apply({ type: 'notice', text: null }), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  return <div className="notice" role="status">{notice ?? (lost ? 'Reconnecting' : null)}</div>;
}
