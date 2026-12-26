import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import type { Member } from '../shared/protocol';

const COLORS = ['#0F6E6E', '#8A2F7A', '#2456C7', '#9A4A12', '#4B6B1E', '#A32A4B', '#5A44B0', '#3B5A78'];
const SOMEONE_GONE = 'Someone who left';

export const nameOf = (member: Member | undefined): string => member?.name ?? SOMEONE_GONE;

export function Avatar({ member }: { member: Member | undefined }) {
  const color = member?.name ? COLORS[member.id % COLORS.length] : '#6B7076';
  return (
    <span className="avatar" aria-hidden="true" style={{ background: color }}>
      {member?.name ? Array.from(member.name)[0]?.toUpperCase() : '–'}
    </span>
  );
}

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  send: 'M12 19V5M6 11l6-6 6 6',
  add: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
} as const;

export function IconButton({ icon, label, ...rest }: { icon: keyof typeof ICONS; label: string } & React.ComponentProps<'button'>) {
  return (
    <button type="button" className="icon-button" aria-label={label} {...rest}>
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d={ICONS[icon]} />
      </svg>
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

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => dialog.current?.showModal(), []);
  return (
    // A tap that lands on the dialog itself, not on what's in it, is a tap outside the box.
    <dialog ref={dialog} aria-labelledby={heading} onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()}>
      <div className="dialog">
        <header>
          <h2 id={heading}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Hands a link to the phone's share sheet, or copies it where there isn't one. */
export function ShareLink({ link, title }: { link: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async (): Promise<void> => {
    try {
      if (navigator.share) return await navigator.share({ title, url: link });
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Closing the share sheet lands here too; the link is on screen either way.
    }
  };
  return (
    <>
      <input className="link" aria-label="Link" readOnly value={link} onFocus={(event) => event.target.select()} />
      <button type="button" className="primary" onClick={share}>
        {'share' in navigator ? 'Send link' : copied ? 'Copied' : 'Copy link'}
      </button>
    </>
  );
}
