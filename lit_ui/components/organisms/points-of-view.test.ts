import { afterEach, describe, expect, it } from 'vitest';
import './points-of-view';
import { hostOf, type PointsOfView, type PointsOfViewState } from './points-of-view';

const state = (over: Partial<PointsOfViewState> = {}): PointsOfViewState => ({
  messages: [{ role: 'assistant', content: '**The other side**\n\nNot so fast.' }],
  activity: null,
  related: ['Why is the sunset red?', 'Is the sky blue on Mars?'],
  results: [{ title: 'Rayleigh scattering', url: 'https://www.example.org/rayleigh' }],
  composer: {
    draft: 'and at night?',
    working: false,
    dictation: false,
    listening: false,
    transcribing: false,
    canVoice: false,
    voice: false,
    speaking: false,
    note: null,
  },
  ...over,
});

const settled = () => new Promise((resolve) => setTimeout(resolve));

async function mount(st: PointsOfViewState | null): Promise<PointsOfView> {
  const el = document.createElement('points-of-view');
  document.body.append(el);
  el.state = st;
  await settled();
  return el;
}

describe('<points-of-view>', () => {
  afterEach(() => document.body.replaceChildren());

  it('draws nothing while closed', async () => {
    expect((await mount(null)).childElementCount).toBe(0);
  });

  it('asks a related question when it is picked', async () => {
    const el = await mount(state());
    const asked: string[] = [];
    el.addEventListener('ask', (e) => asked.push((e as CustomEvent<string>).detail));
    el.querySelectorAll<HTMLButtonElement>('button[related]')[1]?.click();
    expect(asked).toEqual(['Is the sky blue on Mars?']);
  });

  it('links each web result out, naming its site', async () => {
    const el = await mount(state());
    const link = el.querySelector<HTMLAnchorElement>('a[result]');
    expect(link?.href).toBe('https://www.example.org/rayleigh');
    expect(link?.target).toBe('_blank');
    expect(link?.textContent).toContain('example.org');
  });

  it('sends the thread’s draft as text', async () => {
    const el = await mount(state());
    const sent: string[] = [];
    el.addEventListener('send', (e) => sent.push((e as CustomEvent<string>).detail));
    el.querySelector('chat-composer')?.dispatchEvent(new CustomEvent('send', { bubbles: true }));
    expect(sent).toEqual(['and at night?']);
  });

  it('reads a site from a url, or keeps what it was given', () => {
    expect(hostOf('https://www.nasa.gov/sky')).toBe('nasa.gov');
    expect(hostOf('not a url')).toBe('not a url');
  });
});
