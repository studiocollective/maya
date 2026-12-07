/** <maya-chat> ← the open chat's main line; its events → `controllers/chat/maya` and `voice`. */
import { html } from 'lit-html';
import { Signal } from 'signal-polyfill';
import { watch } from '@shared/utils/signals/signals';
import '../../../components/organisms/maya-chat';
import type { ComposerState, MayaChatState } from '../../../components/organisms/maya-chat';
import { activityOf, chatMessages, threadOf } from '../../../utils/chat/voices';
import * as maya from '../../signals/state/maya';
import * as shell from '../../signals/ui/shell';
import * as voice from '../../signals/ui/voice';
import { newChat, openPointsOfView, say, stop } from '../chat/maya';
import { canDictate, canReadAloud, toggleDictation, toggleReadAloud } from '../chat/voice';

/** The composer of one thread (`null`: the main line) over its draft. */
export function composerState(thread: string | null, draft: Signal.State<string>): ComposerState {
  const keyed = maya.status.get()?.openrouter ?? false;
  return {
    draft: draft.get(),
    working: (thread ?? '') in maya.working.get(),
    dictation: keyed && canDictate(),
    listening: voice.listening.get(),
    transcribing: voice.transcribing.get(),
    canVoice: canReadAloud(),
    voice: voice.readAloud.get(),
    speaking: voice.speaking.get(),
    note: voice.note.get(),
  };
}

const mainLine = new Signal.Computed(() => threadOf(maya.messages.get(), null));

export const mayaChatState = new Signal.Computed<MayaChatState>(() => {
  const chatId = maya.chatId.get();
  return {
    title: maya.chats.get().find((chat) => chat.chatId === chatId)?.title ?? '',
    messages: chatMessages(mainLine.get()),
    activity: activityOf(maya.working.get()['']),
    error: maya.error.get(),
    needsKey: maya.status.get()?.openrouter === false,
    composer: composerState(null, shell.draft),
  };
});

export function mayaChatTemplate() {
  return html`<maya-chat
    .state=${watch(mayaChatState)}
    @send=${(e: CustomEvent<string>) => void say(e.detail)}
    @draft=${(e: CustomEvent<string>) => shell.draft.set(e.detail)}
    @stop=${() => stop()}
    @points-of-view=${(e: CustomEvent<number>) => {
      const reply = mainLine.get()[e.detail];
      if (reply) openPointsOfView(reply.messageId);
    }}
    @dictate=${() => void toggleDictation(shell.draft)}
    @voice-toggle=${toggleReadAloud}
    @show-list=${() => shell.listOpen.set(true)}
    @new-chat=${newChat}
    @settings=${() => shell.settingsOpen.set(true)}
  ></maya-chat>`;
}
