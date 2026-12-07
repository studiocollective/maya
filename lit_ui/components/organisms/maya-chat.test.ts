import { afterEach, describe, expect, it } from 'vitest';
import './maya-chat';
import type { ComposerState, MayaChat, MayaChatState } from './maya-chat';

const composer = (over: Partial<ComposerState> = {}): ComposerState => ({
  draft: '',
  working: false,
  dictation: false,
  listening: false,
  transcribing: false,
  canVoice: false,
  voice: false,
  speaking: false,
  note: null,
  ...over,
});

const state = (over: Partial<MayaChatState> = {}): MayaChatState => ({
  title: 'Sky',
  messages: [
    { role: 'user', content: 'why is the sky blue?' },
    { role: 'assistant', content: 'Rayleigh scattering.', confidence: 82 },
  ],
  activity: null,
  error: null,
  needsKey: false,
  composer: composer(),
  ...over,
});

/** The transcript draws through a signal binding, a microtask later. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

async function mount(st: MayaChatState): Promise<MayaChat> {
  const el = document.createElement('maya-chat');
  document.body.append(el);
  el.state = st;
  await settled();
  return el;
}

describe('<maya-chat>', () => {
  afterEach(() => document.body.replaceChildren());

  it('puts Points of view on a finished reply, beside its confidence', async () => {
    const el = await mount(state());
    const button = el.querySelector<HTMLButtonElement>('button[views]');
    expect(button?.closest('confidence-row')?.textContent).toContain('82%');
    const asked: number[] = [];
    el.addEventListener('points-of-view', (e) => asked.push((e as CustomEvent<number>).detail));
    button?.click();
    expect(asked).toEqual([1]);
  });

  it('leaves it off the reply still streaming', async () => {
    const el = await mount(state({ composer: composer({ working: true }) }));
    expect(el.querySelector('button[views]')).toBeNull();
  });

  it('says where the key goes when there is none', async () => {
    const el = await mount(state({ messages: [], needsKey: true }));
    let opened = false;
    el.addEventListener('settings', () => (opened = true));
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('OpenRouter'))?.click();
    expect(opened).toBe(true);
    expect(el.querySelector('chat-messages')).toBeNull();
  });

  it('shows what went wrong', async () => {
    const el = await mount(state({ error: 'No OpenRouter key yet.' }));
    expect(el.querySelector('p[error]')?.textContent).toBe('No OpenRouter key yet.');
  });
});
