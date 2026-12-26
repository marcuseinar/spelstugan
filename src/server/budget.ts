import { DurableObject } from 'cloudflare:workers';

/** Everyone's answers from Claude in one day, across all groups. The address is public and the bill is ours. */
export const ANSWERS_A_DAY = 200;

export class Budget extends DurableObject {
  /** Takes one answer from today's budget, or says there are none left. */
  spend(): boolean {
    const today = new Date().toISOString().slice(0, 10);
    const { day, spent } = this.ctx.storage.kv.get<{ day: string; spent: number }>('today') ?? { day: today, spent: 0 };
    const already = day === today ? spent : 0;
    if (already >= ANSWERS_A_DAY) return false;
    this.ctx.storage.kv.put('today', { day: today, spent: already + 1 });
    return true;
  }
}
