/** The mic and the reading voice, as the composer draws them. */
import { Signal } from 'signal-polyfill';

export const listening = new Signal.State(false);
export const transcribing = new Signal.State(false);
/** Replies are read aloud (the `readAloud` preference). */
export const readAloud = new Signal.State(false);
export const speaking = new Signal.State(false);
/** Why the mic did not work, shown in the composer. */
export const note = new Signal.State<string | null>(null);
