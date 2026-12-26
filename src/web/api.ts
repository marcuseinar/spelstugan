export type Answer<T> = { readonly ok: T } | { readonly problem: string };

export async function post<T>(path: string, body: unknown = {}): Promise<Answer<T>> {
  try {
    const response = await fetch(`/api/groups${path}`, { method: 'POST', body: JSON.stringify(body) });
    const answer = (await response.json()) as T & { reason?: string };
    return response.ok ? { ok: answer } : { problem: answer.reason ?? 'Something went wrong. Try again.' };
  } catch {
    return { problem: "Can't reach the server. Check your connection and try again." };
  }
}
