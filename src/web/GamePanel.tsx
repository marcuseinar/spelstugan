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

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly channel: number;
  readonly game: Game;
}

export function GamePanel({ live, state, channel, game }: Props) {
  const position = useMemo(() => positionAfter(game.moves), [game.moves]);
  const [resigning, setResigning] = useState(false);
  const startGame = useStartGame(live, state);
  const opponent = opponentOf(game, state.you);
  const playing = isPlayer(game, state.you);
  const turn = turnOf(game);
  const yours = turn === state.you;
  const move = (san: string): void => live.send({ type: 'move', channel, ply: game.moves.length, move: san });

  return (
    <section className="game" aria-label="Game">
      <Board position={position} flipped={game.black === state.you} onMove={yours ? move : undefined} />
      <div className="status">
        <p className="grow" role="status">
          {turn === null ? resultOf(state, game) : yours ? <span className="your-turn">Your turn</span> : `${nameFor(state, turn)} to move`}
          {turn !== null && position.inCheck() && ' Check'}
        </p>
        {playing && !game.ended && <button type="button" className="small" onClick={() => setResigning(true)}>Resign</button>}
        {playing && game.ended && memberWith(state, opponent)?.name && <button type="button" className="small" onClick={() => startGame(opponent)}>Play again</button>}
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

export function resultOf(state: GroupState, { ended }: Game): string {
  if (!ended) return '';
  return ended.winner === null ? `Draw ${HOW[ended.how]}` : `${nameFor(state, ended.winner)} won ${HOW[ended.how]}`;
}
