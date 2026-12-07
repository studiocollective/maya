# Maya

Ask anything. Maya answers, a second model says how sure the answer is,
and any reply opens its **points of view**: a contrarian view, a third
view, three related questions and web results, in a side thread you can
keep talking in. One app for the desktop and the iPhone.

This is the old Maya (React Native app + the Python backend in
`studiocollective/the-oracle`) rebuilt on the Tivra stack: a Rust engine
behind one sync dispatch, a Lit + signals UI over Songbird's chat, a
Tauri shell for macOS and iOS. Decision record: TIV-1088.

## Run it

Maya builds against the sibling Songbird checkout at `../songbird`
(`../../songbird` from a ticket's worktree). Nothing from it is copied
here.

```bash
./build                 # desktop: Vite + the native app, hot reload
./build --ios           # iPhone simulator, hot reload
./build --ios --build   # build the simulator app
./build --ios --device  # signed build on a plugged-in iPhone
./build --release       # the installable desktop app
MAYA_FIXTURE=1 ./build  # canned replies: no keys, no network
```

Keys: Maya needs an **OpenRouter** key for every voice, and an **Exa**
key for the web results (optional). Add them in the app under Settings.
On a Mac it also finds `openrouter-api-key` / `exa-api-key` in
`~/.tivra/settings.json`, then `OPENROUTER_API_KEY` / `EXA_API_KEY` in
the environment. A saved key is never sent back to the page.

Chats live in `~/.tivra/maya/maya.db` (`MAYA_DIR` moves it); on the
iPhone, in the app's own data folder. Nothing syncs between devices yet.

## Architecture

- **Engine** (`rust/crates/data/maya-sync`): a single
  `dispatch("channel.action", params)` is the only path between the UI
  and the backend, routed by songbird's `tivra-sync`. Each channel
  declares its commands and pushes with `sync_engine_definition!` in
  `defs.rs`; `./utils/sync-types` regenerates
  `lit_ui/data/sync/channels/<channel>/{defs,catalog}.ts` from them
  (commit the output with the Rust). Channels: `maya.*` and `settings.*`.
- **A turn** (`channels/maya/turn.rs`) runs on its own thread and reports
  through `maya:*` pushes. On the main line: Maya's streamed reply, then
  its confidence and (first exchange only) the chat's title, then a
  summary once the context passes 5000 tokens. Opening a reply's points
  of view makes them once: the contrarian and the third view stream into
  the side thread while the related questions and the web search run
  beside them. A message in a side thread gets Maya's answer and one of
  the other two voices.
- **Models** (`channels/maya/models.rs`): every voice streams from
  OpenRouter through songbird's `songbird-inference`; the web results
  come from Exa. `prompts.rs` holds each voice's prompt (the old
  backend's, word for word) and model.
- **Storage** (`store.rs`): the `Storage` trait, with `SqliteStore`
  (JSON rows) as the device's own. The sync Worker's store will be the
  second implementation.
- **UI** (`lit_ui/`): light-DOM Lit components that take props and emit
  events, each bound by one controller under `data/controllers/`; state
  is signals mirrored from Rust. The transcript and the prompt box are
  songbird's `<chat-messages>` and `<chat-composer>`; the mic and the
  reading voice are songbird's `voice-capture`, `speech` and
  `spoken-text`. Maya's own: `<maya-chat>`, `<points-of-view>`,
  `<chat-list>`, `<key-setup>`.
- **Shells**: `rust/crates/app/maya-app` (desktop, binary `maya`) and
  `rust/crates/app/maya-mobile` (iOS, over songbird's `tivra-mobile`),
  each one `native_invoke` command into `maya_sync::dispatch`.

## Voice

The composer's mic is push-to-talk: the recording goes to
`maya.transcribe` (an OpenRouter model that takes audio) and its words
land in the draft. The voice button reads each finished reply aloud with
the system voice. Hands-free conversation (the IDE's voice mode) is not
here yet: its session logic lives in the IDE and has to move to songbird
first.

## Check it

```bash
(cd lit_ui && bun run check && bun run test)
(cd rust && cargo test -p maya-sync --lib)
bash utils/checks/check-sync-types-parity   # after touching a defs.rs
```

## Not here yet

Sync between devices and share links (a Cloudflare Worker behind
`Storage`), sign-in, the old group chats and one-on-one bots, the import
of old chats from MongoDB, an app icon of its own (the icons are Mail's),
an updater, and the Org app mount.
