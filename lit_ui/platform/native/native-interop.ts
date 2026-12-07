/**
 * The Tauri bridge: Maya's shells expose one `native_invoke` command
 * (`{name, params}` into `maya_sync::dispatch`) and one `maya:event`
 * stream (`{seq, name, payload}`). `data/sync/transports/bridge.ts` is
 * the one caller; command dispatch elsewhere always goes through `send()`.
 */
import { invoke, listen } from '../index';

export interface BackendEvent {
  seq: number;
  name: string;
  payload: Record<string, unknown>;
}

export function nativeInvoke(name: string, params: Record<string, unknown>): Promise<unknown> {
  return invoke('native_invoke', { name, params });
}

export function onNativeEvent(handler: (event: BackendEvent) => void): Promise<() => void> {
  return listen<BackendEvent>('maya:event', handler);
}
