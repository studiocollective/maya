/**
 * Maya's messages in songbird's `ChatMessage` shape, so its
 * `<chat-messages>` draws them unchanged. In a side thread the other two
 * voices are named above what they say. Pure.
 */
import type { ChatActivity, ChatMessage } from '@shared/utils/chat/agent-chat';
import type { MayaMessage, Voice } from '../../data/sync/channels/maya/defs';

const NAMES: Partial<Record<Voice, string>> = {
  contrarian: 'The other side',
  third: 'A third view',
};

function chatMessage(message: MayaMessage): ChatMessage {
  const name = message.thread === null ? undefined : NAMES[message.voice];
  return {
    role: message.voice === 'user' ? 'user' : 'assistant',
    content: name && message.content ? `**${name}**\n\n${message.content}` : message.content,
    model: message.model ?? undefined,
    confidence: message.confidence ?? undefined,
  };
}

/** The messages of one thread (`null`: the main line), oldest first. */
export function threadOf(messages: readonly MayaMessage[], thread: string | null): MayaMessage[] {
  return messages.filter((m) => m.thread === thread);
}

export function chatMessages(messages: readonly MayaMessage[]): ChatMessage[] {
  return messages.map(chatMessage);
}

/** The transcript's activity row while a thread streams. */
export function activityOf(startedAt: number | undefined): ChatActivity | null {
  return startedAt === undefined ? null : { kind: 'generating', label: 'Thinking', startedAt };
}
