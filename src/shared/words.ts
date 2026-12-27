/** What nobody can see, or (caught) an emoji that is held together by it, like 👩‍🚀 and the flag of Scotland. */
const UNSEEN = /(\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?(?:\u200d\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?)+|\u{1f3f4}[\u{e0061}-\u{e007a}]+\u{e007f})|[\p{Cc}\p{Cf}\s]+/gu;

/** All on one line, with nothing hidden in it. */
export const oneLine = (text: string): string => text.normalize().replace(UNSEEN, (_, emoji?: string) => emoji ?? ' ').trim();

/** "Anna, Bo and Cia", or "Anna, Bo, Cia and 4 others" when there are many. */
export function listOf(names: readonly string[]): string {
  const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} others`] : names;
  return new Intl.ListFormat('en-GB').format(shown);
}
