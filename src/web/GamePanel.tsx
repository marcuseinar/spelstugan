import { Menu } from '@base-ui/react/menu';
import { useEffect, useRef, useState } from 'react';
import type { Game, Line } from '../shared/game';
import { canTry, GAMES, howItEnded, isPlayer, keenOf, nameOf, opponentsOf, partsIn, partsOf, playerOf, stillIn, turnOf, wordsFor } from '../shared/game';
import { aboutPick, Board, Controls, Edge, isTabletop, questionIn, useTips } from './Board';
import { Clocks, TimeIsUp, TimeLeft } from './Clock';
import { HowToDialog } from './HowTo';
import { hasSettings, SettingsDialog } from './SettingsDialog';
import { inSight } from './screen';
import { useSettings } from './settings';
import type { Idea } from './line';
import type { LiveGroup } from './live';
import { stepFrom } from './log';
import type { PointingProps } from './Pointing';
import { Pointing } from './Pointing';
import { useShow } from './show';
import { playLanding } from './sound';
import type { GroupState } from './state';
import { askingYou, memberWith, nameFor, roundAt } from './state';
import { go } from './route';
import { listOf } from '../shared/words';
import { Dialog, Icon, IconButton, useArrows } from './ui';

/** An earlier moment in a game, as how many moves had been played. */
export interface Moment {
  readonly ply: number;
  /** Which part of the last of them you look at, counted from 1. Left out for the whole move. */
  readonly part?: number | undefined;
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
  /** Moves you tried before, that can still be played. */
  readonly plan: Line | null;
  readonly onTry: (idea: Idea) => void;
}

/** A move that is on your board, but not made yet. After you took it back it stays a while, so that the piece can slide home. */
interface Tried {
  readonly move: string;
  readonly ply: number;
  readonly undone: boolean;
}

