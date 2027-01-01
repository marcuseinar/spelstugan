/**
 * Workaround: Chrome takes a quick movement with a finger for a swipe that goes on by itself, also where nothing can scroll, and
 * then swallows the next tap for about a second: you moved the map and tapped Done, and nothing happened. It doesn't when the
 * movement is ours from the start. This is only for Chrome, which tells of a movement once it can't be a tap any more. Safari
 * tells of every tremble, and gives no click after one that is ours. Better: nothing, once Chrome goes by the touch-action that
 * says the same in style.css.
 */
export function claimSwipes(on: HTMLElement | null, isOurs = (): boolean => true): () => void {
  const claim = (event: TouchEvent): void => {
    if ('userAgentData' in navigator && event.touches.length === 1 && event.cancelable && isOurs()) event.preventDefault();
  };
  on?.addEventListener('touchmove', claim, { passive: false }); // React only listens in, and couldn't claim it.
  return () => on?.removeEventListener('touchmove', claim);
}
