import { useMemo, useState } from 'react';
import type { Ending, Game } from '../shared/chess';
import { isPlayer, opponentOf, positionAfter, turnOf } from '../shared/chess';
import { Board } from './Board';
import { useStartGame } from './dialogs';
import type { LiveGroup } from './live';
import type { GroupState } from './state';
import { memberWith, nameFor } from './state';
import { Dialog } from './ui';

const HOW: Readonly<Record<Ending, string>> = {
  checkmate: 'by checkmate',
  resigned: 'by resignation',
  left: 'because the other player left',
  stalemate: 'by stalemate',
  repetition: 'by repetition',
  'fifty moves': 'after fifty quiet moves',
  'too few pieces': 'with too few pieces left',
};

const YOUR_TURN = <span className="your-turn">Your turn</span>;

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly channel: number;
  readonly game: Game;
  /** The moment you look back at, as how many moves had been played, or null for now. */
  readonly then: number | null;
  readonly onNow: () => void;
}

export function GamePanel({ live, state, channel, game, then, onNow }: Props) {
  const position = useMemo(() => positionAfter(game.moves.slice(0, then ?? undefined)), [game.moves, then]);
  const [resigning, setResigning] = useState(false);
  const startGame = useStartGame(live, state);
  const opponent = opponentOf(game, state.you);
  const playing = isPlayer(game, state.you);
  const turn = turnOf(game);
  const yours = turn === state.you;
  const move = (san: string): void => live.send({ type: 'move', channel, ply: game.moves.length, move: san });

  return (
    <section className="game" aria-label="Game">
      <Board position={position} flipped={game.black === state.you} past={then !== null} onMove={yours && then === null ? move : undefined} />
      <div className="status">
        <p className="grow" role="status">
          {then !== null ? momentOf(state, game, then) : turn === null ? resultOf(state, game) : yours ? YOUR_TURN : `${nameFor(state, turn)} to move`}
          {then === null && turn !== null && position.inCheck() && ' Check'}
        </p>
        {then !== null && yours && YOUR_TURN}
        {then !== null && <button type="button" className="small go-on" onClick={onNow}>Back to now</button>}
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
  if (ply === 0) return 'Before the first move';
  const player = ply % 2 === 1 ? white : black;
  const name = memberWith(state, player)?.name;
  return `After ${player === state.you ? 'your' : name ? `${name}'s` : 'their'} ${moves[ply - 1]}`;
}

export function resultOf(state: GroupState, { ended }: Game): string {
  if (!ended) return '';
  return ended.winner === null ? `Draw ${HOW[ended.how]}` : `${nameFor(state, ended.winner)} won ${HOW[ended.how]}`;
}
