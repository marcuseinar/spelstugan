import { useEffect, useState } from 'react';
import type { Game } from '../shared/game';
import { howItEnded, isPlayer, opponentsOf, playerOf, turnOf, warningIn } from '../shared/game';
import { listOf } from '../shared/words';
import { Board } from './Board';
import { useStartGame } from './dialogs';
import type { LiveGroup } from './live';
import type { PointingProps } from './Pointing';
import { Pointing } from './Pointing';
import type { GroupState } from './state';
import { memberWith, nameFor } from './state';
import { Dialog, IconButton } from './ui';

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
  readonly pointing: PointingProps;
}

export function GamePanel({ live, state, channel, game, then, onLook, pointing }: Props) {
  const played = game.moves.length;
  const ply = then?.ply ?? played;
  const [resigning, setResigning] = useState(false);
  const startGame = useStartGame(live, state);
  const opponents = opponentsOf(game, state.you);
  const playing = isPlayer(game, state.you);
  const turn = turnOf(game);
  const yours = turn === state.you;
  const warning = turn === null ? null : warningIn(game);
  const move = (name: string): void => live.send({ type: 'move', channel, ply: played, move: name });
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
      <Pointing state={state} {...pointing}>
        <Board game={game} you={state.you} ply={ply} past={then !== null} undone={then?.undone ?? false} onMove={yours && then === null ? move : undefined} />
      </Pointing>
      <div className="status">
        {played > 0 && (
          <div className="steps">
            <IconButton icon="back" label="Back one move" disabled={ply === 0} onClick={back} />
            <IconButton icon="forward" label="Forward one move" disabled={then === null} onClick={forward} />
          </div>
        )}
        <p className="grow" role="status">
          {then ? momentOf(state, game, ply) : turn === null ? resultOf(state, game) : yours ? <span className="your-turn">Your turn</span> : `${nameFor(state, turn)} to move`}
          {then === null && warning !== null && ` ${warning}`}
        </p>
        {then && <button type="button" className={yours ? 'small go-on your-move' : 'small go-on'} onClick={() => onLook(null)}>{yours ? 'Make your move' : 'Back to now'}</button>}
        {then === null && playing && !game.ended && <button type="button" className="small" onClick={() => setResigning(true)}>Resign</button>}
        {then === null && playing && game.ended && opponents.every((id) => memberWith(state, id)?.name) && <button type="button" className="small" onClick={() => startGame(opponents[0]!)}>Play again</button>}
      </div>
      {resigning && !game.ended && (
        <Dialog title="Resign this game?" onClose={() => setResigning(false)}>
          <p>{listOf(opponents.map((id) => nameFor(state, id)))} wins. The game and its chat stay here.</p>
          <button type="button" className="danger" onClick={() => live.send({ type: 'resign', channel })}>Resign</button>
        </Dialog>
      )}
    </section>
  );
}

function momentOf(state: GroupState, game: Game, ply: number): string {
  if (ply === 0) return 'The start';
  const player = playerOf(game, ply - 1);
  const name = memberWith(state, player)?.name;
  return `${player === state.you ? 'Your' : name ? `${name}'s` : 'Their'} ${game.moves[ply - 1]}`;
}

export function resultOf(state: GroupState, game: Game): string {
  const { ended } = game;
  if (!ended) return '';
  return `${ended.winner === null ? 'Draw' : `${nameFor(state, ended.winner)} won`} ${howItEnded(game, ended)}`;
}
