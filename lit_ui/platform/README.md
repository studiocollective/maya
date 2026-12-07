# platform

The thin layer between Mail and the machine it runs in, as in songbird's
`lit_ui/platform/`. `index.ts` is the only file that imports
`@tauri-apps/*`: it answers `isTauri()` and wraps the shell calls
(`invoke`, `listen`, WebView zoom). `native/` is the Tauri bridge (`native-interop.ts`; `window.d.ts` types the injected globals): the one
`native_invoke` command and the `mail:event` stream that
`data/sync/transports/bridge.ts` drives.

Allowed imports: `utils/**` and types from `data/signals`. Nothing here
renders, nothing here imports `components/`, and nothing here sends a
command. Command dispatch always goes through `send()` from
`data/sync/api.ts`. Root files stay few (kebab-case); anything more
belongs in a concept sub-folder.
