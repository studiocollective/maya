/**
 * The app root: the chat list, the chat and its points of view, side by
 * side on a desktop and one at a time on a phone (`maya-app.css` decides
 * by width; the attributes say what is open). The template renders once;
 * every changing input is a `watch()` binding.
 */
import { html, nothing, render } from 'lit-html';
import { Signal } from 'signal-polyfill';
import { watch } from '@shared/utils/signals/signals';
import { bootBackend } from '../../../boot';
import { isMobileShell } from '../../../platform';
import * as shell from '../../signals/ui/shell';
import { bindVoice } from '../chat/voice';
import { keySetupTemplate } from '../molecules/key-setup';
import { chatListTemplate } from '../organisms/chat-list';
import { mayaChatTemplate } from '../organisms/maya-chat';
import { pointsOfViewTemplate } from '../organisms/points-of-view';

const viewsOpen = new Signal.Computed(() => shell.threadRoot.get() !== null);
const settingsHidden = new Signal.Computed(() => !shell.settingsOpen.get());

export function mountApp(root: HTMLElement): () => void {
  bootBackend();
  const unbindVoice = bindVoice();
  render(
    html`<maya-app
      ?phone=${isMobileShell()}
      ?list-open=${watch(shell.listOpen)}
      ?views-open=${watch(viewsOpen)}
      data-testid="maya-app"
    >
      <app-list>${chatListTemplate()}</app-list>
      <app-chat>${mayaChatTemplate()}</app-chat>
      <app-views>${pointsOfViewTemplate()}</app-views>
      <app-settings .hidden=${watch(settingsHidden)}><settings-card>${keySetupTemplate()}</settings-card></app-settings>
    </maya-app>`,
    root,
  );
  return () => {
    unbindVoice();
    render(nothing, root);
  };
}
