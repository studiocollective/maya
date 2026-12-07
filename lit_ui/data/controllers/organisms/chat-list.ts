/** <chat-list> ← the chats Rust lists; its events → `controllers/chat/maya`. */
import { html } from 'lit-html';
import { watch } from '@shared/utils/signals/signals';
import '../../../components/organisms/chat-list';
import * as maya from '../../signals/state/maya';
import * as shell from '../../signals/ui/shell';
import { deleteChat, newChat, openChat } from '../chat/maya';

export function chatListTemplate() {
  return html`<chat-list
    .chats=${watch(maya.chats)}
    .activeId=${watch(maya.chatId)}
    @pick=${(e: CustomEvent<string>) => void openChat(e.detail)}
    @new-chat=${newChat}
    @remove=${(e: CustomEvent<string>) => deleteChat(e.detail)}
    @settings=${() => shell.settingsOpen.set(true)}
    @close=${() => shell.listOpen.set(false)}
  ></chat-list>`;
}
