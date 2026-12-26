import { useEffect, useState } from 'react';
import type { Game } from '../shared/chess';
import { isPlayer, opponentOf, turnOf } from '../shared/chess';
import { moveToHomeScreen } from './home';
import type { LiveGroup } from './live';
import type { GroupState } from './state';
import { nameFor } from './state';
import { decline, declined, prepare, turnOff, turnOn, useTelling } from './telling';
import { Icon, IconButton } from './ui';

const NEEDS_HOME_SCREEN = 'On an iPhone, that needs the app on your Home Screen.';

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
}

/** Shows up once it makes sense: you have moved, and the other player isn't here to answer. */
export function TellOffer({ live, state, game }: Props & { game: Game }) {
  const telling = useTelling();
  const [refused, setRefused] = useState(declined);
  const against = opponentOf(game, state.you);
  const haveMoved = game.moves.length > (game.white === state.you ? 0 : 1);
  const waiting = isPlayer(game, state.you) && turnOf(game) === against && haveMoved && !state.online.includes(against);
  const offered = waiting && state.connected && !refused && (telling === 'off' || telling === 'home-screen-first');
  useEffect(() => {
    if (offered) prepare();
  }, [offered]);
  if (!offered) return null;
  return (
    <aside className="offer">
      <Icon of="bell" />
      <p className="grow">
        <strong>Want to know when {nameFor(state, against)} has moved?</strong>
        {telling === 'home-screen-first' && <span className="quiet">{NEEDS_HOME_SCREEN}</span>}
      </p>
      <TurnOn live={live} label={telling === 'off' ? 'Tell me' : 'Show how'} />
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

function TurnOn({ live, label }: { live: LiveGroup; label: string }) {
  const telling = useTelling();
  const [busy, setBusy] = useState(false);
  const start = async (): Promise<void> => {
    setBusy(true);
    const news = await (telling === 'home-screen-first' ? moveToHomeScreen() : turnOn());
    setBusy(false);
    if (news !== null) live.apply({ type: 'notice', text: news });
  };
  return <button type="button" className="small go-on" disabled={busy} onClick={() => void start()}>{label}</button>;
}

/** For this device, in all its groups. */
export function TellSwitch({ live }: { live: LiveGroup }) {
  const telling = useTelling();
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState<string | null>(null);
  useEffect(prepare, []);
  const flip = async (): Promise<void> => {
    setBusy(true);
    setNews(telling === 'on' ? (await turnOff(), null) : await turnOn());
    setBusy(false);
  };
  return (
    <div className="tell">
      <p className="grow" id="tell">
        <strong>Tell me when it's my turn</strong>
        <span className="quiet" role="status">
          {telling === 'home-screen-first' && NEEDS_HOME_SCREEN}
          {telling === 'impossible' && "This browser can't do that."}
          {telling === 'blocked' && 'Notifications from Spelstugan are turned off in the settings of this device.'}
          {(telling === 'on' || telling === 'off') && (telling === 'off' && news ? news : 'Only on this device. Never while you have the app open.')}
        </span>
      </p>
      {telling === 'home-screen-first' && <TurnOn live={live} label="Show how" />}
      {(telling === 'on' || telling === 'off') && (
        <button type="button" role="switch" className="switch" aria-labelledby="tell" aria-checked={telling === 'on'} disabled={busy} onClick={() => void flip()} />
      )}
    </div>
  );
}
