/** Maya's chats: one `maya.*` command per action. The replies land through `data/sync/channels/maya/events.ts`. */
import { send } from '../../sync/api';
import * as maya from '../../signals/state/maya';
import * as shell from '../../signals/ui/shell';

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Runs a command; a failure goes to the banner. */
async function run<T>(command: Promise<T>): Promise<T | null> {
  try {
    return await command;
  } catch (e) {
    maya.error.set(errorText(e));
    return null;
  }
}

export async function refreshStatus(): Promise<void> {
  const status = await run(send('maya.status'));
  if (status) maya.status.set(status);
}

export async function loadChats(): Promise<void> {
  const listed = await run(send('maya.list_chats'));
  if (listed) maya.chats.set(listed.chats);
}

function showChat(chatId: string | null): void {
  maya.chatId.set(chatId);
  maya.messages.set([]);
  maya.insights.set({});
  maya.working.set({});
  maya.error.set(null);
  shell.threadRoot.set(null);
  shell.listOpen.set(false);
}

export async function openChat(chatId: string): Promise<void> {
  showChat(chatId);
  const chat = await run(send('maya.open_chat', { chatId }));
  if (!chat || maya.chatId.get() !== chatId) return;
  maya.messages.set(chat.messages);
  maya.insights.set(Object.fromEntries(chat.insights.map((i) => [i.messageId, i])));
  const now = Date.now();
  maya.working.set(Object.fromEntries(chat.working.map((thread) => [thread, now])));
}

export function newChat(): void {
  showChat(null);
}

/** Says `text` on the main line, or in the open side thread. */
export async function say(text: string, thread: string | null = null): Promise<void> {
  const message = text.trim();
  if (!message) return;
  maya.error.set(null);
  const chatId = maya.chatId.get();
  if (!chatId) maya.starting.set(true);
  (thread ? shell.threadDraft : shell.draft).set('');
  const sent = await run(send('maya.send', { chatId, thread, text: message }));
  if (!sent) {
    maya.starting.set(false);
    (thread ? shell.threadDraft : shell.draft).set(message);
  }
}

export function stop(thread: string | null = null): void {
  const chatId = maya.chatId.get();
  if (chatId) void run(send('maya.cancel', { chatId, thread }));
}

/** Opens a reply's points of view; Rust makes them the first time. */
export function openPointsOfView(messageId: string): void {
  shell.threadRoot.set(messageId);
  shell.threadDraft.set('');
  void run(send('maya.points_of_view', { messageId }));
}

export function closePointsOfView(): void {
  shell.threadRoot.set(null);
}

export function deleteChat(chatId: string): void {
  void run(send('maya.delete_chat', { chatId }));
}

export async function saveKey(provider: string, key: string): Promise<void> {
  const status = await run(send('maya.set_key', { provider, key }));
  if (status) maya.status.set(status);
}
