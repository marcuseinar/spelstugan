import { ContextMenu } from '@base-ui/react/context-menu';
import type { ReactElement, RefObject, SyntheticEvent } from 'react';
import { useRef, useState } from 'react';
import type { Message } from '../shared/protocol';
import { REACTIONS } from '../shared/protocol';
import type { LiveGroup } from './live';
import { inSight, useTwoPages } from './screen';
import { Icon } from './ui';

interface Props {
  readonly live: LiveGroup;
  readonly you: number;
  readonly messages: readonly Message[];
  readonly onReply: (message: Message) => void;
  readonly composer: RefObject<HTMLTextAreaElement | null>;
  /** Draws the list of messages, each marked with data-message. Gets the one the menu is open for. */
  readonly children: (chosen: number | null) => ReactElement;
}

/** What you can do with a message: hold it on a phone, right-click it or use its button elsewhere. */
export function MessageMenu({ live, you, messages, onReply, composer, children }: Props) {
  const touched = useRef<number | null>(null);
  const replying = useRef(false);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const message = messages.find(({ id }) => id === chosen);
  const page = useTwoPages() ? composer.current?.closest('.talk') : null; // It stays on the chat's own page.

  const touch = ({ target }: SyntheticEvent): void => {
    const row = (target as Element).closest<HTMLElement>('[data-message]');
    touched.current = row ? Number(row.dataset.message) : null;
  };
  const change = (next: boolean): void => {
    if (next) {
      if (touched.current === null) return;
      setChosen(touched.current);
      replying.current = false;
    }
    setOpen(next);
  };
  const reply = (to: Message): void => {
    replying.current = true;
    onReply(to);
    composer.current?.focus(); // Within the tap itself, or an iPhone won't show its keyboard.
  };
  return (
    <ContextMenu.Root open={open && message !== undefined} onOpenChange={(next) => change(next)}>
      <ContextMenu.Trigger render={children(open ? chosen : null)} onTouchStartCapture={touch} onContextMenuCapture={touch} />
      <ContextMenu.Portal>
        <ContextMenu.Backdrop className="menu-backdrop" />
        <ContextMenu.Positioner className="menu-place" positionMethod="fixed" sideOffset={6} collisionPadding={12} collisionBoundary={page ?? inSight()}>
          <ContextMenu.Popup className="menu" finalFocus={() => (replying.current ? composer.current : true)}>
            {message && <Choices live={live} you={you} message={message} onReply={() => reply(message)} />}
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function Choices({ live, you, message, onReply }: { live: LiveGroup; you: number; message: Message; onReply: () => void }) {
  const yours = message.reactions.find(({ member }) => member === you)?.emoji;
  return (
    <>
      <div className="picks" role="group" aria-label="React">
        {REACTIONS.map((emoji) => (
          <ContextMenu.Item
            key={emoji}
            className={emoji === yours ? 'pick yours' : 'pick'}
            aria-label={emoji === yours ? `Take back ${emoji}` : emoji}
            onClick={() => live.react(message.id, emoji === yours ? null : emoji)}
          >
            {emoji}
          </ContextMenu.Item>
        ))}
      </div>
      <ContextMenu.Item className="choice" onClick={onReply}><Icon of="reply" />Reply</ContextMenu.Item>
      <ContextMenu.Item className="choice" onClick={() => void navigator.clipboard.writeText(message.text).catch(() => live.apply({ type: 'notice', text: "Your browser didn't let us copy that." }))}><Icon of="copy" />Copy</ContextMenu.Item>
      {message.member === you && (
        <ContextMenu.Item className="choice bad" onClick={() => live.send({ type: 'delete', message: message.id })}><Icon of="bin" />Delete</ContextMenu.Item>
      )}
    </>
  );
}

/** Opens the menu for the message the button sits in, for a mouse, a keyboard or a screen reader. */
export function MenuButton() {
  return (
    <button
      type="button"
      className="options"
      aria-label="React, reply and more"
      aria-haspopup="menu"
      onClick={({ currentTarget }) => {
        const { left, bottom } = currentTarget.getBoundingClientRect();
        currentTarget.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left, clientY: bottom }));
      }}
    >
      <Icon of="more" />
    </button>
  );
}
