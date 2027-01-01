import { canManage } from '../shared/protocol';
import type { Props } from './dialogs';
import { AddChannelDialog, InviteDialog, LeaveDialog, NewGameDialog, OtherDeviceDialog, YouDialog } from './dialogs';
import { EditGroupDialog } from './EditGroup';
import { NewGroupDialog } from './entry';

/** What you can open from the street and from the list of a group. */
export type Opens = 'new group' | 'you' | 'edit' | 'invite' | 'channel' | 'device' | 'leave' | { readonly gameAgainst: number | undefined };

export function OpenDialog({ what, ...props }: Props & { what: Opens }) {
  switch (what) {
    case 'new group':
      return <NewGroupDialog onClose={props.onClose} />;
    case 'you':
      return <YouDialog {...props} />;
    case 'edit':
      return canManage(props.state, props.state.you) && <EditGroupDialog {...props} />;
    case 'invite':
      return <InviteDialog {...props} />;
    case 'channel':
      return <AddChannelDialog {...props} />;
    case 'device':
      return <OtherDeviceDialog {...props} />;
    case 'leave':
      return <LeaveDialog {...props} />;
    default:
      return <NewGameDialog {...props} against={what.gameAgainst} />;
  }
}
