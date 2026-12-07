/**
 * The mic and the reading voice. Push-to-talk: songbird's `voice-capture`
 * records, `maya.transcribe` answers the words, and they go in the draft.
 * Read aloud: a finished reply is read by songbird's `ReplySpeaker` (the
 * system voice), as plain prose (`spokenText`).
 */
import { openMic, voiceCaptureSupported, type Mic, type VoiceRecording } from '@shared/utils/dom/voice-capture';
import { ReplySpeaker, speechSupported } from '@shared/utils/dom/speech';
import { spokenText } from '@shared/utils/chat/spoken-text';
import { appendPhrase } from '@shared/utils/dom/dictation';
import { effect } from '@shared/utils/signals/signals';
import type { Signal } from 'signal-polyfill';
import { send } from '../../sync/api';
import * as maya from '../../signals/state/maya';
import * as voice from '../../signals/ui/voice';

const READ_ALOUD_PREF = 'readAloud';

export const canDictate = (): boolean => voiceCaptureSupported();
export const canReadAloud = (): boolean => speechSupported();

let mic: Mic | null = null;
let recording: VoiceRecording | null = null;
let speaker: ReplySpeaker | null = null;

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The mic button: starts a recording, or ends it and puts its words in `draft`. */
export async function toggleDictation(draft: Signal.State<string>): Promise<void> {
  if (voice.transcribing.get()) return;
  voice.note.set(null);
  if (!recording) {
    try {
      mic = await openMic();
      recording = mic.record();
      voice.listening.set(true);
    } catch (e) {
      voice.note.set(`The microphone is not available: ${errorText(e)}`);
    }
    return;
  }
  const done = recording;
  recording = null;
  voice.listening.set(false);
  voice.transcribing.set(true);
  try {
    const audio = await done.stop();
    if (audio) {
      const { text } = await send('maya.transcribe', { audio });
      if (text) draft.set(appendPhrase(draft.get(), text));
    }
  } catch (e) {
    voice.note.set(errorText(e));
  } finally {
    mic?.close();
    mic = null;
    voice.transcribing.set(false);
  }
}

/** The voice button: replies are read aloud, or not. Called from the click, which unlocks audio. */
export function toggleReadAloud(): void {
  const next = !voice.readAloud.get();
  voice.readAloud.set(next);
  if (next) speaker?.prime();
  else speaker?.stop();
  void send('settings.save_preference', { key: READ_ALOUD_PREF, value: next ? '1' : '0' }).catch(() => undefined);
}

/** Restores the preference and reads each reply as it finishes. Returns the teardown. */
export function bindVoice(): () => void {
  speaker = new ReplySpeaker((speaking) => voice.speaking.set(speaking));
  void send('settings.load_preference', { key: READ_ALOUD_PREF })
    .then(({ value }) => voice.readAloud.set(value === '1'))
    .catch(() => undefined);
  const stop = effect(
    () => maya.finishedReply.get(),
    (reply) => {
      if (reply && voice.readAloud.get()) speaker?.speak(spokenText(reply.content));
    },
  );
  return () => {
    stop();
    speaker?.dispose();
    speaker = null;
  };
}
