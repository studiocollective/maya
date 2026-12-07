/**
 * Maya's one transport: inside the Tauri shell (desktop and phone alike)
 * commands go through the single `native_invoke` command and events
 * arrive as `maya:event`. Both ends are `maya_sync::dispatch`. A plain
 * browser tab has no backend: every command rejects.
 */
import { isTauri } from '../../../platform';
import { nativeInvoke, onNativeEvent, type BackendEvent } from '../../../platform/native/native-interop';
import type { Transport } from '../types';

/** `{ error }` from a handler is a failed command. */
function unwrap(result: unknown): unknown {
  if (result !== null && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string') {
    throw new Error((result as { error: string }).error);
  }
  return result;
}

export function createTransport(native = isTauri()): Transport {
  const handlers = new Set<(event: { event: string }) => void>();
  let started = false;
  const start = () => {
    if (started || !native) return;
    started = true;
    void onNativeEvent((raw: BackendEvent) => {
      const event = { ...raw.payload, event: raw.name };
      for (const handler of handlers) handler(event);
    });
  };
  const send = async (name: string, params: Record<string, unknown>): Promise<unknown> => {
    if (!native) throw new Error('Maya runs in its app: open it with ./build');
    try {
      return unwrap(await nativeInvoke(name, params));
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  };
  return {
    id: 'bridge',
    invoke: (name, params) => send(name, params),
    send: (name, payload) => send(name, (payload ?? {}) as Record<string, unknown>),
    onReceive: (eventName, handler) => {
      start();
      const listener = (event: { event: string }) => {
        if (event.event === eventName) handler(event);
      };
      handlers.add(listener);
      return () => handlers.delete(listener);
    },
  };
}
