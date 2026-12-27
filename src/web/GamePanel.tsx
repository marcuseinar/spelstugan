import { Menu } from '@base-ui/react/menu';
import { useEffect, useRef, useState } from 'react';
import type { Game } from '../shared/game';
import { GAMES, howItEnded, isPlayer, nameOf, opponentsOf, playerOf, stillIn, turnOf, wordsFor } from '../shared/game';
import { Board, Controls, Edge } from './Board';
import { useStartGame } from './dialogs';
import { HowToDialog } from './HowTo';
import type { LiveGroup } from './live';
import type { PointingProps } from './Pointing';
import { Pointing } from './Pointing';
import { useShow } from './show';
import { playLanding } from './sound';
import type { GroupState } from './state';
import { memberWith, nameFor } from './state';
import { Dialog, Icon, IconButton } from './ui';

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
  const [learning, setLearning] = useState(false);
  const startGame = useStartGame(live, state);
  const opponents = opponentsOf(game, state.you);
  const left = stillIn(game).filter((id) => id !== state.you);
  const { givingUp } = GAMES[game.kind];
  const show = useShow(live.id, channel, game, then);
  const { beat } = show;
  // While something still happens on the board, nothing here gives away how it ends.
  const turn = beat && !then ? playerOf(game, beat.from) : turnOf(game);
  const yours = turn === state.you;
  const remark = turn === null ? null : GAMES[game.kind].remark(game);
  const move = (name: string): void => live.send({ type: 'move', channel, ply: played, move: name });
  const back = (): void => void (ply > 0 && onLook({ ply: ply - 1, undone: true }));
  const forward = (): void => void (then && onLook(ply + 1 < played ? { ply: ply + 1, undone: false } : null));

  // Only a game that goes on makes a sound: not looking back in it, and not the boards that show how to play.
  const heard = useRef(played);
  useEffect(() => {
    if (game.kind === 'chess' && played > heard.current && !then) void playLanding();
    heard.current = played;
  }, [played]);

  useEffect(() => {
    const step = ({ key, target }: KeyboardEvent): void => {
      if ((target as Element).closest('input, textarea, [role=menu], dialog')) return;
      if (key === 'ArrowLeft') back();
      if (key === 'ArrowRight') forward();
    };
    document.addEventListener('keydown', step);
    return () => document.removeEventListener('keydown', step);
  });

  const board = { game, state, ply: show.at.ply, past: then !== null, undone: then?.undone ?? false, beat, onSkip: show.skip, onMove: yours && !then && !beat ? move : undefined };
  return (
    <section className="game" aria-label="Game">
      <Pointing state={state} game={game} {...pointing}>
        <Board {...board} />
      </Pointing>
      <Edge {...board} />
      <div className="status">
        {played > 0 && (
          <div className="steps">
            <IconButton icon="back" label="Back one move" disabled={ply === 0} onClick={back} />
            <IconButton icon="forward" label="Forward one move" disabled={then === null} onClick={forward} />
          </div>
        )}
        <p className="grow" role="status">
          {then ? momentOf(state, game, ply) : show.behind ? 'While you were away' : beat?.says ?? (turn === null ? resultOf(state, game) : yours ? <span className="your-turn">Your turn</span> : `${nameFor(state, turn)} to move`)}
          {then === null && remark !== null && ` ${remark}`}
        </p>
        {show.behind && <button type="button" className="small go-on" onClick={show.skip}>Skip</button>}
        {then && <button type="button" className={yours ? 'small go-on your-move' : 'small go-on'} onClick={() => onLook(null)}>{yours ? 'Make your move' : 'Back to now'}</button>}
        {then === null && !beat && isPlayer(game, state.you) && game.ended && opponents.every((id) => memberWith(state, id)?.name) && <button type="button" className="small" onClick={() => startGame(game.kind, opponents)}>Play again</button>}
        {then === null && !show.behind && <GameMenu givingUp={stillIn(game).includes(state.you) && !game.ended ? givingUp : null} onLearn={() => setLearning(true)} onGiveUp={() => setResigning(true)} />}
      </div>
      <Controls {...board} />
      {learning && <HowToDialog state={state} game={game} onClose={() => setLearning(false)} />}
      {resigning && !game.ended && (
        <Dialog title={`${givingUp} this game?`} onClose={() => setResigning(false)}>
          <p>{left.length > 1 ? 'The others play on without you.' : `${nameFor(state, left[0]!)} wins.`} The game and its chat stay here.</p>
          <button
            type="button"
            className="danger"
            onClick={() => {
              live.send({ type: 'resign', channel });
              setResigning(false);
            }}
          >
            {givingUp}
          </button>
        </Dialog>
      )}
    </section>
  );
}

/** What you seldom need in a game. */
function GameMenu({ givingUp, onLearn, onGiveUp }: { givingUp: string | null; onLearn: () => void; onGiveUp: () => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="icon-button" aria-label="More"><Icon of="more" /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Backdrop className="menu-backdrop" />
        <Menu.Positioner className="menu-place" positionMethod="fixed" align="end" sideOffset={4} collisionPadding={12}>
          <Menu.Popup className="menu short">
            <Menu.Item className="choice" onClick={onLearn}><Icon of="rules" />How to play</Menu.Item>
            {givingUp !== null && <Menu.Item className="choice bad" onClick={onGiveUp}><Icon of="leave" />{givingUp}</Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** The last move at a moment: "Bo's Nf3", or "Bo fell" when what happened has no name of its own. */
export function momentOf(state: GroupState, game: Game, ply: number): string {
  if (ply === 0) return 'The start';
  const player = playerOf(game, ply - 1);
  const name = memberWith(state, player)?.name;
  if (hasNoName(game, ply)) return `${nameFor(state, player)} ${wordsFor(game, ply - 1)}`;
  return `${player === state.you ? 'Your' : name ? `${name}'s` : 'Their'} ${nameOf(game, ply - 1)}`;
}

/** What a comment is about: "On Nf3", or "After Bo fell". */
export const commentOn = (state: GroupState, game: Game, ply: number): string => `${hasNoName(game, ply) ? 'After' : 'On'} ${whatHappened(state, game, ply)}`;

/** What friends point at when that isn't the board you see: "the board after Nf3". */
export const earlierBoard = (state: GroupState, game: Game, ply: number): string => (ply === 0 ? 'the start' : `the board after ${whatHappened(state, game, ply)}`);

function whatHappened(state: GroupState, game: Game, ply: number): string {
  if (!hasNoName(game, ply)) return nameOf(game, ply - 1);
  const player = playerOf(game, ply - 1);
  return `${player === state.you ? 'you' : nameFor(state, player)} ${wordsFor(game, ply - 1)}`;
}

const hasNoName = (game: Game, ply: number): boolean => nameOf(game, ply - 1) === wordsFor(game, ply - 1);

export function resultOf(state: GroupState, game: Game): string {
  const { ended } = game;
  if (!ended) return '';
  return `${ended.winner === null ? 'Draw' : `${nameFor(state, ended.winner)} won`} ${howItEnded(game, ended)}`;
}
