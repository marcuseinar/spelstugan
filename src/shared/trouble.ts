/** Something that went wrong in the app, as we get to hear of it. */
export interface Trouble {
  /** In plain words, for whoever reads it. */
  readonly what: string;
  readonly error: string;
  /** Lines and columns in the one file we build. `npx vite build --sourcemap` at that version leads from there to our own code. */
  readonly where: string;
  readonly version: string;
}

// These errors come from the browser itself, and talk about code. All others can quote a message or a move, so of those we only take the name.
const ABOUT_CODE = ['TypeError', 'ReferenceError', 'RangeError'];
const ABOUT_US = /React error #\d+|^[^"]*: SQLITE_\w+$/;
// The few places where even the browser quotes what was in there.
const QUOTES = /"[^"]*"|(?<= (?:on|of) string |' in |^Iterator value ).*/g;

export function describe(thrown: unknown): Pick<Trouble, 'error' | 'where'> {
  if (!(thrown instanceof Error)) return { error: 'Something that is no error', where: '' };
  const { name, message, stack = '' } = thrown;
  const words = ABOUT_CODE.includes(name) ? message.replace(QUOTES, '…') : ABOUT_US.exec(message)?.[0];
  const ours = stack.split('\n').filter((line) => !line.includes('extension:')).join('\n'); // Browser extensions run in our page too.
  return { error: words ? `${name}: ${words}` : name, where: Array.from(ours.matchAll(/\.[jt]s:(\d+:\d+)/g), ([, place]) => place).slice(0, 3).join(', ') };
}
