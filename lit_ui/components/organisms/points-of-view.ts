// <points-of-view>: what else there is to say about one reply — a contrarian view and a third
// view in a side thread (songbird's <chat-messages>), three related questions, web results, and
// a <chat-composer> to keep talking in the thread. Maya's own for now: it moves to songbird's
// organisms/chat when a second app mounts it (TIV-1088).
// Props: `state` (PointsOfViewState). Events: `close`, `ask` (detail: a related question),
// `send` (detail: text), and from the composer `draft` (detail: text), `stop`, `dictate`,
// `voice-toggle`.
import { html, nothing, render } from 'lit-html';
import { ArrowLeft, Globe } from 'lucide';
import { icon } from '@shared/components/atoms/icon';
import '@shared/components/organisms/chat/chat-messages';
import '@shared/components/organisms/chat/chat-composer';
import { defineElement } from '@shared/utils/dom/html-component';
import type { ChatActivity, ChatMessage } from '@shared/utils/chat/agent-chat';
import { composerTemplate, type ComposerState } from './maya-chat';

export interface WebResult {
  title: string;
  url: string;
}

export interface PointsOfViewState {
  messages: ChatMessage[];
  activity: ChatActivity | null;
  related: readonly string[];
  results: readonly WebResult[];
  composer: ComposerState;
}

const noAnswer = async (): Promise<boolean> => false;

/** A result's site, for the line under its title. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export class PointsOfView extends HTMLElement {
  #state: PointsOfViewState | null = null;

  set state(v: PointsOfViewState | null) {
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

  #send = (e: Event): void => {
    e.stopPropagation();
    const text = this.#state?.composer.draft.trim();
    if (text) this.#emit('send', text);
  };

  #render(): void {
    if (!this.isConnected) return;
    const st = this.#state;
    if (!st) {
      render(nothing, this);
      return;
    }
    render(
      html`<column class="h-full min-h-0" data-testid="points-of-view">
        <row views-header class="h-11 shrink-0 items-center gap-1 px-2" data-tauri-drag-region>
          <button kind="icon" size="xs" aria-label="Back to the chat" @click=${() => this.#emit('close')}>${icon(ArrowLeft, 15)}</button>
          <h2 class="type-section min-w-0 flex-1 truncate px-1">Points of view</h2>
        </row>
        <column class="min-h-0 flex-1 gap-3 overflow-y-auto px-3 pb-3">
          <chat-messages
            .messages=${st.messages}
            .activity=${st.activity}
            .pendingQuestionId=${null}
            .onAnswerQuestion=${noAnswer}
          ></chat-messages>
          ${st.related.length > 0
            ? html`<column class="gap-1" data-testid="related">
                <h3 class="type-label text-[hsl(var(--muted-foreground))]">Related</h3>
                ${st.related.map(
                  (question) =>
                    html`<button related variant="outline" size="sm" @click=${() => this.#emit('ask', question)}>
                      ${question}
                    </button>`,
                )}
              </column>`
            : nothing}
          ${st.results.length > 0
            ? html`<column class="gap-1" data-testid="results">
                <h3 class="type-label text-[hsl(var(--muted-foreground))]">From the web</h3>
                ${st.results.map(
                  (result) =>
                    html`<a result class="rounded-md px-2 py-1.5" href=${result.url} target="_blank" rel="noreferrer noopener">
                      <row class="items-center gap-2">
                        ${icon(Globe, 13)}
                        <column class="min-w-0">
                          <span class="type-body truncate">${result.title}</span>
                          <span class="type-readout truncate text-[hsl(var(--muted-foreground))]">${hostOf(result.url)}</span>
                        </column>
                      </row>
                    </a>`,
                )}
              </column>`
            : nothing}
        </column>
        <box class="shrink-0 px-3 pb-3" @send=${this.#send}>${composerTemplate(st.composer, 'Ask about this')}</box>
      </column>`,
      this,
    );
  }
}

defineElement('points-of-view', PointsOfView);

declare global {
  interface HTMLElementTagNameMap {
    'points-of-view': PointsOfView;
  }
}
