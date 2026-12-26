/** "Anna, Bo and Cia", or "Anna, Bo, Cia and 4 others" when there are many. */
export function listOf(names: readonly string[]): string {
  const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} others`] : names;
  return new Intl.ListFormat('en-GB').format(shown);
}
