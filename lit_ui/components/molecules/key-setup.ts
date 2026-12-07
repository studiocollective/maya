// <key-setup>: where the two API keys go. OpenRouter runs every voice; Exa finds the web
// results. A saved key is never shown again, only that it is set.
// Props: `status` ({ openrouter, exa } | null). Events: `save-key` (detail: { provider, key }), `close`.
import { html, nothing, render } from 'lit-html';
import { X } from 'lucide';
import { icon } from '@shared/components/atoms/icon';
import { defineElement } from '@shared/utils/dom/html-component';

export interface KeyStatus {
  openrouter: boolean;
  exa: boolean;
}

type Provider = keyof KeyStatus;

const PROVIDERS: { provider: Provider; label: string; hint: string }[] = [
  { provider: 'openrouter', label: 'OpenRouter key', hint: 'Runs Maya and the other voices. openrouter.ai/keys' },
  { provider: 'exa', label: 'Exa key', hint: 'Finds the web results in Points of view. Optional. exa.ai' },
];

export class KeySetup extends HTMLElement {
  #status: KeyStatus | null = null;
  #typed: Record<Provider, string> = { openrouter: '', exa: '' };

  set status(v: KeyStatus | null) {
    this.#status = v;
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

  #save(provider: Provider): void {
    const key = this.#typed[provider].trim();
    if (!key) return;
    this.#typed[provider] = '';
    this.#emit('save-key', { provider, key });
    this.#render();
  }

  #render(): void {
    if (!this.isConnected) return;
    const status = this.#status;
    render(
      html`<column class="gap-4 p-4" data-testid="key-setup">
        <row class="items-center">
          <h2 class="type-title flex-1">Settings</h2>
          <button kind="icon" size="xs" aria-label="Close" @click=${() => this.#emit('close')}>${icon(X, 14)}</button>
        </row>
        ${PROVIDERS.map(
          ({ provider, label, hint }) =>
            html`<column class="gap-1">
              <label class="type-label" for=${'key-' + provider}>${label}${status?.[provider] ? ' (set)' : ''}</label>
              <row class="gap-2">
                <input
                  id=${'key-' + provider}
                  class="min-w-0 flex-1"
                  type="password"
                  autocomplete="off"
                  placeholder=${status?.[provider] ? 'Paste a new key to replace it' : 'Paste the key'}
                  .value=${this.#typed[provider]}
                  @input=${(e: Event) => (this.#typed[provider] = (e.target as HTMLInputElement).value)}
                  @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && this.#save(provider)}
                />
                <button variant="default" size="sm" @click=${() => this.#save(provider)}>Save</button>
              </row>
              <p class="type-readout text-[hsl(var(--muted-foreground))]">${hint}</p>
            </column>`,
        )}
      </column>`,
      this,
    );
  }
}

defineElement('key-setup', KeySetup);

declare global {
  interface HTMLElementTagNameMap {
    'key-setup': KeySetup;
  }
}
