import { useEffect, useState } from 'react';
import type { Member } from '../shared/protocol';
import { LIMITS } from '../shared/protocol';
import { oneLine } from '../shared/words';
import { Face } from './art';
import type { Props } from './dialogs';
import { nameFor } from './state';
import { Dialog, Field } from './ui';

/** For those who manage the group: its name, who is in it, and who else may do this. */
export function EditGroupDialog({ live, state, onClose }: Props) {
  const [removing, setRemoving] = useState<Member | null>(null);
  useEffect(() => () => live.apply({ type: 'notice', text: null }), [live]);
  if (removing) return <RemoveDialog live={live} state={state} member={removing} onClose={() => setRemoving(null)} />;

  const people = state.members.filter(({ name }) => name !== null).sort((a, b) => a.id - b.id);
  const isOwner = state.you === state.owner;
  return (
    <Dialog title="Edit group" onClose={onClose}>
      <RenameForm live={live} state={state} />
      {state.notice && <p className="problem" role="alert">{state.notice}</p>}
      <h3>People</h3>
      {isOwner && people.length > 1 && <p className="quiet">Switch someone on to let them rename the group, remove people and make a new invite link.</p>}
      <ul className="people">
        {people.map((member) => {
          const { id } = member;
          const manages = state.managers.includes(id);
          const canChange = isOwner && id !== state.owner;
          const role = id === state.owner ? 'Owner' : manages ? 'Can manage' : null;
          return (
            <li key={id} className="person">
              <Face member={member} />
              <span className="grow">
                <strong>{nameFor(state, id)}</strong>
                {role && <span className="quiet">{role}</span>}
              </span>
              {canChange && (
                <button type="button" role="switch" className="switch" aria-label={`${member.name} can manage`} aria-checked={manages} onClick={() => live.send({ type: 'let-manage', member: id, manages: !manages })} />
              )}
              {id !== state.owner && id !== state.you && (
                <button type="button" className="small" aria-label={`Remove ${member.name}`} onClick={() => setRemoving(member)}>Remove</button>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

function RenameForm({ live, state }: Omit<Props, 'onClose'>) {
  const [name, setName] = useState(state.name);
  const wanted = oneLine(name);
  return (
    <form
      className="rename"
      onSubmit={(event) => {
        event.preventDefault();
        live.send({ type: 'rename', name: wanted });
      }}
    >
      <Field label="Name" value={name} maxLength={LIMITS.groupName} onChange={(event) => setName(event.target.value)} />
      <button className="primary" disabled={wanted === '' || wanted === state.name}>Save</button>
    </form>
  );
}

function RemoveDialog({ live, state, member, onClose }: Props & { member: Member }) {
  return (
    <Dialog title={`Remove ${member.name}?`} onClose={onClose}>
      <p>They lose access to {state.name} at once, and any game they are playing here ends. What they wrote stays.</p>
      <p className="quiet">The invite link is replaced too, so they need a new one from you to come back.</p>
      <button
        type="button"
        className="danger"
        onClick={() => {
          live.send({ type: 'remove', member: member.id });
          onClose();
        }}
      >
        Remove
      </button>
    </Dialog>
  );
}
