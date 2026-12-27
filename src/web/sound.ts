import { useSyncExternalStore } from 'react';
import type { Game } from '../shared/game';
import { trying } from './kept';
import landing from './landing.wav';

const KEPT_AS = 'sound';
const LANDS_AFTER = 190; // ms. A piece slides for longer than that, but by then it looks as if it is there.
const TOO_LATE = 400; // ms. A piece that landed that long ago had better stay silent.
const listeners = new Set<() => void>();
let on = trying(() => localStorage.getItem(KEPT_AS)) === 'on'; // Off until we know that it leaves a podcast alone on a real iPhone.
let speaker: { readonly context: AudioContext; readonly landing: Promise<AudioBuffer> } | null = null;
let playing = 0;

export function turnSound(wanted: boolean): void {
  on = wanted;
  trying(() => localStorage.setItem(KEPT_AS, on ? 'on' : 'off'));
  for (const changed of listeners) changed();
}

/** Whether this device plays sounds. */
export function useSound(): boolean {
  return useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => on,
  );
}

/** Browsers only let a page make a sound after a tap. A friend's move isn't one, so the first tap anywhere has to do. */
export function startSound(): void {
  document.addEventListener('click', () => {
    if (speaker || !on) return;
    // A podcast must go on. Safari mixes this with other apps, as long as it is ambient and no <audio> or <video> plays:
    // those take over the phone's sound. It is also silent when the phone is.
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
    if (audioSession) audioSession.type = 'ambient';
    const context = new AudioContext();
    speaker = { context, landing: fetch(landing).then((file) => file.arrayBuffer()).then((bytes) => context.decodeAudioData(bytes)) };
    speaker.landing.then(rest, () => {
      speaker = null; // Without a connection, the next tap tries again.
      void context.close();
    });
  }, { capture: true });
}

/** The sound of a piece that has just started to slide. Only chess has one. */
export async function playLanding({ kind }: Game): Promise<void> {
  if (kind !== 'chess' || !on || !speaker) return;
  const started = performance.now();
  const { context } = speaker;
  playing++;
  try {
    const [buffer] = await Promise.all([speaker.landing, context.resume()]);
    const waited = performance.now() - started;
    if (waited > TOO_LATE) return done();
    const [source, volume] = [context.createBufferSource(), context.createGain()];
    source.buffer = buffer;
    volume.gain.value = 0.6;
    source.connect(volume).connect(context.destination);
    source.onended = done;
    source.start(context.currentTime + Math.max(0, LANDS_AFTER - waited) / 1000);
  } catch {
    done();
  }
}

function done(): void {
  playing--;
  rest();
}

/** A speaker that is left on uses battery. */
function rest(): void {
  if (playing === 0) void speaker?.context.suspend();
}
