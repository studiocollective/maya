/**
 * Maya's chats as Rust has them: mirrored from the `maya:*` pushes
 * (`data/sync/channels/maya/events.ts`) and the answers of `maya.status`,
 * `maya.list_chats` and `maya.open_chat`. Nothing here is decided in
 * TypeScript.
 */
import { Signal } from 'signal-polyfill';
import type { ChatSummary, Insights, MayaMessage, MayaStatus } from '../../sync/channels/maya/defs';

export const status = new Signal.State<MayaStatus | null>(null);
/** Newest first, as Rust lists them. */
export const chats = new Signal.State<readonly ChatSummary[]>([]);
/** The open chat; null on the new-chat page. */
export const chatId = new Signal.State<string | null>(null);
/** A first message was sent and its chat is not known yet: the next `maya:chat` is it. */
export const starting = new Signal.State(false);
/** The open chat's messages, side threads included, oldest first. */
export const messages = new Signal.State<readonly MayaMessage[]>([]);
/** The open chat's insights, by the reply they belong to. */
export const insights = new Signal.State<Readonly<Record<string, Insights>>>({});
/** When each streaming thread of the open chat started (epoch ms): `''` is the main line, else a reply's id. */
export const working = new Signal.State<Readonly<Record<string, number>>>({});
/** What went wrong last, for the banner. */
export const error = new Signal.State<string | null>(null);
/** The main-line reply that just finished streaming, for reading aloud. */
export const finishedReply = new Signal.State<MayaMessage | null>(null);
