/**
 * Sync — the `maya:*` pushes into `data/signals/state/maya`. A push for a
 * chat that is not the open one only touches the chat list.
 */
import type { Subscriber } from '../../types';
import type { MayaEvent, MayaMessage } from './defs';
import * as maya from '../../../signals/state/maya';

type Of<K extends MayaEvent['event']> = Extract<MayaEvent, { event: K }>;

function on<K extends MayaEvent['event']>(event: K, run: (e: Of<K>) => void): Subscriber<MayaEvent> {
  return { id: event, eventFilter: [event], onUpdate: (e) => run(e as Of<K>) };
}

const open = (chatId: string): boolean => maya.chatId.get() === chatId;

/** The message as it is now, in place; a new one goes last. */
function upsert(message: MayaMessage): void {
  const list = maya.messages.get();
  const at = list.findIndex((m) => m.messageId === message.messageId);
  maya.messages.set(at < 0 ? [...list, message] : list.map((m, i) => (i === at ? message : m)));
}

export function createMayaSubscribers(): Subscriber<MayaEvent>[] {
  return [
    on('maya:chat', ({ chat }) => {
      // Written in just now, so it is the newest: first, without a sort.
      maya.chats.set([chat, ...maya.chats.get().filter((c) => c.chatId !== chat.chatId)]);
      if (maya.starting.get()) {
        maya.starting.set(false);
        maya.chatId.set(chat.chatId);
      }
    }),
    on('maya:chat_deleted', ({ chatId }) => {
      maya.chats.set(maya.chats.get().filter((c) => c.chatId !== chatId));
      if (open(chatId)) {
        maya.chatId.set(null);
        maya.messages.set([]);
        maya.insights.set({});
        maya.working.set({});
      }
    }),
    on('maya:message', ({ message }) => {
      if (!open(message.chatId)) return;
      const streamed = maya.messages.get().find((m) => m.messageId === message.messageId);
      upsert(message);
      const finished = streamed && !streamed.model && !!message.model;
      if (finished && message.thread === null && message.voice === 'maya') maya.finishedReply.set(message);
    }),
    on('maya:chunk', (e) => {
      if (!open(e.chatId)) return;
      const message = maya.messages.get().find((m) => m.messageId === e.messageId);
      if (message) upsert({ ...message, content: message.content + e.text });
    }),
    on('maya:insights', (e) => {
      if (open(e.chatId)) maya.insights.set({ ...maya.insights.get(), [e.insights.messageId]: e.insights });
    }),
    on('maya:working', (e) => {
      if (!open(e.chatId)) return;
      const { [e.thread ?? '']: _was, ...rest } = maya.working.get();
      maya.working.set(e.working ? { ...rest, [e.thread ?? '']: Date.now() } : rest);
    }),
    on('maya:error', (e) => {
      if (!open(e.chatId)) return;
      // The empty reply that never filled goes; a stopped reply is not an error.
      if (e.messageId) maya.messages.set(maya.messages.get().filter((m) => m.messageId !== e.messageId));
      if (e.error !== 'stopped') maya.error.set(e.error);
    }),
  ];
}
