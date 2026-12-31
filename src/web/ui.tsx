import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  send: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  add: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  more: 'M4.5 12h1M11.5 12h1M18.5 12h1',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  bell: 'M6 17v-6a6 6 0 0 1 12 0v6l2 1.5H4zM10 21.5h4',
  comment: 'M5 5h14v10h-8l-4 4v-4H5z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5',
  ring: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z',
  again: 'M20 11A8 8 0 0 0 5.5 7.5L3.5 10M3.5 5v5h5M4 13a8 8 0 0 0 14.5 3.5l2-2.5M20.5 19v-5h-5',
  rewind: 'M4 5v5h5M4.6 10a8 8 0 1 1-.4 4',
  reply: 'M9 7l-5 5 5 5M4 12h10a6 6 0 0 1 6 6',
  edit: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19ZM13.5 7l3.5 3.5',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  tray: 'M4 13l2.6-7.2a1.8 1.8 0 0 1 1.7-1.2h7.4a1.8 1.8 0 0 1 1.7 1.2L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM4 13h4.5l1.2 2.5h4.6l1.2-2.5H20',
  open: 'M7 10l5 5 5-5',
  pull: 'M4.5 12h15M12 8.5V3M9 5.5L12 2.5l3 3M12 15.5V21M9 18.5l3 3 3-3',
  invite: 'M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 8v6M16 11h6',
  device: 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3ZM11 18h2',
  leave: 'M14 4H6v16h8M10 12h10M17 8.5l3.5 3.5-3.5 3.5',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  sound: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4ZM15.5 9.5a3.6 3.6 0 0 1 0 5M18 7a7.2 7.2 0 0 1 0 10',
  pawn: 'M12 4a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4ZM10.3 10.2c0 3.2-1 5.3-2.8 7.3h9c-1.8-2-2.8-4.1-2.8-7.3M6 20.5h12',
  mountain: 'M3 19.5l7-13 4 7.5 2-3 5 8.5ZM10 6.5V3l3 1.2',
  train: 'M8 3.5h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3ZM5 10.5h14M12 3.5v7M8.5 14h.5M15 14h.5M8.5 17.5L6 21M15.5 17.5L18 21',
  house: 'M3.5 11.5L12 4l8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  rules: 'M12 6.5C10 5 7.5 4.5 4 4.5v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-14c-3.5 0-6 .5-8 2ZM12 6.5v14',
  person: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5',
  play: 'M8 5.5v13l10.5-6.5Z',
  branch: 'M6 4v16M6 14c0-5 11-2 11-8M13.5 8.5L17 5l3.5 3.5',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 7.5V12l3 2',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  undo: 'M8 4.5L3.5 9L8 13.5M3.5 9h11a5.5 5.5 0 0 1 0 11H9',
  map: 'M9 4.5L3.5 7v12.5L9 17l6 2.5l5.5-2.5V4.5L15 7ZM9 4.5V17M15 7v12.5',
  closer: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.3 15.3L20.5 20.5M10.5 7.8v5.4M7.8 10.5h5.4',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ of }: { of: IconName }) {
  return (
    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">
      <path d={ICONS[of]} />
    </svg>
  );
}

export function IconButton({ icon, label, ...rest }: { icon: IconName; label: string } & React.ComponentProps<'button'>) {
  return (
    <button type="button" className="icon-button" aria-label={label} {...rest}>
      <Icon of={icon} />
    </button>
  );
}

export function Field({ label, ...rest }: { label: string } & React.ComponentProps<'input'>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" {...rest} />
    </div>
  );
}

/** Steps through moves with the arrow keys. */
export function useArrows(back: () => void, forward: () => void): void {
  useEffect(() => {
    const step = ({ key, target }: KeyboardEvent): void => {
      if ((target as Element).closest('input, textarea, [role=menu], dialog')) return;
      if (key === 'ArrowLeft') back();
      if (key === 'ArrowRight') forward();
    };
    document.addEventListener('keydown', step);
    return () => document.removeEventListener('keydown', step);
  });
}

/** A sheet from the bottom of a phone, a box in the middle of anything larger. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const heading = useId();
  useEffect(() => dialog.current?.showModal(), []);
  const close = async (): Promise<void> => {
    const sheet = dialog.current!;
    sheet.dataset.closing = '';
    await Promise.allSettled(sheet.getAnimations().map((animation) => animation.finished));
    onClose();
  };
  return (
    // A tap that lands on the dialog itself, not on what's in it, is a tap outside the box. Selecting text can end there too.
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        if (event.target !== dialog.current) return; // Someone thought better of choosing a photo.
        event.preventDefault();
        void close();
      }}
      onPointerDown={(event) => void (pressedOutside.current = event.target === dialog.current)}
      onClick={(event) => pressedOutside.current && event.target === dialog.current && void close()}
    >
      <div className="dialog">
        <header>
          <h2 id={heading}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={() => void close()} />
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Hands a link to the phone's share sheet, or copies it where there isn't one. */
export function ShareLink({ link, title }: { link: string; title: string }) {
  const [copied, setCopied] = useState('');
  const share = async (): Promise<void> => {
    try {
      if (navigator.share) return await navigator.share({ title, url: link });
      await navigator.clipboard.writeText(link);
      setCopied(link);
    } catch {
      // Closing the share sheet lands here too; the link is on screen either way.
    }
  };
  return (
    <>
      <input className="link" aria-label="Link" readOnly value={link} onFocus={(event) => event.target.select()} />
      <button type="button" className="primary" onClick={share}>
        {'share' in navigator ? 'Send link' : copied === link ? 'Copied' : 'Copy link'}
      </button>
    </>
  );
}
