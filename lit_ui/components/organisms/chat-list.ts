// <chat-list>: Maya's chats, newest first, with New chat and Settings. Maya's own: songbird's
// <chat-history> is the ACP agent pane's popover of sessions, not a standing column.
// Props: `chats` ({ chatId, title }[]), `activeId`. Events: `pick` (detail: chatId), `new-chat`,
// `remove` (detail: chatId), `settings`, `close` (the phone's back).
import { html, nothing, render } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import { Settings, SquarePen, Trash2, X } from 'lucide';
import { icon } from '@shared/components/atoms/icon';
import { cn } from '@shared/utils/dom/class-names';
import { defineElement } from '@shared/utils/dom/html-component';

export interface ChatListItem {
  chatId: string;
  title: string;
}

export class ChatList extends HTMLElement {
  #chats: readonly ChatListItem[] = [];
  #activeId: string | null = null;

  set chats(v: readonly ChatListItem[]) {
    this.#chats = v;
    this.#render();
  }
  set activeId(v: string | null) {
    this.#activeId = v;
    this.#render();
  }

  connectedCallback(): void {
    this.#render();
  }

  disconnectedCallback(): void {
    render(nothing, this);
  }

  #emit(type: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  }

  #render(): void {
    if (!this.isConnected) return;
    render(
      html`<column class="h-full min-h-0" data-testid="chat-list">
        <row list-header class="h-11 shrink-0 items-center gap-1 pr-2" data-tauri-drag-region>
          <h2 class="type-section flex-1 truncate">Maya</h2>
          <button kind="icon" size="xs" aria-label="Settings" @click=${() => this.#emit('settings')}>${icon(Settings, 14)}</button>
          <button kind="icon" size="xs" aria-label="New chat" @click=${() => this.#emit('new-chat')}>${icon(SquarePen, 14)}</button>
          <button list-close kind="icon" size="xs" aria-label="Close" @click=${() => this.#emit('close')}>${icon(X, 14)}</button>
        </row>
        <column class="min-h-0 flex-1 gap-px overflow-y-auto px-2 pb-2">
          ${this.#chats.length === 0
            ? html`<p class="type-readout px-2 py-3 text-[hsl(var(--muted-foreground))]">No chats yet.</p>`
            : repeat(
                this.#chats,
                (chat) => chat.chatId,
                (chat) =>
                  html`<row
                    class=${cn('group items-center rounded-md', chat.chatId === this.#activeId && 'bg-[hsl(var(--accent))]')}
                  >
                    <button
                      class="type-body min-w-0 flex-1 truncate px-2 py-2 text-left"
                      @click=${() => this.#emit('pick', chat.chatId)}
                    >
                      ${chat.title || 'New chat'}
                    </button>
                    <button
                      kind="icon"
                      size="xs"
                      class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label="Delete chat"
                      @click=${() => this.#emit('remove', chat.chatId)}
                    >
                      ${icon(Trash2, 13)}
                    </button>
                  </row>`,
              )}
        </column>
      </column>`,
      this,
    );
  }
}

defineElement('chat-list', ChatList);

declare global {
  interface HTMLElementTagNameMap {
    'chat-list': ChatList;
  }
}
