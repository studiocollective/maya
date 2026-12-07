// <maya-chat>: one chat — a title row over songbird's <chat-messages> transcript and
// <chat-composer> prompt box. Each finished reply carries a Points of view button, drawn through
// the transcript's `replyActions` (its confidence pill is the transcript's own).
// Props: `state` (MayaChatState). Events: `send` (detail: text), `draft` (detail: text), `stop`,
// `points-of-view` (detail: index into `state.messages`), `dictate`, `voice-toggle`, `show-list`,
// `new-chat`, `settings`.
import { html, nothing, render } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { Menu, Split, SquarePen } from 'lucide';
import { icon } from '@shared/components/atoms/icon';
import '@shared/components/organisms/chat/chat-messages';
import '@shared/components/organisms/chat/chat-composer';
import { defineElement } from '@shared/utils/dom/html-component';
import type { ChatActivity, ChatMessage } from '@shared/utils/chat/agent-chat';

export interface ComposerState {
  draft: string;
  /** A reply is streaming: Stop takes Send's place. */
  working: boolean;
  dictation: boolean;
  listening: boolean;
  transcribing: boolean;
  canVoice: boolean;
  voice: boolean;
  speaking: boolean;
  note: string | null;
}

export interface MayaChatState {
  title: string;
  messages: ChatMessage[];
  activity: ChatActivity | null;
  error: string | null;
  /** No OpenRouter key yet: the page says where to add one. */
  needsKey: boolean;
  composer: ComposerState;
}

const noAnswer = async (): Promise<boolean> => false;

/** The composer both chats share, bound to a state and its host's events. */
export function composerTemplate(state: ComposerState, placeholder: string) {
  return html`<chat-composer
    .value=${state.draft}
    .placeholder=${placeholder}
    .stop=${state.working}
    .dictation=${state.dictation}
    .listening=${state.listening}
    .transcribing=${state.transcribing}
    .canVoice=${state.canVoice}
    .voice=${state.voice}
    .speaking=${state.speaking}
    .note=${state.note}
  ></chat-composer>`;
}

export class MayaChat extends HTMLElement {
  #state: MayaChatState | null = null;
  #scroller: HTMLElement | null = null;
  /** The reader is at the bottom: new text keeps it there. */
  #pinned = true;

  set state(v: MayaChatState) {
    this.#state = v;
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

  /** The composer's `send` carries no text; this one does. */
  #send = (e: Event): void => {
    e.stopPropagation();
    const text = this.#state?.composer.draft.trim();
    if (text) this.#emit('send', text);
  };

  #onScroll = (): void => {
    const el = this.#scroller;
    if (el) this.#pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  #replyActions = (message: ChatMessage, index: number) => {
    const st = this.#state;
    if (!st || message.role !== 'assistant' || !message.content) return nothing;
    // The reply still streaming has no points of view yet.
    if (st.composer.working && index === st.messages.length - 1) return nothing;
    return html`<button views variant="ghost" size="sm" @click=${() => this.#emit('points-of-view', index)}>
      ${icon(Split, 12)}<span>Points of view</span>
    </button>`;
  };

  #render(): void {
    if (!this.isConnected) return;
    const st = this.#state;
    if (!st) {
      render(nothing, this);
      return;
    }
    const empty = st.messages.length === 0;
    render(
      html`<column class="h-full min-h-0" data-testid="maya-chat">
        <row chat-header class="h-11 shrink-0 items-center gap-1 px-2" data-tauri-drag-region>
          <button show-list kind="icon" size="xs" aria-label="Chats" @click=${() => this.#emit('show-list')}>${icon(Menu, 15)}</button>
          <h1 class="type-section min-w-0 flex-1 truncate px-1">${st.title || 'New chat'}</h1>
          <button kind="icon" size="xs" aria-label="New chat" @click=${() => this.#emit('new-chat')}>${icon(SquarePen, 14)}</button>
        </row>
        <column
          class="min-h-0 flex-1 overflow-y-auto px-3"
          @scroll=${this.#onScroll}
          ${ref((el) => (this.#scroller = (el as HTMLElement | undefined) ?? null))}
        >
          ${empty
            ? html`<column class="m-auto max-w-sm items-center gap-2 py-10 text-center">
                <h2 class="type-title">Ask anything</h2>
                <p class="type-body text-[hsl(var(--muted-foreground))]">
                  Maya answers, says how sure it is, and can show you the other side.
                </p>
                ${st.needsKey
                  ? html`<button variant="default" size="sm" @click=${() => this.#emit('settings')}>Add your OpenRouter key</button>`
                  : nothing}
              </column>`
            : html`<chat-messages
                class="mx-auto w-full max-w-3xl py-3"
                .messages=${st.messages}
                .activity=${st.activity}
                .pendingQuestionId=${null}
                .onAnswerQuestion=${noAnswer}
                .replyActions=${this.#replyActions}
              ></chat-messages>`}
        </column>
        ${st.error ? html`<p error class="type-readout mx-3 mb-1 rounded-md px-2 py-1" role="alert">${st.error}</p>` : nothing}
        <box class="mx-auto w-full max-w-3xl shrink-0 px-3 pb-3" @send=${this.#send}>
          ${composerTemplate(st.composer, 'Ask Maya')}
        </box>
      </column>`,
      this,
    );
    if (this.#pinned && this.#scroller) this.#scroller.scrollTop = this.#scroller.scrollHeight;
  }
}

defineElement('maya-chat', MayaChat);

declare global {
  interface HTMLElementTagNameMap {
    'maya-chat': MayaChat;
  }
}
