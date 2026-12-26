import type { ReactNode } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Channel, Message } from '../shared/protocol';
import { LIMITS } from '../shared/protocol';
import { GamePanel } from './GamePanel';
import type { LiveGroup } from './live';
import { Face } from './art';
import { goBack } from './route';
import type { GroupState } from './state';
import { memberWith, nameFor, titleOf } from './state';
import { IconButton } from './ui';
import { dayOf, listOf, timeOf } from './words';


const SAME_BREATH = 5 * 60_000;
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

interface Props {
  readonly live: LiveGroup;
  readonly state: GroupState;
  readonly channel: Channel;
  /** Where the back button leads, when there is one. */
  readonly back: string | null;
}

export function ChannelView({ live, state, channel, back }: Props) {
  const { session, connected } = state;
  const visible = useVisible();
  const [selected, setSelected] = useState<number | null>(null);
  const thread = state.threads[channel.id];
  const messages = thread?.messages ?? [];
  const title = titleOf(state, channel);
  const pending = state.pending.filter((message) => message.channel === channel.id);

  useEffect(() => live.send({ type: 'history', channel: channel.id }), [live, channel.id, session]);
  useEffect(() => {
    if (visible && connected && channel.unread > 0) live.send({ type: 'read', channel: channel.id });
  }, [live, visible, connected, channel.id, channel.unread]);

  return (
    <main className="channel">
      <header>
        {back !== null && <IconButton icon="back" label="Back to the group" onClick={() => goBack(back)} />}
        <h1>{title}</h1>
        <Here state={state} />
      </header>
      <div className="table">
        {channel.game && <GamePanel live={live} state={state} channel={channel.id} game={channel.game} />}
        <div className="talk">
          <div className="scroller">
            <div className="thread">
              {thread?.more && (
                <button type="button" onClick={() => live.send({ type: 'history', channel: channel.id, before: messages[0]!.id })}>Earlier messages</button>
              )}
              {thread && messages.length + pending.length === 0 && <p className="quiet empty">Nothing here yet. Say hello.</p>}
              <ol role="log" aria-label={`Messages in ${title}`}>
                {messages.map((message, index) => {
                  const previous = messages[index - 1];
                  const newDay = !previous || dayOf(previous.at) !== dayOf(message.at);
                  const follows = !newDay && previous.member === message.member && message.at - previous.at < SAME_BREATH;
                  const mine = message.member === state.you;
                  return (
                    <MessageRow
                      key={message.id}
                      message={message}
                      state={state}
                      follows={follows}
                      day={newDay ? dayOf(message.at) : null}
                      onTap={mine ? () => setSelected(selected === message.id ? null : message.id) : undefined}
                    >
                      {selected === message.id && (
                        <button type="button" className="small" onClick={() => live.send({ type: 'delete', message: message.id })}>Delete</button>
                      )}
                    </MessageRow>
                  );
                })}
                {pending.map(({ text, nonce, refused }) => (
                  <li key={nonce} className="message waiting-to-send">
                    <div className="body">
                      <p>{text}</p>
                      {refused === undefined ? (
                        <span className="quiet">Sending</span>
                      ) : (
                        <span className="problem">
                          {refused}{' '}
                          <button type="button" className="small" onClick={() => live.say(channel.id, text, nonce)}>Try again</button>{' '}
                          <button type="button" className="small" onClick={() => live.apply({ type: 'discard', nonce })}>Remove</button>
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <Composer name={channel.game ? 'Say something' : `Message ${title}`} onSay={(text) => live.say(channel.id, text)} />
        </div>
      </div>
    </main>
  );
}

const MOST_FACES = 4;

/** Who else is around right now, at a glance. */
function Here({ state }: { state: GroupState }) {
  const others = state.online.filter((id) => id !== state.you);
  if (others.length === 0) return null;
  return (
    <span className="here" role="img" aria-label={`Here now: ${listOf(others.map((id) => nameFor(state, id)))}`}>
      {others.slice(0, MOST_FACES).map((id) => <Face key={id} member={memberWith(state, id)} look="lit" size="small" />)}
    </span>
  );
}

interface RowProps {
  readonly message: Message;
  readonly state: GroupState;
  readonly follows: boolean;
  readonly day: string | null;
  readonly onTap: (() => void) | undefined;
  readonly children: ReactNode;
}

function MessageRow({ message, state, follows, day, onTap, children }: RowProps) {
  const author = memberWith(state, message.member);
  const time = new Date(message.at);
  return (
    <>
      {day !== null && <li className="day"><h2>{day}</h2></li>}
      <li className={follows ? 'message follows' : 'message'}>
        {!follows && <Face member={author} />}
        <div className="body">
          <div className={follows ? 'visually-hidden' : 'who'}>
            <strong>{message.member === state.you ? author?.name : nameFor(state, message.member)}</strong> <time dateTime={time.toISOString()}>{timeOf(message.at)}</time>
          </div>
          <p onClick={onTap}>{withLinks(message.text)}</p>
          {onTap && <button type="button" className="visually-hidden" onClick={onTap}>Options for your message</button>}
          {children}
        </div>
      </li>
    </>
  );
}

function Composer({ name, onSay }: { name: string; onSay: (text: string) => void }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const send = (): void => {
    if (text.trim() === '') return;
    onSay(text.trim());
    setText('');
    input.current?.focus();
  };
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="grows" data-text={text}>
        <textarea
          ref={input}
          rows={1}
          value={text}
          maxLength={LIMITS.text}
          aria-label={name}
          placeholder={name}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // On a phone, return makes a new line; there is a send button right next to it.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || NO_KEYBOARD.matches) return;
            event.preventDefault();
            send();
          }}
        />
      </div>
      {/* Keeping focus in the text field stops the phone's keyboard from closing between messages. */}
      <IconButton icon="send" label="Send" type="submit" disabled={text.trim() === ''} onPointerDown={(event) => event.preventDefault()} />
    </form>
  );
}

function withLinks(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,!?:;)'\]])/).map((part, index) =>
    index % 2 === 1 ? <a key={index} href={part} target="_blank" rel="noreferrer">{part}</a> : part,
  );
}
