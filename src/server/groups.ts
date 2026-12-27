import type { Group } from './group';
import type { Env } from './index';

export function groupWith(env: Env, id: string): DurableObjectStub<Group> {
  // Local tools can't pin data to a region, so only the deployed app asks for it.
  const groups = env.JURISDICTION ? env.GROUPS.jurisdiction(env.JURISDICTION as DurableObjectJurisdiction) : env.GROUPS;
  return groups.get(groups.idFromName(id));
}
