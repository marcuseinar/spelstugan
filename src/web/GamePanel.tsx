import { useEffect, useMemo, useState } from 'react';
import type { Ending, Game } from '../shared/chess';
import { isPlayer, opponentOf, positionAfter, turnOf } from '../shared/chess';
import { Board } from './Board';
import { useStartGame } from './dialogs';
import type { LiveGroup } from './live';
import type { GroupState } from './state';
import { memberWith, nameFor } from './state';
import { Dialog, IconButton } from './ui';

const HOW: Readonly<Record<Ending, string>> = {
  checkmate: 'by checkmate',
  resigned: 'by resignation',
  left: 'because the other player left',
  stalemate: 'by stalemate',
  repetition: 'by repetition',
  'fifty moves': 'after fifty quiet moves',
  'too few pieces': 'with too few pieces left',
};

/** An earlier moment in a game, as how many moves had been played. */
export interface Moment {
  readonly ply: number;
  /** Whether you got there by taking back the move after it. */
  readonly undone: boolean;
}

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly channel: number;
  readonly game: Game;
  /** The moment you look back at, or null for now. */
  readonly then: Moment | null;
  readonly onLook: (moment: Moment | null) => void;
}

export function GamePanel({ live, state, channel, game, then, onLook }: Props) {
  const played = game.moves.length;
  const ply = then?.ply ?? played;
  const position = useMemo(() => positionAfter(game.moves.slice(0, ply)), [game.moves, ply]);
  const undone = useMemo(() => (then?.undone ? positionAfter(game.moves.slice(0, ply + 1)).history({ verbose: true }).at(-1) : undefined), [game.moves, ply, then?.undone]);
  const [resigning, setResigning] = useState(false);
  const startGame = useStartGame(live, state);
  const opponent = opponentOf(game, state.you);
  const playing = isPlayer(game, state.you);
  const turn = turnOf(game);
  const yours = turn === state.you;
  const move = (san: string): void => live.send({ type: 'move', channel, ply: played, move: san });
  const back = (): void => void (ply > 0 && onLook({ ply: ply - 1, undone: true }));
  const forward = (): void => void (then && onLook(ply + 1 < played ? { ply: ply + 1, undone: false } : null));

  useEffect(() => {
    const step = ({ key, target }: KeyboardEvent): void => {
      if ((target as Element).closest('input, textarea, [role=menu], dialog')) return;
      if (key === 'ArrowLeft') back();
      if (key === 'ArrowRight') forward();
    };
    document.addEventListener('keydown', step);
    return () => document.removeEventListener('keydown', step);
  });

  return (
    <section className="game" aria-label="Game">
      <Board position={position} flipped={game.black === state.you} past={then !== null} undone={undone} onMove={yours && then === null ? move : undefined} />
      <div className="status">
        {played > 0 && (
          <div className="steps">
            <IconButton icon="back" label="Back one move" disabled={ply === 0} onClick={back} />
            <IconButton icon="forward" label="Forward one move" disabled={then === null} onClick={forward} />
          </div>
        )}
        <p className="grow" role="status">
          {then ? momentOf(state, game, ply) : turn === null ? resultOf(state, game) : yours ? <span className="your-turn">Your turn</span> : `${nameFor(state, turn)} to move`}
          {then === null && turn !== null && position.inCheck() && ' Check'}
        </p>
        {then && <button type="button" className={yours ? 'small go-on your-move' : 'small go-on'} onClick={() => onLook(null)}>{yours ? 'Make your move' : 'Back to now'}</button>}
        {then === null && playing && !game.ended && <button type="button" className="small" onClick={() => setResigning(true)}>Resign</button>}
        {then === null && playing && game.ended && memberWith(state, opponent)?.name && <button type="button" className="small" onClick={() => startGame(opponent)}>Play again</button>}
      </div>
      {resigning && !game.ended && (
        <Dialog title="Resign this game?" onClose={() => setResigning(false)}>
          <p>{nameFor(state, opponent)} wins. The game and its chat stay here.</p>
          <button type="button" className="danger" onClick={() => live.send({ type: 'resign', channel })}>Resign</button>
        </Dialog>
      )}
    </section>
  );
}

function momentOf(state: GroupState, { white, black, moves }: Game, ply: number): string {
  if (ply === 0) return 'The start';
  const player = ply % 2 === 1 ? white : black;
  const name = memberWith(state, player)?.name;
  return `${player === state.you ? 'Your' : name ? `${name}'s` : 'Their'} ${moves[ply - 1]}`;
}

export function resultOf(state: GroupState, { ended }: Game): string {
  if (!ended) return '';
  return ended.winner === null ? `Draw ${HOW[ended.how]}` : `${nameFor(state, ended.winner)} won ${HOW[ended.how]}`;
}
