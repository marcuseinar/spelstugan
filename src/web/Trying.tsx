import { useEffect, useMemo, useRef, useState } from 'react';
import type { Game, Line } from '../shared/game';
import { nameOf, playerOf, turnOf, withLine } from '../shared/game';
import { LIMITS } from '../shared/protocol';
import { Board, Edge, MiniBoard } from './Board';
import { Clocks } from './Clock';
import type { Idea } from './line';
import { endOf, inWords, numbered } from './line';
import { playLanding } from './sound';
import type { GroupState } from './state';
import { nameFor } from './state';
import { Icon, IconButton, useArrows } from './ui';

const A_MOVE = 1000; // How long you see each move of a friend's line.

interface Props {
  readonly state: GroupState;
  readonly game: Game;
  readonly idea: Idea;
  /** Null leads back to the game. */
  readonly onTry: (idea: Idea | null) => void;
  readonly onShow: () => void;
}

/** In the place of the game's board: the same one, where you move for both sides and nothing is really played. */
export function Trying({ state, game, idea, onTry, onShow }: Props) {
  const { ply, moves, at, by, plays = false } = idea;
  const [undone, setUndone] = useState(false);
  const [began] = useState(game.moves.length);
  const whole = useMemo(() => withLine(game, { ply, moves }), [game, ply, moves]);
  const end = useMemo(() => endOf(game, { ply, moves: moves.slice(0, at) }), [game, ply, moves, at]);
  const next = playerOf(whole, ply + at);
  const yours = turnOf(game) === state.you;

  const goTo = (to: number): void => {
    if (to < 0 || to > moves.length) return;
    setUndone(to === at - 1);
    onTry({ ...idea, at: to, plays: false });
  };
  useArrows(() => goTo(at - 1), () => goTo(at + 1));
  useEffect(() => {
    if (!plays) return;
    const timer = setTimeout(() => {
      setUndone(false);
      void playLanding(game);
      onTry({ ...idea, at: at + 1, plays: at + 1 < moves.length });
    }, A_MOVE);
    return () => clearTimeout(timer);
  }, [idea]);

  const board = {
    game: whole,
    state,
    ply: ply + at,
    past: false,
    undone,
    beat: null,
    onSkip: () => {},
    onMove: at < LIMITS.line
      ? (move: string) => {
          setUndone(false);
          void playLanding(game);
          onTry({ ...idea, moves: [...moves.slice(0, at), move], at: at + 1, by: null, plays: false });
        }
      : undefined,
  };
  return (
    <section className="game trying" aria-label="Trying moves">
      <div className="pad"><Board {...board} /></div>
      <Edge {...board} />
      <div className="status">
        <div className="steps">
          <IconButton icon="back" label="Back one move" disabled={at === 0} onClick={() => goTo(at - 1)} />
          <IconButton icon="forward" label="Forward one move" disabled={at === moves.length} onClick={() => goTo(at + 1)} />
        </div>
        <p className="grow" role="status">
          <strong>{by === null ? 'Trying moves' : `${nameFor(state, by)}'s idea`}</strong>
          <span className="quiet">{yours && game.moves.length > began ? 'Your turn in the game' : end ?? (next === state.you ? 'Your move next' : `${nameFor(state, next)}'s move next`)}</span>
        </p>
        <button type="button" className={yours ? 'small go-on your-move' : 'small go-on'} onClick={() => onTry(null)}>{yours ? 'Make your move' : 'Done'}</button>
      </div>
      <Clocks state={state} game={game} />
      {moves.length === 0 ? (
        <p className="line quiet">Move pieces for both sides. Only you see it.</p>
      ) : (
        <div className="line">
          <Moves game={game} idea={idea} onGo={goTo} />
          {by === null && !idea.shared && <button type="button" className="small" onClick={onShow}><Icon of="comment" />Show friends</button>}
        </div>
      )}
    </section>
  );
}

function Moves({ game, idea, onGo }: { game: Game; idea: Idea; onGo: (at: number) => void }) {
  const row = useRef<HTMLOListElement>(null);
  useEffect(() => {
    row.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [idea.at, idea.moves]);
  return (
    <ol ref={row}>
      {numbered(game, idea).map(({ number, name }, index) => (
        <li key={index}>
          {number && <span className="quiet">{number}</span>}
          <button type="button" aria-current={index + 1 === idea.at ? 'step' : undefined} onClick={() => onGo(index + 1)}>{name}</button>
        </li>
      ))}
    </ol>
  );
}

/** Moves that came with a message. */
export function LineCard({ state, game, line, onOpen }: { state: GroupState; game: Game; line: Line; onOpen: () => void }) {
  const whole = useMemo(() => withLine(game, line), [game, line.ply, line.moves]);
  return (
    <button type="button" className="line-card" onClick={onOpen}>
      <MiniBoard game={whole} you={state.you} />
      <span className="grow">
        <span className="quiet">{line.ply === 0 ? 'From the start' : `What if, after ${nameOf(game, line.ply - 1)}`}</span>
        <strong>{inWords(game, line)}</strong>
      </span>
      <Icon of="play" />
    </button>
  );
}
