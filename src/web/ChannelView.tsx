import type { MouseEvent, ReactNode, RefObject } from 'react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Game, Line } from '../shared/game';
import { GAMES, isPlayer, opponentsOf, partsIn, partsOf, playerOf, roundOf } from '../shared/game';
import type { Channel, Message, Quote, Reaction } from '../shared/protocol';
import { LIMITS } from '../shared/protocol';
import { listOf, oneLine } from '../shared/words';
import { Face } from './art';
import { colorIn, isTabletop } from './Board';
import { Divider } from './Divider';
import type { Moment } from './GamePanel';
import { commentOn, GamePanel, momentOf as nameMoment, resultOf, whatHappened } from './GamePanel';
import { isNewTo, NewToIt } from './HowTo';
import type { Draft } from './kept';
import { keepDraft, keepKnown, keepPlan, knowsRules, recallDraft, recallPlan } from './kept';
import type { Idea } from './line';
import { numbered, restOf } from './line';
import type { LiveGroup } from './live';
import { endedBefore, movesBetween } from './log';
import { MenuButton, MessageMenu } from './MessageMenu';
import type { View } from './Moves';
import { MoveLine, MoveList, useView, ViewSwitch } from './Moves';
import type { About } from './Pointing';
import { marksOn, PointsElsewhere, useMarked, useShowing } from './Pointing';
import { TellOffer } from './TellMe';
import { LineCard, Trying } from './Trying';
import { go, goBack } from './route';
import { NoBoard, Safely } from './Safely';
import type { GroupState } from './state';
import { isApart, memberWith, momentOf, nameFor, othersHere, roundAt, titleOf, writingIn } from './state';
import { Icon, IconButton } from './ui';
import { dayOf, LINK, timeOf } from './words';

const SAME_BREATH = 5 * 60_000;
const TELL_TYPING_EVERY = 3_000;
const NO_KEYBOARD = matchMedia('(pointer: coarse)');

function useVisible(): boolean {
  return useSyncExternalStore(
    (changed) => {
      document.addEventListener('visibilitychange', changed);
      return () => document.removeEventListener('visibilitychange', changed);
    },
    () => document.visibilityState === 'visible',
  );
}

/** Marks a channel as read while you look at its messages. Returns the last message you had read when you began to look. */
function useReading(live: LiveGroup, showing: boolean, { id, read, unread }: Channel): [number | null, () => void] {
  const looking = useVisible() && showing;
  const began = useRef(false);
  const [line, setLine] = useState<number | null>(looking && unread > 0 ? read : null);
  useEffect(() => {
    if (looking && !began.current) setLine(unread > 0 ? read : null);
    began.current = looking;
    if (looking && unread > 0) live.send({ type: 'read', channel: id });
  }, [live, looking, id, unread]);
  return [line, () => setLine(null)];
}

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly channel: Channel;
  /** Where the back button leads, when there is one. */
  readonly back: string | null;
}

