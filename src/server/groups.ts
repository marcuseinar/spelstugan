import type { Group } from './group';
import type { Env } from './index';

/**
 * Workaround: people have no account, so nobody can tell who starts a group. That's why all new ones together may cost
 * as much in a day as one person may, counted by a group that nobody can get into. Better: a number for each account.
 */
export const mayStartGroup = (env: Env): Promise<boolean> => groupWith(env, 'new groups').mayStart();

export function groupWith(env: Env, id: string): DurableObjectStub<Group> {
  // Local tools can't pin data to a region, so only the deployed app asks for it.
  const groups = env.JURISDICTION ? env.GROUPS.jurisdiction(env.JURISDICTION as DurableObjectJurisdiction) : env.GROUPS;
  return groups.get(groups.idFromName(id));
}
