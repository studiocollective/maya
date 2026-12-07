/**
 * Backend boot: hand the Tauri transport to the sync layer
 * (`initSyncEngine` starts the channel subscribers writing
 * `data/signals`), then read what the first screen shows. Nothing here
 * touches the DOM.
 */
import { createTransport } from './data/sync/transports/bridge';
import { initSyncEngine } from './data/sync/wiring';
import { loadChats, refreshStatus } from './data/controllers/chat/maya';

export function bootBackend(): void {
  initSyncEngine(createTransport());
  void refreshStatus();
  void loadChats();
}