export function GamePanel({ live, state, channel, game, then, onLook, pointing, plan, onTry }: Props) {
  const played = game.moves.length;
  const ply = then?.ply ?? played;
  const [resigning, setResigning] = useState(false);
  const [learning, setLearning] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [tried, setTried] = useState<Tried | null>(null);
  const [pick, setPick] = useState<{ readonly what: string; readonly at: Moment | number | null } | null>(null);
  const { asks } = useSettings();
  const tips = useTips(game.kind);
  const opponents = opponentsOf(game, state.you);
  const left = stillIn(game).filter((id) => id !== state.you);
  const { givingUp } = GAMES[game.kind];
  const show = useShow(live.id, channel, game, then);
  const { beat } = show;
  // While something still happens on the board, nothing here gives away how it ends.
  const turn = beat && !then ? playerOf(game, beat.from) : turnOf(game);
  const sending = state.moving.find((moving) => moving.channel === channel);
  const slow = !then && sending?.slow === true;
  const yours = turn === state.you;
  const remark = turn === null || slow ? null : GAMES[game.kind].remark(game);
  const moment = game.ended ? null : (then ?? played); // What you pick belongs to it. Once the game is over you keep it, wherever you look.
  const move = (name: string): void => {
    if (sending) return;
    live.move({ channel, move: name, ply: played, thrown: game.dice !== undefined });
  };
  useEffect(() => {
    if (!sending) setPick(null); // It was for the move that is there now.
  }, [!sending]);
  const step = (by: -1 | 1): void => {
    const next = stepFrom({ ply, part: then?.part ?? partsIn(game, ply) }, by, (many) => partsIn(game, many));
    const isNow = next.ply === played && next.part === partsIn(game, played);
    onLook(isNow ? null : { ply: next.ply, part: next.part || undefined, undone: by === -1 });
  };
  const back = (): void => void (ply > 0 && step(-1));
  const forward = (): void => void (then && step(1));

  // A move that your board shows before the server has it: one on its way, or one you are asked about. In other games only the server knows what comes of it.
  const early = sending && canTry(game) ? { move: sending.move, undone: false } : yours && tried?.ply === played ? tried : null;
  const seen = early && !early.undone ? played + 1 : played;

  // Only a game that goes on makes a sound: not looking back in it, and not the boards that show how to play.
  const heard = useRef(seen);
  useEffect(() => {
    if (seen > heard.current && !then) void playLanding(game);
    heard.current = seen;
  }, [seen]);

  useArrows(back, forward);

  const canMove = yours && !then && !beat;
  const trying = then ? null : early;
  const isAhead = !then && seen > played;
  const asked = canMove && !slow && tried?.ply === played && !tried.undone ? tried : null;
  const tryOut = (name: string): void => {
    if (!asks || !questionIn(game, name)) return move(name);
    setTried({ move: name, ply: played, undone: false });
  };
  const tryMoves = (...moves: string[]): void => {
    if (moves.length > 0) void playLanding(game);
    onTry({ ply, moves, at: moves.length, by: null });
  };
  const tries = canTry(game) && !canMove && !isAhead && !beat; // On your turn a move is a real one, and then you find this in the menu.
  const board = {
    game: trying ? { ...game, moves: [...game.moves, trying.move] } : game,
    state,
    ply: isAhead ? seen : show.at.ply,
    part: then?.part,
    past: then !== null,
    undone: trying?.undone ?? then?.undone ?? false,
    beat,
    onSkip: show.skip,
    onMove: tries ? tryMoves : canMove && !isAhead ? tryOut : undefined,
    sending: sending !== undefined,
    onOther: tries ? () => tryMoves() : undefined,
    picked: pick?.at === moment ? pick.what : null,
    onPick: (what: string | null) => setPick(what === null ? null : { what, at: moment }),
    tips,
  };
  const about = !slow && aboutPick(board);
  const plays = isPlayer(game, state.you) && game.next === undefined && opponents.every((id) => memberWith(state, id)?.name);
  const keen = keenOf(game);
  const isOver = then === null && !beat && game.ended !== null;
  const toDo = tips && canMove && !slow && GAMES[game.kind].toDo?.(game);
  const onTop = isTabletop(game.kind);
  // Workaround: a click goes to what is under your finger in the end, and that can have come there after you put it down. World.tsx and
  // Village.tsx each have an answer of their own to that. Better: Pointing.tsx, which follows every finger on a board, tells them all where it tapped.
  const began = useRef<boolean | null>(null); // Whether your finger went down on the map. A screen reader clicks without one.
  const steps = played > 0 && (
    <div className="steps">
      <IconButton icon="back" label="Back one move" disabled={ply === 0} onClick={back} />
      <IconButton icon="forward" label="Forward one move" disabled={then === null} onClick={forward} />
    </div>
  );
  return (
    <section
      className={onTop ? `game tabletop${isOver ? ' over' : ''}` : 'game'}
      aria-label="Game"
      onPointerDownCapture={({ target }) => void (began.current = isOnMap(target))}
      onClickCapture={(event) => {
        if (event.detail > 0 && began.current === !isOnMap(event.target)) event.stopPropagation();
        began.current = null;
      }}
    >
      <Pointing state={state} game={game} {...pointing}>
        <Board {...board} />
      </Pointing>
      <Edge {...board} />
      {asked ? (
        <div className="status">
          <p className="grow" role="status">{questionIn(game, asked.move)}</p>
          <button type="button" className="small" disabled={board.sending} onClick={() => setTried({ ...asked, undone: true })}>Undo</button>
          <button type="button" className="small go-on your-move" disabled={board.sending} onClick={() => move(asked.move)}>Make the move</button>
        </div>
      ) : about ? (
        <div className="status">{onTop && steps}{about}</div>
      ) : (
        <div className="status">
          {steps}
          <p className="grow" role="status">
            {then ? momentOf(state, game, ply, then.part) : slow ? 'Sending your move' : show.behind ? 'While you were away' : beat?.says ?? (turn === null ? resultOf(state, game) : yours ? <span className="your-turn">Your turn</span> : `${nameFor(state, turn)} to move`)}
            {then === null && remark !== null && `${yours ? '' : ' ·'} ${remark}`}
            {toDo && <span className="quiet">{toDo}</span>}
            {isOver && plays && keen.length > 0 && <span className="quiet">{keen.includes(state.you) ? `Rematch? Waiting for ${listOf(opponents.filter((id) => !keen.includes(id)).map((id) => nameFor(state, id)))}` : rematchAskedBy(state, game)}</span>}
            {then === null && !beat && !slow && <TimeLeft state={state} game={game} />}
          </p>
          {show.behind && <button type="button" className="small go-on" onClick={show.skip}>Skip</button>}
          {then && <button type="button" className={yours && !sending ? 'small go-on your-move' : 'small go-on'} onClick={() => onLook(null)}>{yours && !sending ? 'Make your move' : 'Back to now'}</button>}
          {isOver && plays && !keen.includes(state.you) && <button type="button" className={keen.length > 0 ? 'small go-on' : 'small'} onClick={() => live.send({ type: 'rematch', channel })}>Rematch</button>}
          {isOver && state.channels.some(({ id }) => id === game.next) && <button type="button" className="small" onClick={() => go(`/g/${live.id}/${game.next}`)}>To the rematch</button>}
          {then === null && !beat && plan && <button type="button" className="small" onClick={() => onTry({ ...plan, at: 0, by: null })}>Your plan</button>}
          {then === null && !show.behind && <GameMenu onTry={canTry(game) && !isAhead ? () => tryMoves() : null} auto={plays ? (game.auto ?? []).includes(state.you) : null} onAuto={(on) => live.send({ type: 'auto-rematch', channel, on })} givingUp={stillIn(game).includes(state.you) && !game.ended ? givingUp : null} onLearn={() => setLearning(true)} onChoose={hasSettings(game.kind) ? () => setChoosing(true) : null} onGiveUp={() => setResigning(true)} />}
        </div>
      )}
      <Clocks state={state} game={game} />
      <TimeIsUp live={live} state={state} game={game} channel={channel} />
      <Controls {...board} />
      {choosing && <SettingsDialog state={state} game={game} onClose={() => setChoosing(false)} />}
      {learning && <HowToDialog state={state} game={game} onClose={() => setLearning(false)} />}
      {resigning && !game.ended && (
        <Dialog title={`${givingUp} this game?`} onClose={() => setResigning(false)}>
          <p>{left.length > 1 ? 'The others play on without you.' : `${nameFor(state, left[0]!)} wins.`} The game and its chat stay here.</p>
          <button
            type="button"
            className="danger"
            onClick={() => {
              live.send({ type: 'resign', channel, round: roundAt(game) });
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

const isOnMap = (target: EventTarget): boolean => (target as Element).closest('.map') !== null;

/** What you seldom need in a game. */
function GameMenu({ onTry, auto, onAuto, givingUp, onLearn, onChoose, onGiveUp }: { onTry: (() => void) | null; auto: boolean | null; onAuto: (on: boolean) => void; givingUp: string | null; onLearn: () => void; onChoose: (() => void) | null; onGiveUp: () => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="icon-button" aria-label="More"><Icon of="more" /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Backdrop className="menu-backdrop" />
        <Menu.Positioner className="menu-place" positionMethod="fixed" align="end" sideOffset={4} collisionPadding={12} collisionBoundary={inSight()}>
          <Menu.Popup className="menu short">
            {onTry && <Menu.Item className="choice" onClick={onTry}><Icon of="branch" />Try moves</Menu.Item>}
            <Menu.Item className="choice" onClick={onLearn}><Icon of="rules" />How to play</Menu.Item>
            {onChoose && <Menu.Item className="choice" onClick={onChoose}><Icon of="settings" />Settings</Menu.Item>}
            {auto !== null && <Menu.CheckboxItem className="choice" checked={auto} onCheckedChange={onAuto}><Icon of="again" /><span className="grow">Auto rematch</span><Menu.CheckboxItemIndicator className="ticked"><Icon of="check" /></Menu.CheckboxItemIndicator></Menu.CheckboxItem>}
            {givingUp !== null && <Menu.Item className="choice bad" onClick={onGiveUp}><Icon of="leave" />{givingUp}</Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** The last move at a moment, or the last part of it: "Bo's Nf3", or "Bo fell" when it has no name of its own. */
export function momentOf(state: GroupState, game: Game, ply: number, part?: number): string {
  if (ply === 0) return 'The start';
  const player = playerOf(game, ply - 1);
  const name = memberWith(state, player)?.name;
  if (!hasName(game, ply)) return `${nameFor(state, player)} ${part === undefined ? wordsFor(game, ply - 1) : listOf(partsOf(game, ply - 1)[part - 1]!.words)}`;
  return `${player === state.you ? 'Your' : name ? `${name}'s` : 'Their'} ${nameOf(game, ply - 1)}`;
}

/** What a comment is about: "On Nf3", or "After Bo fell". */
export const commentOn = (state: GroupState, game: Game, ply: number): string => `${hasName(game, ply) ? 'On' : 'After'} ${whatHappened(state, game, ply)}`;

/** What friends point at when that isn't the board you see: "the board after Nf3". */
export const earlierBoard = (state: GroupState, game: Game, ply: number): string => (ply === 0 ? 'the start' : `the board after ${whatHappened(state, game, ply)}`);

/** "Nf3", or "Bo fell". */
export function whatHappened(state: GroupState, game: Game, ply: number): string {
  if (hasName(game, ply)) return nameOf(game, ply - 1);
  const player = playerOf(game, ply - 1);
  return `${player === state.you ? 'you' : nameFor(state, player)} ${wordsFor(game, ply - 1)}`;
}

/** Whether its name is all there is to say about a move: "played Nf3", but not "fell" or "took a red card". */
const hasName = (game: Game, ply: number): boolean => wordsFor(game, ply - 1).split(' ').slice(1).join(' ') === nameOf(game, ply - 1);

/** "Bo wants a rematch", or null when nobody waits for you to say yes. */
export function rematchAskedBy(state: GroupState, game: Game): string | null {
  const asking = askingYou(state, game);
  return asking.length === 0 ? null : `${listOf(asking.map((id) => nameFor(state, id)))} ${asking.length === 1 ? 'wants' : 'want'} a rematch`;
}

export function resultOf(state: GroupState, game: Game): string {
  const { ended } = game;
  if (!ended) return '';
  return `${ended.winner === null ? 'Draw' : `${nameFor(state, ended.winner)} won`} ${howItEnded(game, ended)}`;
}
