import { useEffect, useMemo, useState } from 'react';
import type { Game } from '../shared/game';
import { isPlayer, playerOf } from '../shared/game';
import { Board, Controls, Edge, isTabletop } from './Board';
import type { PieceName } from './ChessBoard';
import { NAMES, PieceButton } from './ChessBoard';
import type { Lesson } from './lessons';
import { LESSONS, momentsOf } from './lessons';
import { isCalm, usePlaying } from './show';
import type { GroupState } from './state';
import { Dialog, Icon, IconButton } from './ui';

const PAUSE = 850;
const REST = 1_900;

interface DemoProps {
  readonly state: GroupState;
  readonly game: Game;
  readonly lesson: Lesson;
  readonly onEnd: () => void;
}

/** Plays a lesson on a real board, over and over. */
export function Demo({ state, game: { kind, players }, lesson, onEnd }: DemoProps) {
  const moments = useMemo(() => {
    // The reader and one other, so that every lesson knows whose turn it is.
    const all = momentsOf(kind, lesson, [state.you, players.find((id) => id !== state.you)!]);
    return isCalm() ? all.slice(-1) : all;
  }, [lesson]);
  const [index, setIndex] = useState(0);
  const game = moments[index]!;
  const { at, beat } = usePlaying(game, null, (now) => now);
  useEffect(() => {
    if (beat || moments.length === 1) return;
    const isLast = index === moments.length - 1;
    const timer = setTimeout(() => {
      if (isLast) onEnd();
      setIndex(isLast ? 0 : index + 1);
    }, isLast ? REST : PAUSE);
    return () => clearTimeout(timer);
  }, [beat, index, moments]);
  const board = { game, state: { ...state, online: [] }, ply: at.ply, past: false, undone: false, beat, onSkip: () => {}, onMove: undefined, from: lesson.from };
  if (isTabletop(kind)) return <div className="demo" aria-hidden="true" inert><div className="tabletop"><div className="pointing"><Board {...board} /></div><Edge {...board} /><Controls {...board} /></div></div>;
  return (
    <div className="demo" aria-hidden="true">
      <Board {...board} />
      {kind !== 'chess' && <div className={kind === 'climb' ? 'demo-dice' : 'demo-cards'}><Controls {...board} /></div>}
    </div>
  );
}

/** The rules of a game: a few lines to read, and a board that shows the one you look at. */
export function HowToDialog({ state, game, onClose }: { state: GroupState; game: Game; onClose: () => void }) {
  const { name, rules, pieces } = LESSONS[game.kind];
  const [piece, setPiece] = useState<PieceName>('n');
  const [rule, setRule] = useState(pieces ? null : 0);
  const [chosen, setChosen] = useState(false); // Until then one rule follows the other.
  const lesson = pieces && rule === null ? pieces[piece] : rules[rule ?? 0]!;
  const goOn = (): void => {
    if (!chosen && rule !== null) setRule((rule + 1) % rules.length);
  };
  return (
    <Dialog title={`How to play ${name}`} onClose={onClose}>
      <Demo key={`${piece} ${rule}`} state={state} game={game} lesson={lesson} onEnd={goOn} />
      {pieces && (
        <div className={rule === null ? 'rule chosen' : 'rule'}>
          <div className="pieces" role="group" aria-label="How each piece moves">
            {(Object.keys(pieces) as PieceName[]).map((one) => (
              <PieceButton
                key={one}
                type={one}
                pressed={rule === null && one === piece}
                onClick={() => {
                  setPiece(one);
                  setRule(null);
                }}
              />
            ))}
          </div>
          <strong className="capital">{NAMES[piece]}</strong>
          {pieces[piece].text}
        </div>
      )}
      <ul className="rules">
        {rules.map(({ title, text }, index) => (
          <li key={title}>
            <button
              type="button"
              className={index === rule ? 'rule chosen' : 'rule'}
              aria-pressed={index === rule}
              onClick={() => {
                setRule(index);
                setChosen(true);
              }}
            >
              <strong>{title}</strong>
              {text}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** Whether you play a game of a kind you never made a move in. One that is over counts too, and isn't looked into: it can be from before its rules changed. */
export const isNewTo = (state: GroupState, game: Game): boolean =>
  isPlayer(game, state.you) && !game.ended && !state.channels.some(({ game: one }) => one?.kind === game.kind && isPlayer(one, state.you) && (one.ended || one.moves.some((_, move) => playerOf(one, move) === state.you)));

export function NewToIt({ state, game, onClose }: { state: GroupState; game: Game; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <aside className="offer">
      <Icon of="rules" />
      <p className="grow"><strong>New to {LESSONS[game.kind].name}?</strong></p>
      <button type="button" className="small go-on" onClick={() => setOpen(true)}>How to play</button>
      <IconButton icon="close" label="No thanks" onClick={onClose} />
      {open && <HowToDialog state={state} game={game} onClose={() => setOpen(false)} />}
    </aside>
  );
}
