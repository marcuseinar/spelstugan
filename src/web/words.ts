/** A link in what someone wrote, such as https://en.wikipedia.org/wiki/Set_(card_game), but without the end of the sentence around it. */
export const LINK = /(https?:\/\/(?:[^\s<>"()]|\([^\s<>"()]*\))*(?:\([^\s<>"()]*\)|[^\s<>".,!?:;()'\]]))/;

export const timeOf = (at: number): string => new Date(at).toLocaleTimeString([], { timeStyle: 'short' });

export function dayOf(at: number): string {
  const day = new Date(at);
  if (daysAgo(day) === 0) return 'Today';
  if (daysAgo(day) === 1) return 'Yesterday';
  return day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** As short as it can be and still tell you when: a time, a weekday or a date. */
export function shortly(at: number): string {
  const day = new Date(at);
  if (daysAgo(day) === 0) return timeOf(at);
  return day.toLocaleDateString('en-GB', daysAgo(day) < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' });
}

function daysAgo(day: Date): number {
  const midnight = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((midnight(new Date()) - midnight(day)) / 86_400_000);
}
