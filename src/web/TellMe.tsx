import { useEffect, useState } from 'react';
import type { Game } from '../shared/game';
import { playerOf, turnOf } from '../shared/game';
import type { Channel, Wishes } from '../shared/protocol';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import type { GroupState } from './state';
import { nameFor, othersHere } from './state';
import type { Telling } from './telling';
import { decline, declined, prepare, useTelling, wishFor } from './telling';
import { Icon, IconButton } from './ui';

type Wish = keyof Wishes;

const NEEDS_HOME_SCREEN = 'On an iPhone, that needs the app on your Home Screen.';
const WISHES: Readonly<Record<Wish, { label: string; detail?: string; granted: string }>> = {
  turns: { label: "Tell me when it's my turn", granted: "We'll tell you when it's your turn." },
  messages: { label: 'Tell me about new messages', detail: 'Not in games you only watch.', granted: "We'll tell you about new messages." },
};

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
}

/** Shows up once it makes sense: you have moved or written, and nobody is here to answer. */
export function TellOffer({ live, state, channel: { game, last } }: Props & { channel: Channel }) {
  const telling = useTelling();
  const [refused, setRefused] = useState(declined);
  const hasFriends = state.members.some(({ id, name }) => id !== state.you && name !== null);
  const awaited = game && awaitedIn(state, game);
  const wish =
    awaited !== null && canWishFor('turns', telling) ? 'turns'
    : last?.member === state.you && hasFriends && othersHere(state).length === 0 && canWishFor('messages', telling) ? 'messages'
    : null;
  const offered = wish !== null && state.connected && !refused;
  useEffect(() => {
    if (offered) prepare();
  }, [offered]);
  if (!offered) return null;
  return (
    <aside className="offer">
      <Icon of="bell" />
      <p className="grow">
        <strong>Want to know when {wish === 'turns' && awaited !== null ? `${nameFor(state, awaited)} has moved` : 'someone answers'}?</strong>
        {telling === 'home-screen-first' && <span className="quiet">{NEEDS_HOME_SCREEN}</span>}
      </p>
      {telling === 'home-screen-first' ? (
        <GoOn live={live} label="Show how" start={moveToHomeScreen} />
      ) : (
        <GoOn live={live} label="Tell me" start={async () => (await wishFor(wish, true)) ?? WISHES[wish].granted} />
      )}
      <IconButton
        icon="close"
        label="No thanks"
        onClick={() => {
          decline();
          setRefused(true);
        }}
      />
    </aside>
  );
}

/** Who you wait for, if they aren't here and you have moved yourself. */
function awaitedIn(state: GroupState, game: Game): number | null {
  const turn = turnOf(game);
  if (turn === null || turn === state.you || state.online.includes(turn)) return null;
  return game.moves.some((_, move) => playerOf(game, move) === state.you) ? turn : null;
}

const canWishFor = (wish: Wish, telling: Telling): boolean => telling === 'home-screen-first' || (typeof telling === 'object' && !telling[wish]);

/** Says how it went, if there is something to say. */
function GoOn({ live, label, start }: { live: LiveGroup; label: string; start: () => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    setBusy(true);
    const news = await start();
    setBusy(false);
    if (news !== null) live.apply({ type: 'notice', text: news });
  };
  return <button type="button" className="small go-on" disabled={busy} onClick={() => void go()}>{label}</button>;
}

/** For this device, in all its groups. */
export function TellSwitches({ live }: { live: LiveGroup }) {
  const telling = useTelling();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(prepare, []);
  const flip = async (wish: Wish, on: boolean): Promise<void> => {
    setBusy(true);
    setProblem(await wishFor(wish, on));
    setBusy(false);
  };
  if (typeof telling === 'string') {
    return (
      <div className="tell">
        <div>
          <p className="grow">
            <strong>Notifications</strong>
            <span className="quiet">
              {telling === 'home-screen-first' && NEEDS_HOME_SCREEN}
              {telling === 'impossible' && "This browser can't do that."}
              {telling === 'blocked' && 'Notifications from Spelstugan are turned off in the settings of this device.'}
            </span>
          </p>
          {telling === 'home-screen-first' && <GoOn live={live} label="Show how" start={moveToHomeScreen} />}
        </div>
      </div>
    );
  }
  return (
    <div className="tell">
      {(Object.keys(WISHES) as Wish[]).map((wish) => (
        <div key={wish}>
          <p className="grow">
            <strong id={`tell-${wish}`}>{WISHES[wish].label}</strong>
            {WISHES[wish].detail && <span className="quiet">{WISHES[wish].detail}</span>}
          </p>
          <button type="button" role="switch" className="switch" aria-labelledby={`tell-${wish}`} aria-checked={telling[wish]} disabled={busy} onClick={() => void flip(wish, !telling[wish])} />
        </div>
      ))}
      <p className="quiet" role="status">{problem ?? 'Only on this device. Never while you have the app open.'}</p>
    </div>
  );
}
