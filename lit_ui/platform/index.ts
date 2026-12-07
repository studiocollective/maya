/**
 * Platform: the one place that imports `@tauri-apps/*`. Everything else
 * asks here whether it runs inside the Tauri shell and reaches the shell
 * through these functions (the sync transport through `native/native-interop.ts`).
 */
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';

/** The runtime the UI is in, as songbird's `getPlatform()`: the Tauri shell or a plain browser tab. */
export type PlatformType = 'tauri' | 'headless';

let cached: PlatformType | null = null;

/** Tauri when the shell injected its bridge into this page. A framed page never is Maya's own window. */
export function detectPlatform(win: Pick<Window, 'top'> & { __TAURI_INTERNALS__?: unknown }): PlatformType {
  const framed = (() => {
    try {
      return win.top !== win;
    } catch {
      // A cross-origin parent is still a parent.
      return true;
    }
  })();
  return win.__TAURI_INTERNALS__ && !framed ? 'tauri' : 'headless';
}

export function getPlatform(): PlatformType {
  if (cached) return cached;
  cached = typeof window !== 'undefined' ? detectPlatform(window) : 'headless';
  return cached;
}

/** True when running inside the Tauri shell, desktop or phone. */
export function isTauri(): boolean {
  return getPlatform() === 'tauri';
}

/** True on a phone, or with `?layout=mobile` in a browser. */
export function isMobileShell(): boolean {
  if (typeof window === 'undefined') return false;
  const layout = new URLSearchParams(window.location.search).get('layout');
  if (layout === 'mobile') return true;
  if (layout === 'desktop') return false;
  return /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent);
}

/** Tauri internals — typed subset of the `__TAURI_INTERNALS__` global (`native/window.d.ts`). */
export interface TauriInternals {
  invoke: (cmd: string, args?: unknown) => Promise<unknown>;
}

/** Calls a Tauri command. */
export function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return tauriInvoke<T>(command, args);
}

/** Listens for a Tauri event; resolves with the unlisten function. */
export function listen<T>(event: string, handler: (payload: T) => void): Promise<() => void> {
  return tauriListen<T>(event, (e) => handler(e.payload));
}
