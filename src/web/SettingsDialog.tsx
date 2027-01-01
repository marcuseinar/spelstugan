import type { ComponentType, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { Game, Kind } from '../shared/game';
import { GAMES } from '../shared/game';
import { Board, questionIn } from './Board';
import { Demo } from './HowTo';
import { LESSONS } from './lessons';
import { PIECE_SIZE, SETS } from './pieces';
import { SEASONS } from './Scenery';
import type { Settings } from './settings';
import { set, useSettings } from './settings';
import { isCalm } from './show';
import type { GroupState } from './state';
import { nameFor } from './state';
import { Dialog } from './ui';

interface Props {
  readonly state: GroupState;
  readonly game: Game;
}

/** Your own look and habits for a game, with a board on top that already has them. */
export function SettingsDialog({ state, game, onClose }: Props & { onClose: () => void }) {
  const Choices = CHOICES[game.kind]!;
  return (
    <Dialog title={`${GAMES[game.kind].title} settings`} onClose={onClose}>
      <Choices state={state} game={game} />
      <p className="quiet only-you">Only you see this, at every {LESSONS[game.kind].name} table on this device.</p>
    </Dialog>
  );
}

const CHOICES: Readonly<Partial<Record<Kind, ComponentType<Props>>>> = {
  chess: (props) => (
    <>
      <OneMove {...props} />
      <Pick of="board" title="Board" all={{ green: ['Green', <Checks board="green" />], blue: ['Blue', <Checks board="blue" />], wood: ['Wood', <Checks board="wood" />], grey: ['Grey', <Checks board="grey" />] }} />
      <Pick of="pieces" title="Pieces" all={{ classic: ['Classic', <Three pieces="classic" />], bold: ['Bold', <Three pieces="bold" />] }} />
      <div>
        <Switch of="asks" title="Ask before I move" text="Your move waits until you say yes." />
        <Switch of="dots" title="Show where a piece can go" text="Dots on the board when you pick one." />
      </div>
    </>
  ),
  climb: (props) => (
    <>
      <Demo {...props} lesson={LESSONS.climb.example!} onEnd={() => {}} />
      <Pick of="season" title="Mountain" all={{ summer: ['Summer', <View season="summer" />], autumn: ['Autumn', <View season="autumn" />], winter: ['Winter', <View season="winter" />], evening: ['Evening', <View season="evening" />] }} />
      <Pick of="pace" title="Dice and climbers" all={{ slow: ['Slow'], normal: ['Normal'], fast: ['Fast'] }} />
      <Switch of="missed" title="Play what I missed" text="When you come back, your friends’ turns play out first." />
    </>
  ),
  rails: () => <Switch of="railsTips" title="Tips" text="What you can do on your turn, in words." />,
  village: () => <Switch of="villageTips" title="Tips" text="What you can do on your turn, and what something on the map is when you tap it." />,
};

export const hasSettings = (kind: Kind): boolean => kind in CHOICES;

const TURNS = { before: 2_000, asked: 1_700, after: 1_700 };

/** You pick a knight and move it, over and over. */
function OneMove({ state, game: { kind, players } }: Props) {
  const { asks, dots } = useSettings();
  const [now, setNow] = useState<{ at: keyof typeof TURNS; asks: boolean; dots: boolean }>({ at: 'before', asks, dots });
  // What you just changed shows at once.
  if (now.asks !== asks || now.dots !== dots) setNow({ at: asks && !now.asks ? 'asked' : 'before', asks, dots });
  const { at } = now;
  useEffect(() => {
    if (isCalm()) return;
    const timer = setTimeout(() => setNow({ ...now, at: at === 'before' ? (asks ? 'asked' : 'after') : at === 'asked' ? 'after' : 'before' }), TURNS[at]);
    return () => clearTimeout(timer);
  }, [now]);
  const other = players.find((id) => id !== state.you)!;
  const { start, then, from } = LESSONS.chess.example!;
  const moves = at === 'before' ? [] : then;
  const game: Game = { kind, players: [state.you, other], moves, ended: null, ...(start && { start }) };
  return (
    <div className="demo" aria-hidden="true">
      <Board key={moves.length} game={game} state={state} ply={moves.length} past={false} undone={false} beat={null} onSkip={() => {}} onMove={undefined} from={at === 'before' ? from : undefined} />
      <div className="demo-status">
        {at === 'before' && <span className="your-turn">Your turn</span>}
        {at === 'asked' && (
          <>
            <span className="grow">{questionIn(game, then[0]!)}</span>
            <span className="like-button">Undo</span>
            <span className="like-button your-move">Make the move</span>
          </>
        )}
        {at === 'after' && `${nameFor(state, other)} to move`}
      </div>
    </div>
  );
}

type Named = { [One in keyof Settings]: Settings[One] extends string ? One : never }[keyof Settings];
type Only<One extends keyof Settings> = { readonly [Name in One]: Settings[Name] };
type OnOff = Exclude<keyof Settings, Named>;

/** One of a few, each with a name and maybe a picture. */
function Pick<One extends Named>({ of, title, all }: { of: One; title: string; all: Readonly<Record<Settings[One], readonly [name: string, picture?: ReactNode]>> }) {
  const now = useSettings()[of];
  const names = Object.keys(all) as Settings[One][];
  const hasPictures = all[now][1] !== undefined;
  return (
    <div className="field">
      <strong id={`set-${of}`}>{title}</strong>
      <div className={hasPictures ? 'swatches' : 'views wide'} role="group" aria-labelledby={`set-${of}`} style={{ '--many': names.length } as React.CSSProperties}>
        {names.map((one) => (
          <button key={one} type="button" aria-pressed={one === now} onClick={() => set({ [of]: one })}>
            {all[one][1]}
            {all[one][0]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Switch({ of, title, text }: { of: OnOff; title: string; text: string }) {
  const on = useSettings()[of];
  return (
    <div className="person">
      <p className="grow">
        <strong id={`set-${of}`}>{title}</strong>
        <span className="quiet">{text}</span>
      </p>
      <button type="button" role="switch" className="switch" aria-labelledby={`set-${of}`} aria-checked={on} onClick={() => set({ [of]: !on })} />
    </div>
  );
}

const Checks = ({ board }: Only<'board'>) => <span className="swatch checks" data-board={board}><i /><i /><i /><i /><i /><i /></span>;

const Three = ({ pieces }: Only<'pieces'>) => (
  <span className="swatch three">
    {[SETS[pieces].w.k, SETS[pieces].b.n, SETS[pieces].w.p].map((piece, index) => <svg key={index} viewBox={`0 0 ${PIECE_SIZE} ${PIECE_SIZE}`}>{piece}</svg>)}
  </span>
);

function View({ season }: Only<'season'>) {
  const { sky, low, far, meadow, rock, snow } = SEASONS[season];
  return (
    <svg className="swatch" viewBox="0 0 80 48" preserveAspectRatio="xMidYMid slice">
      <path fill={sky} d="M0 0h80v48H0Z" />
      <path fill={low} opacity="0.7" d="M0 20h80v28H0Z" />
      <path fill={far} d="M-4 40L14 20L28 36L56 18L84 40V48H-4Z" />
      <path fill={rock} d="M8 48L40 8L72 48Z" />
      <path fill="#fff" d={snow > 30 ? 'M40 8L20 33L28 30L34 36L41 30L48 37L54 30L61 34Z' : 'M40 8L30.5 20L36 18L40 22L44 18L49.5 20Z'} />
      <path fill={meadow} d="M-4 40Q10 34 22 48H-4ZM84 40Q70 34 58 48H84Z" />
    </svg>
  );
}
