import { useSyncExternalStore } from 'react';
import { WIDE_FROM } from './route';

// Only iPhones and iPads have this property.
const { standalone } = navigator as { standalone?: boolean };
export const onIPhone = standalone !== undefined;
/** Started from the Home Screen, instead of in a browser. */
export const inApp = standalone === true || matchMedia('(display-mode: standalone)').matches;

export const WIDE = matchMedia(`(min-width: ${WIDE_FROM}px)`);
/** Room for the list next to a game as well. With less, the list steps aside so that the board stays large. */
export const ROOMY = matchMedia('(min-width: 1100px)');

export function useRoomFor(query: MediaQueryList): boolean {
  return useSyncExternalStore(
    (changed) => {
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => query.matches,
  );
}
