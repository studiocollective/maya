/** Sync — Maya's chat channel: chats, replies, points of view, keys. */
import type { ExtractCommands, SyncChannel, Transport } from '../../types';
import { MAYA_EVENT_NAMES } from './catalog';
import type { ChatSnapshot, ChatSummary, MayaCommand, MayaEvent, MayaStatus } from './defs';
import { createMayaSubscribers } from './events';

export type MayaCommands = ExtractCommands<MayaCommand>;

export interface MayaResults {
  'maya.status': MayaStatus;
  'maya.list_chats': { chats: ChatSummary[] };
  'maya.open_chat': ChatSnapshot;
  'maya.send': { chatId: string; messageId: string };
  'maya.cancel': Record<string, never>;
  'maya.points_of_view': { started: boolean };
  'maya.delete_chat': Record<string, never>;
  'maya.set_key': MayaStatus;
  'maya.transcribe': { text: string };
}

export function createMayaChannel(transport: Transport): SyncChannel<MayaEvent> {
  return {
    id: 'maya',
    authority: 'rust',
    echo: { strategy: 'none' },
    persistence: { type: 'none', debounceMs: 0 },
    inboundTransport: transport,
    outboundTransport: transport,
    events: [...MAYA_EVENT_NAMES],
    subscribers: createMayaSubscribers(),
  };
}
