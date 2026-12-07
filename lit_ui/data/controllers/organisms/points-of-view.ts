/** <points-of-view> ← the open reply's side thread and insights; its events → `controllers/chat/maya`. */
import { html } from 'lit-html';
import { Signal } from 'signal-polyfill';
import { watch } from '@shared/utils/signals/signals';
import '../../../components/organisms/points-of-view';
import type { PointsOfViewState } from '../../../components/organisms/points-of-view';
import { activityOf, chatMessages, threadOf } from '../../../utils/chat/voices';
import * as maya from '../../signals/state/maya';
import * as shell from '../../signals/ui/shell';
import { closePointsOfView, say, stop } from '../chat/maya';
import { toggleDictation, toggleReadAloud } from '../chat/voice';
import { composerState } from './maya-chat';

export const pointsOfViewState = new Signal.Computed<PointsOfViewState | null>(() => {
  const root = shell.threadRoot.get();
  if (!root) return null;
  const insights = maya.insights.get()[root];
  return {
    messages: chatMessages(threadOf(maya.messages.get(), root)),
    activity: activityOf(maya.working.get()[root]),
    related: insights?.related ?? [],
    results: insights?.results ?? [],
    composer: { ...composerState(root, shell.threadDraft), canVoice: false },
  };
});

/** A related question is a new message on the main line, as the old Maya had it. */
function ask(question: string): void {
  closePointsOfView();
  void say(question);
}

export function pointsOfViewTemplate() {
  return html`<points-of-view
    .state=${watch(pointsOfViewState)}
    @close=${closePointsOfView}
    @ask=${(e: CustomEvent<string>) => ask(e.detail)}
    @send=${(e: CustomEvent<string>) => void say(e.detail, shell.threadRoot.get())}
    @draft=${(e: CustomEvent<string>) => shell.threadDraft.set(e.detail)}
    @stop=${() => stop(shell.threadRoot.get())}
    @dictate=${() => void toggleDictation(shell.threadDraft)}
    @voice-toggle=${toggleReadAloud}
  ></points-of-view>`;
}
