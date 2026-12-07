/** <key-setup> ← which keys are set; `save-key` → `maya.set_key`. */
import { html } from 'lit-html';
import { watch } from '@shared/utils/signals/signals';
import '../../../components/molecules/key-setup';
import * as maya from '../../signals/state/maya';
import * as shell from '../../signals/ui/shell';
import { saveKey } from '../chat/maya';

export function keySetupTemplate() {
  return html`<key-setup
    .status=${watch(maya.status)}
    @save-key=${(e: CustomEvent<{ provider: string; key: string }>) => void saveKey(e.detail.provider, e.detail.key)}
    @close=${() => shell.settingsOpen.set(false)}
  ></key-setup>`;
}
