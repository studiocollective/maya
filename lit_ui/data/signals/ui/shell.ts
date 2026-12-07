/** Chrome state: what is open, and what is typed. Lives for the session. */
import { Signal } from 'signal-polyfill';

/** The reply whose points of view are open; null when the panel is closed. */
export const threadRoot = new Signal.State<string | null>(null);
/** Phone: the chat list covers the chat. */
export const listOpen = new Signal.State(false);
export const settingsOpen = new Signal.State(false);
export const draft = new Signal.State('');
export const threadDraft = new Signal.State('');