export function ChannelView({ live, state, channel, back }: Props) {
  const title = titleOf(state, channel);
  const { game } = channel;
  const round = roundAt(game);
  const [then, setThen] = useState<Moment | null>(null);
  const shown = then?.ply ?? game?.moves.length ?? 0;
  /** What your next message is about. It stays the same when another move is played while you write. Null means the latest move. */
  const [about, setAbout] = useState(() => recallDraft(live.id, channel.id, round).about);
  /** You switched that off, so your message goes with the latest move after all. */
  const [loose, setLoose] = useState(false);
  const attach = (next: About | null): void => {
    setAbout(next);
    setLoose(false);
  };
  const [marked, isWanted, showMarkOf] = useMarked(state, channel, shown);
  const [view, setView] = useView();
  /** The moves you try, or a friend's that you look at. They take the board's place. */
  const [idea, setIdea] = useState<Idea | null>(null);
  const [plan, setPlan] = useState(() => recallPlan(live.id, channel.id, round));
  const [playing, setPlaying] = useState(round);
  if (playing !== round) { // A rematch has begun on this board. What you were writing stays.
    setPlaying(round);
    setThen(null);
    setIdea(null);
    setPlan(null);
    attach(null);
  }
  const composer = useRef<HTMLTextAreaElement>(null);
  useShowing(live, channel.id, about, state.online);
  const look = (moment: Moment | null, message: number | null = null): void => {
    setIdea(null);
    setThen(moment);
    const ply = moment ? moment.ply : (game?.moves.length ?? 0);
    if (moment?.ply !== then?.ply) attach(ply ? { ply, spot: null } : null); // The start isn't a move.
    showMarkOf(message);
  };
  const tryOut = (next: Idea | null): void => {
    if (!next || !game) return look(null);
    setIdea(next);
    setThen(next.ply < game.moves.length ? { ply: next.ply, undone: false } : null);
    attach(null);
    showMarkOf(null);
    if (next.by !== null || next.moves === plan?.moves || !restOf(game, next)) return;
    setPlan(next);
    keepPlan(live.id, channel.id, round, next);
  };
  const unmarked = about?.ply ? { ...about, spot: null } : null;
  const pointing = {
    marks: marksOn(state, channel.id, shown, about, marked, isWanted),
    onTouch: () => showMarkOf(null),
    onPoint: (spot: string | null) => attach(spot === null ? unmarked : { ply: shown, spot }),
  };
  return (
    <main className="channel">
      <header>
        {back !== null && <IconButton icon="back" label="Back" onClick={() => goBack(back)} />}
        <h1>{!game && <span className="sign" aria-hidden="true">#</span>}{title}</h1>
        {game && <ViewSwitch view={view} onView={setView} unseen={view === 'moves' && channel.unread > 0} />}
        <Here state={state} game={game} />
      </header>
      <div className="table">
        {game && (
          <Safely
            on={idea ?? then ?? game}
            what={`A board in ${GAMES[game.kind]?.title} couldn't be shown`}
            instead={(failure, again) => (
              <NoBoard
                failure={failure}
                onAgain={() => {
                  look(null); // It may be only that moment.
                  again();
                }}
              />
            )}
          >
            {idea ? (
              <Trying
                state={state}
                game={game}
                idea={idea}
                onTry={tryOut}
                onShow={() => {
                  composer.current?.focus(); // Within the tap, or an iPhone won't open its keyboard.
                  setIdea({ ...idea, shared: true, plays: false });
                }}
              />
            ) : (
              <GamePanel key={round} live={live} state={state} channel={channel.id} game={game} then={then} onLook={look} pointing={pointing} plan={restOf(game, plan)} onTry={tryOut} />
            )}
          </Safely>
        )}
        {game && <Divider kind={game.kind} />}
        <Talk live={live} state={state} channel={channel} title={title} then={then} shown={shown} marked={isWanted || !game || !isTabletop(game.kind) ? marked : undefined /* On a tabletop it can be out of sight, and then a tap goes there. */} onLook={look} about={about} loose={loose} unmarked={unmarked} onAbout={attach} onLoose={setLoose} view={game ? view : 'chat'} onView={setView} composer={composer} idea={idea} onTry={tryOut} />
      </div>
    </main>
  );
}

const MOST_FACES = 4;

const PlayerFace = ({ state, game, member }: { state: GroupState; game: Game; member: number }) => <Face member={memberWith(state, member)} size="tiny" color={colorIn(game, member)} />;

/** Who else is around right now, at a glance. In a game only the players, to leave room. */
function Here({ state, game }: { state: GroupState; game: Game | null }) {
  const others = othersHere(state).filter(({ id }) => !game || isPlayer(game, id));
  if (others.length === 0 || (game && game.players.length > 2)) return null; // A longer title needs the room, and those boards show it.
  return (
    <span className="here" role="img" aria-label={`Here now: ${listOf(others.map(({ id }) => nameFor(state, id)))}`}>
      {others.slice(0, MOST_FACES).map((member) => <Face key={member.id} member={member} look="lit" size="small" />)}
    </span>
  );
}

const FAR_UP = 240;

interface TalkProps {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly channel: Channel;
  readonly title: string;
  readonly then: Moment | null;
  /** How many moves had been played at the moment on the board. */
  readonly shown: number;
  /** The message whose mark is on the board. */
  readonly marked: Message | undefined;
  readonly onLook: (moment: Moment | null, message?: number) => void;
  readonly about: About | null;
  /** The same without its mark, which goes with one message only. */
  readonly unmarked: About | null;
  readonly onAbout: (about: About | null) => void;
  /** Whether your message goes with the latest move instead. */
  readonly loose: boolean;
  readonly onLoose: (loose: boolean) => void;
  readonly view: View;
  readonly onView: (view: View) => void;
  readonly composer: RefObject<HTMLTextAreaElement | null>;
  readonly idea: Idea | null;
  readonly onTry: (idea: Idea | null) => void;
}

function Talk({ live, state, channel, title, then, shown, marked, onLook, about, loose, unmarked, onAbout, onLoose, view, onView, composer, idea, onTry }: TalkProps) {
  const { connected } = state;
  const { game } = channel;
  const played = game?.moves.length ?? 0;
  const meant = loose ? null : about;
  /** Not simply about the latest move. Then you see so, and can choose. */
  const choosing = about !== null && (about.spot !== null || about.ply < played);
  const scroller = useRef<HTMLDivElement>(null);
  const closesKeyboard = useRef(false);
  const [answering, setAnswering] = useState(() => recallDraft(live.id, channel.id).replyTo);
  const [farUp, setFarUp] = useState(false);
  const [knows, setKnows] = useState(() => game !== null && knowsRules(game.kind));
  const [line, clearLine] = useReading(live, connected && view !== 'moves', channel);
  const thread = state.threads[channel.id];
  const messages = thread?.messages ?? [];
  const pending = state.pending.filter((message) => message.channel === channel.id);
  const writing = writingIn(state, channel.id);
  const shared = idea?.shared ? idea : null;
  const firstNew = line === null ? undefined : messages.find(({ id, member }) => id > line && member !== state.you)?.id;

  useEffect(() => {
    if (connected && !thread) live.send({ type: 'history', channel: channel.id });
  }, [live, connected, channel.id, thread === undefined]);

  const toLatest = (behavior: ScrollBehavior): void => scroller.current?.scrollTo({ top: 0, behavior });
  /** Starts you off where you stopped reading, when that is further up than fits. */
  const showLine = useCallback((row: HTMLElement | null) => {
    const top = row?.closest('.scroller')?.getBoundingClientRect().top ?? 0;
    if (row && row.getBoundingClientRect().top < top) row.scrollIntoView({ block: 'start' });
  }, []);
  const say = (text: string): void => {
    live.say({ channel: channel.id, text, nonce: crypto.randomUUID(), replyTo: answering, about: (shared ?? meant)?.ply ?? null, spot: meant?.spot ?? null, line: shared?.moves ?? null });
    setAnswering(null);
    if (shared) onTry(null);
    else if (!then) onAbout(null);
    else if (about?.spot) onAbout(unmarked);
    if (view === 'moves' && !(choosing && meant?.ply)) onView('chat'); // Where you can see it. A comment shows beside its move.
    clearLine();
    toLatest('instant');
  };

  // While you step through the moves, the chat or the list follows along.
  useEffect(() => {
    if (view === 'moves' && !then) {
      toLatest('smooth');
      return;
    }
    const rows = [...(scroller.current?.querySelectorAll('.chosen') ?? [])];
    const { top = 0, bottom = 0 } = scroller.current?.getBoundingClientRect() ?? {};
    const inView = rows.some((row) => row.getBoundingClientRect().top >= top && row.getBoundingClientRect().bottom <= bottom);
    if (!inView) rows[0]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [then?.ply, then?.part, view]);
  useEffect(() => setFarUp((scroller.current?.scrollTop ?? 0) < -FAR_UP), [view]);

  /** From the first letter on, your message belongs to the board you see then. */
  const write = (text: string): void => {
    if (text.trim() === '') {
      if (!then && !about?.spot) onAbout(null);
    } else if (game && !idea && !about && shown > 0) onAbout({ ply: shown, spot: null });
  };

  // You pointed without a word, and then someone played: that was all you wanted to show.
  useEffect(() => {
    if (about && !then && composer.current?.value === '') onAbout(null);
  }, [game?.moves.length]);

  const toMove = (ply: number, part?: number): void => onLook(game && (ply < played || (part ?? Infinity) < partsIn(game, ply)) ? { ply, part, undone: false } : null);
  const moves = {
    played,
    partsOf: (move: number) => (game ? partsOf(game, move) : []),
    roundOf: (move: number) => (game ? roundOf(game, move) : 0),
    markOf: game && GAMES[game.kind].turnIsRound ? (move: number) => <PlayerFace state={state} game={game} member={playerOf(game, move)} /> : undefined,
    shown,
    part: then?.part,
    onMove: toMove,
  };
  // The games this table played before, where they ended.
  const ended = state.channels.flatMap(({ id, game: past }) => (past?.next === channel.id && past.at !== undefined ? [{ id, game: past, at: past.at }] : []));
  const ends = thread ? endedBefore(messages.map(({ at }) => at), thread.more, ended) : [];
  const endsAt = (gap: number): ReactNode => ends[gap]?.map(({ id, game: past }) => (
    <li key={`game ${id}`} className="was-played"><button type="button" className="small" onClick={() => go(`/g/${live.id}/${id}`)}><Icon of="rewind" />{resultOf(state, past)}</button></li>
  ));
  const lines = game && view === 'both' && thread ? movesBetween(messages.map(({ ply }) => ply ?? 0), thread.more, game.moves.length) : [];

  /** The move you look back at, once all of it has been done. */
  const lookedAt = game && then && (then.part ?? Infinity) >= partsIn(game, then.ply) ? then.ply : null;
  /** Takes the board to the moment a message is about, and shows its mark. A second tap leads back to now. */
  const look = ({ target }: MouseEvent, message: Message): void => {
    const ply = momentOf(message);
    if (!game || ply === null) return;
    const onLabel = (target as Element).closest('.when') !== null;
    const meantSomethingElse = (target as Element).closest('a, button') !== null || closesKeyboard.current || getSelection()?.isCollapsed === false;
    if (meantSomethingElse && !onLabel) return;
    const isShown = message.spot ? message.id === marked?.id : lookedAt === ply;
    if (isShown) onLook(null);
    else onLook(ply < game.moves.length ? { ply, undone: false } : null, message.spot ? message.id : undefined);
  };

  return (
    <div className="talk">
      {game && !knows && isNewTo(state, game) ? (
        <NewToIt
          state={state}
          game={game}
          onClose={() => {
            keepKnown(game.kind);
            setKnows(true);
          }}
        />
      ) : (
        <TellOffer live={live} state={state} channel={channel} />
      )}
      {game && <PointsElsewhere state={state} channel={channel.id} game={game} shown={idea ? null : shown} onLook={onLook} />}
      <div key={view === 'moves' ? 'moves' : 'chat'} className="scroller" ref={scroller} onScroll={({ currentTarget }) => setFarUp(currentTarget.scrollTop < -FAR_UP)}>
        {game && view === 'moves' ? (
          <MoveList
            {...moves}
            comments={commentsOn(messages)}
            onComments={(ply) => {
              toMove(ply);
              onView('chat');
            }}
          />
        ) : (
          <div className="thread">
            {thread?.more && (
              <button type="button" onClick={() => live.send({ type: 'history', channel: channel.id, before: messages[0]?.id })}>Earlier messages</button>
            )}
            {thread && messages.length + pending.length + ended.length === 0 && !(view === 'both' && game?.moves.length) && <p className="quiet empty">Nothing here yet. Say hello.</p>}
            <MessageMenu live={live} you={state.you} messages={messages} onReply={({ id, member, text }) => setAnswering({ id, member, text })} composer={composer}>
              {(chosen) => (
                <ol
                  role="log"
                  aria-label={`Messages in ${title}`}
                  onPointerDown={() => (closesKeyboard.current = NO_KEYBOARD.matches && document.activeElement === composer.current)}
                >
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const newDay = !previous || dayOf(previous.at) !== dayOf(message.at);
                    const isFirstNew = message.id === firstNew;
                    const follows = !newDay && !ends[index]?.length && !isFirstNew && !message.replyTo && !message.spot && previous.member === message.member && previous.ply === message.ply && momentOf(previous) === momentOf(message) && message.at - previous.at < SAME_BREATH;
                    return (
                      <MessageRow
                        key={message.id}
                        live={live}
                        state={state}
                        game={game}
                        message={message}
                        movesShown={view === 'both'}
                        follows={follows}
                        chosen={message.id === chosen || message.id === marked?.id || (lookedAt !== null && momentOf(message) === lookedAt)}
                        onTap={(event) => chosen === null && look(event, message)}
                        onTry={onTry}
                      >
                        {newDay && <li className="day"><h2>{dayOf(message.at)}</h2></li>}
                        {endsAt(index)}
                        {game && lines[index] && <MoveLine {...moves} stretch={lines[index]} />}
                        {isFirstNew && <li className="new" ref={showLine}><span>New</span></li>}
                      </MessageRow>
                    );
                  })}
                  {endsAt(messages.length)}
                  {pending.map((message) => (
                    <li key={message.nonce} className="message waiting-to-send">
                      <div className="body">
                        {message.replyTo && <Quoted state={state} quote={message.replyTo} />}
                        <p>{message.text}</p>
                        {message.refused === undefined ? (
                          <span className="quiet">Sending</span>
                        ) : (
                          <span className="problem">
                            {message.refused}{' '}
                            <button type="button" className="small" onClick={() => live.say(message)}>Try again</button>{' '}
                            <button type="button" className="small" onClick={() => live.apply({ type: 'discard', nonce: message.nonce })}>Remove</button>
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                  {game && lines.length > 0 && <MoveLine {...moves} stretch={lines.at(-1)!} />}
                </ol>
              )}
            </MessageMenu>
            {writing !== null && <p className="writing">{writing}<Dots /></p>}
          </div>
        )}
      </div>
      {farUp && (
        <div className="to-latest">
          <button type="button" aria-label="To the latest message" onClick={() => toLatest('smooth')}><Icon of="down" /></button>
        </div>
      )}
      {answering && (
        <div className="answering">
          <Quoted state={state} quote={answering} />
          <IconButton icon="close" label="Don't reply to this" onClick={() => setAnswering(null)} />
        </div>
      )}
      <Composer
        live={live}
        channel={channel.id}
        replyTo={answering}
        about={meant}
        round={roundAt(game)}
        name={shared && game ? (isPlayer(game, state.you) && !game.ended ? `${listOf(opponentsOf(game, state.you).map((id) => nameFor(state, id)))} will see it too` : 'What is your idea?') : choosing && !loose ? 'Write a comment' : game ? 'Say something' : `Message ${title}`}
        tag={game && (shared ? <LineTag game={game} line={shared} onRemove={() => onTry({ ...shared, shared: false })} /> : !idea && choosing && <AboutTag state={state} game={game} about={about} loose={loose} unmarked={unmarked} onAbout={onAbout} onLoose={onLoose} />)}
        input={composer}
        onSay={say}
        onWrite={write}
        onEscape={() => setAnswering(null)}
      />
    </div>
  );
}

function commentsOn(messages: readonly Message[]): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const message of messages) {
    const moment = momentOf(message);
    if (moment) counts.set(moment, (counts.get(moment) ?? 0) + 1);
  }
  return counts;
}

/** The move your message is about, when that isn't simply the latest. Switched off, it goes with the latest. Also shows the mark that goes with it. */
function AboutTag({ state, game, about, loose, unmarked, onAbout, onLoose }: Pick<TalkProps, 'state' | 'loose' | 'unmarked' | 'onAbout' | 'onLoose'> & { game: Game; about: About }) {
  const { ply, spot } = about;
  const label = spot ?? commentOn(state, game, ply);
  return (
    <button
      type="button"
      className="about"
      aria-pressed={!loose}
      aria-label={spot ? `Take the mark on ${spot} away` : `Comment: ${label}`}
      onMouseDown={keepKeyboard}
      onClick={() => (spot ? onAbout(unmarked) : onLoose(!loose))}
    >
      {spot && <Icon of="ring" />}<span>{label}</span>
    </button>
  );
}

/** The moves that go with your message. */
const LineTag = ({ game, line, onRemove }: { game: Game; line: Line; onRemove: () => void }) => (
  <button type="button" className="about" aria-pressed="true" aria-label="Don't show these moves" onMouseDown={keepKeyboard} onClick={onRemove}>
    <span>{numbered(game, line).map(({ name }) => name).join(' ')}</span><Icon of="close" />
  </button>
);

const Dots = () => <span className="dots" aria-hidden="true"><i /><i /><i /></span>;

function Quoted({ state, quote }: { state: GroupState; quote: Quote }) {
  return (
    <span className="quoted">
      <b>{nameFor(state, quote.member)}</b> {quote.text}
    </span>
  );
}

function showMessage(id: number): void {
  const row = document.querySelector(`[data-message="${id}"]`);
  row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  row?.animate([{ backgroundColor: 'var(--soft)' }, { backgroundColor: 'var(--soft)', offset: 0.6 }, {}], 1800);
}

interface RowProps {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly game: Game | null;
  readonly message: Message;
  readonly follows: boolean;
  readonly chosen: boolean;
  /** Whether the moves stand between the messages. Then only a comment needs to say which one it is about. */
  readonly movesShown: boolean;
  readonly onTap: (event: MouseEvent) => void;
  readonly onTry: (idea: Idea) => void;
  /** What stands above the message in the list. */
  readonly children: ReactNode;
}

function MessageRow({ live, state, game, message, follows, chosen, movesShown, onTap, onTry, children }: RowProps) {
  const { id, member, text, at, about, spot, line, replyTo, reactions } = message;
  const moment = momentOf(message);
  const isComment = isApart(message);
  const isPast = game !== null && moment !== null && moment < game.moves.length;
  const leadsToBoard = isPast || (game !== null && spot);
  const author = memberWith(state, member);
  const quotedIsHere = replyTo !== null && (state.threads[message.channel]?.messages.some((other) => other.id === replyTo.id) ?? false);
  return (
    <>
      {children}
      <li className={`message${follows ? ' follows' : ''}${chosen ? ' chosen' : ''}${leadsToBoard ? ' leads-to-board' : ''}`} data-message={id} onClick={onTap}>
        {!follows && <Face member={author} color={colorIn(game, member)} />}
        <div className="body">
          <div className={follows ? 'visually-hidden' : 'who'}>
            <strong>{member === state.you ? author?.name : nameFor(state, member)}</strong> <time dateTime={new Date(at).toISOString()}>{timeOf(at)}</time>
            {game && !follows && !line && (isComment || (isPast && !movesShown)) && <When state={state} game={game} ply={moment!} comment={isComment} spot={spot} />}
          </div>
          {replyTo && (
            <button type="button" className="to-quoted" disabled={!quotedIsHere} onClick={() => showMessage(replyTo.id)}>
              <Quoted state={state} quote={replyTo} />
            </button>
          )}
          <p>{withLinks(text)}</p>
          {game && line && about !== null && <LineCard state={state} game={game} line={{ ply: about, moves: line }} onOpen={() => onTry({ ply: about, moves: line, at: 0, by: member === state.you ? null : member, plays: true })} />}
          {reactions.length > 0 && <Reactions state={state} reactions={reactions} onPick={(emoji) => live.react(id, emoji)} />}
        </div>
        <MenuButton />
      </li>
    </>
  );
}

/** Where a message points, or else which move it comments on or came after. The row it is in takes the tap. */
function When({ state, game, ply, comment, spot }: { state: GroupState; game: Game; ply: number; comment: boolean; spot: string | null }) {
  const what = spot ? `Points at ${spot}. ` : comment ? 'A comment. ' : '';
  return (
    <button type="button" className={comment ? 'when comment' : 'when'} aria-label={`${what}See the board: ${nameMoment(state, game, ply)}`}>
      {spot ? <><Icon of="ring" />{spot}</> : comment ? commentOn(state, game, ply) : <><Icon of="rewind" />{ply === 0 ? 'Start' : whatHappened(state, game, ply)}</>}
    </button>
  );
}

/** Among friends it matters who, so each reaction shows the faces behind it. Tap one to join in, or to take yours back. */
function Reactions({ state, reactions, onPick }: { state: GroupState; reactions: readonly Reaction[]; onPick: (emoji: string | null) => void }) {
  return (
    <div className="reactions">
      {[...new Set(reactions.map(({ emoji }) => emoji))].map((emoji) => {
        const given = reactions.filter((reaction) => reaction.emoji === emoji);
        const yours = given.some(({ member }) => member === state.you);
        const from = `${emoji} from ${listOf(given.map(({ member }) => nameFor(state, member)))}`;
        return (
          <button key={emoji} type="button" aria-pressed={yours} aria-label={from} title={from} onClick={() => onPick(yours ? null : emoji)}>
            {emoji}
            {given.slice(0, MOST_FACES).map(({ member }) => <Face key={member} member={memberWith(state, member)} size="tiny" />)}
            {given.length > MOST_FACES && <span>+{given.length - MOST_FACES}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * For a button next to the text field. Without this the field lets go, the keyboard closes and the button moves away
 * before the tap counts. It has to be mousedown: after a stopped pointerdown an iPhone sends no mousedown, but still moves the focus.
 */
const keepKeyboard = (event: MouseEvent): void => event.preventDefault();

interface ComposerProps extends Omit<Draft, 'text'> {
  readonly live: LiveGroup;
  readonly channel: number;
  readonly name: string;
  /** Stands inside the field, before the text. */
  readonly tag: ReactNode;
  readonly input: RefObject<HTMLTextAreaElement | null>;
  readonly onSay: (text: string) => void;
  readonly onWrite: (text: string) => void;
  readonly onEscape: () => void;
}

function Composer({ live, channel, replyTo, about, round, name, tag, input, onSay, onWrite, onEscape }: ComposerProps) {
  const [text, setText] = useState(() => recallDraft(live.id, channel).text);
  useEffect(() => keepDraft(live.id, channel, { text, replyTo, about, round }), [live, channel, text, replyTo, about, round]);
  const told = useRef(0);
  const isEmpty = oneLine(text) === '';
  const send = (): void => {
    if (isEmpty) return;
    onSay(text.trim());
    setText('');
    told.current = 0;
    input.current?.focus();
  };
  const write = (next: string): void => {
    setText(next);
    onWrite(next);
    if (next.trim() === '' || Date.now() - told.current < TELL_TYPING_EVERY) return;
    told.current = Date.now();
    live.typing(channel);
  };
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="field">
        {tag}
        <div className="grows" data-text={text}>
          <textarea
            ref={input}
            rows={1}
            value={text}
            maxLength={LIMITS.text}
            enterKeyHint="send"
            aria-label={name}
            placeholder={name}
            onChange={(event) => write(event.target.value)}
            onFocus={({ target }) => target.selectionEnd === 0 && target.setSelectionRange(text.length, text.length)} // A text that was kept has the cursor before it.
            onKeyDown={(event) => {
              if (event.key === 'Escape') onEscape();
              // A phone presses shift by itself at the start of a sentence, so there it doesn't ask for a new line.
              if (event.key !== 'Enter' || (event.shiftKey && !NO_KEYBOARD.matches) || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send();
            }}
          />
        </div>
      </div>
      <IconButton icon="send" label="Send" type="submit" disabled={isEmpty} onMouseDown={keepKeyboard} />
    </form>
  );
}

function withLinks(text: string): ReactNode[] {
  return text.split(LINK).map((part, index) =>
    index % 2 === 1 ? <a key={index} href={part} target="_blank" rel="noreferrer">{part}</a> : part,
  );
}
