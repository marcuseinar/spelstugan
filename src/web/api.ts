export interface Failure {
  readonly problem: string;
  /** It isn't an answer, so the same can work in a while. */
  readonly passes: boolean;
}
export type Answer<T> = { readonly ok: T } | Failure;

export async function post<T>(path: string, body: unknown = {}): Promise<Answer<T>> {
  try {
    const response = await fetch(`/api/groups${path}`, { method: 'POST', body: JSON.stringify(body) });
    const answer = (await response.json()) as T & { reason?: string };
    return response.ok ? { ok: answer } : { problem: answer.reason ?? 'Something went wrong. Try again.', passes: response.status >= 500 };
  } catch {
    return { problem: "Can't reach the server. Check your connection and try again.", passes: true };
  }
}
