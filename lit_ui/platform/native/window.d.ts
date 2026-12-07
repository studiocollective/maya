/** Globals the native shell injects, typed once (songbird's `platform/native/window.d.ts`). */
interface Window {
  __TAURI_INTERNALS__?: import('../index').TauriInternals;
}
