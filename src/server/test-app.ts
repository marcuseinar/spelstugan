import type { Env } from './index';
import app from './index';

export { Group } from './group';

/** The test app of a pull request starts from this file, and the real app from index.ts. Here your own group hears what goes wrong, so that one person can try it. */
export default {
  fetch(request, env, ctx) {
    const [, yours] = /__Host-login-([a-z0-9]{12})=/.exec(request.headers.get('cookie') ?? '') ?? [];
    return app.fetch(request, { ...env, REPORTS: yours }, ctx);
  },
} satisfies ExportedHandler<Env>;
