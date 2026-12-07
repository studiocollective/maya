# Maya — Agent Guidelines

> For every AI coding agent in this repo (`CLAUDE.md` imports it). Every line here is loaded
> every session, so every line costs attention: this file holds what an agent must get right on
> any task. `README.md` says how Maya is built; how to review is `REVIEW.md`. The target is
> under 200 lines.

## What this repo is, and what it is for

Maya is an ask-anything chat app for the desktop and the iPhone: Maya answers, a second model
says how sure the answer is, and any reply opens its points of view (a contrarian view, a third
view, related questions, web results). It runs on Songbird's shell and UI: the Lit + signals UI
(`lit_ui/`, over songbird's chat transcript and composer) and the Rust workspace (`rust/`, with
`maya-sync` as the engine, `maya-app` the desktop Tauri shell and `maya-mobile` the iOS one). It
builds against the sibling Songbird checkout at `../songbird` (`../../songbird` from a ticket's
worktree), used as whatever it has checked out; nothing from songbird is cloned, copied or
committed here. The goal is one architecture across the Tivra apps, so a fix, a component or a
mechanism is written once, in songbird, and used everywhere; this repo earns its keep by being a
thin, faithful instance of that. We chose Rust and Lit for speed, and the product is judged
on it. The people here work through agents all day: they read the diff and the chat, not the
tool calls, and they correct the same mistakes often enough that §1 lists them.

## 0. Hard rules

Breaking one is a critical bug even when the checks are green. Each is one imperative, why, and
the gate that catches it (`utils/checks/check-hard-rules` for what a grep can see, `REVIEW.md` for
what a reader must; `utils/checks/tests/test-hard-rules.sh` holds one bad fixture per rule).

**Architecture**

1. **Copy songbird's architecture, never its code.** The `lit_ui/` tree (`components/`,
   `data/{controllers,signals,sync}`, `platform/`, `utils/`), `rust/crates/<category>/`, `utils/`,
   the channel shape and the checks are songbird's; a new piece goes at the twin path of its
   songbird counterpart and works the way that one does. The code is *referenced* through
   `@shared/…` and songbird's crates (named by version in `rust/Cargo.toml`, patched to the
   checkout by `~/.tivra-dev/.cargo/config.toml`), never pasted. A divergence says why in one
   line at the top of the file. Never edit songbird from here: a Maya need is an additive
   songbird PR. *Why:* a copy is a fork the core keeps fixing without you; a mechanism invented
   here is carried alone when songbird's moves. *Gate:* `check-hard-rules`; `REVIEW.md` Q3, Q4.
2. **Check songbird before you build anything:** `../songbird/lit_ui/components`,
   `lit_ui/utils`; reuse through `@shared/…`, extend it there, and only then build here with the
   one-line header. *Why:* songbird is larger and longer-tested and shares this architecture on
   purpose. *Gate:* `REVIEW.md` Q3.
3. **Rust owns state and logic; TypeScript renders and forwards.** Chats, replies, points of
   view, keys and preferences live in `maya-sync`; a controller binds signals into props and events into one
   command; it never sorts, joins, polls or decides. *Why:* two owners of one state is drift.
   *Gate:* the ratchets in `utils/checks/ratchets`; `REVIEW.md` Q4. **The round trip to copy:**
   the `maya` channel, from `rust/crates/data/maya-sync/src/channels/maya/defs.rs` through
   `lit_ui/data/sync/channels/maya/events.ts` and `lit_ui/data/signals/state/maya.ts` to
   `lit_ui/data/controllers/organisms/maya-chat.ts` and the component it binds.
4. **The fewest layers that work.** From the store to the pixel: channel, signal, controller,
   component. No wrapper around a wrapper, no adapter for one caller, no manager class, no
   "service" in TypeScript, no seam kept for a future that is not a ticket. Complexity when the
   third caller needs it, not before. *Why:* every layer is a place for state to be copied and
   for the next agent to get lost. *Gate:* `REVIEW.md` Q3 and Q4.
5. **Performance is the product.** Rust does the work; a render runs only for the signal that
   changed; nothing runs per frame, per keystroke or per poll that could run once or on an event;
   a list is keyed by entity id; anything on a hot path is measured before and after. *Why:* we
   chose Rust and Lit over heavier stacks for this. *Gate:* `REVIEW.md` Q5.
6. **Search before writing, in both repos.** Grep here, then `../songbird`, before adding a
   function, type, component or mechanism; extend what you find. *Why:* duplicates rot. *Gate:*
   `REVIEW.md` Q3.

**The protocol**

7. **One contract, one source.** Commands and events are declared in Rust with
   `sync_engine_definition!` in `rust/crates/data/maya-sync/src/channels/*/defs.rs`;
   `./utils/sync-types` regenerates `lit_ui/data/sync/channels/*/{defs,catalog}.ts`, committed with
   the Rust change and never hand-edited. *Why:* a hand-mirrored type compiles on both sides and
   fails at runtime. *Gate:* `check-sync-types-parity`.

**The UI**

8. **Light-DOM Lit: props in, events out, one controller twin.** `HTMLElement` +
   `render(template, this)`; no LitElement, Shadow DOM or React; a component takes props and emits
   `CustomEvent`s; the controller at the twin path under `lit_ui/data/controllers/` calls `send()`.
   No `<div>`, `style=` or native `title=` in templates. **The model pair:**
   `lit_ui/components/organisms/points-of-view.ts` and
   `lit_ui/data/controllers/organisms/points-of-view.ts`. *Why:* a component bound to state
   cannot be tested or reused. *Gate:* `check-hard-rules`, the Lit grammar check.
9. **Persistence is Rust's.** No `localStorage` / `sessionStorage`; chats live in `maya.db`
   behind `Storage` (`rust/crates/data/maya-sync/src/store.rs`), preferences go through
   `settings.save_preference`, and an API key only through `maya.set_key` (never read back). *Why:* a browser-local write is invisible to Rust and every other
   window. *Gate:* `check-hard-rules`.
10. **Icons from lucide, type from songbird's theme.** `icon(Name, size)`; every text size a
    `type-*` role; no hand-drawn SVG, raw `font-family` or font files. *Why:* a local glyph
    drifts from the core's. *Gate:* `check-hard-rules`.

**The code and the branch**

11. **Scannable: ~400 lines a file, ~80 a function, ~20 files a folder;** abstract at three call
    sites, not two. *Why:* agents and humans both reason worse about a long file; a premature
    abstraction is harder to delete than duplication. *Gate:* `REVIEW.md` Q4.
12. **Rebase, never merge.** `git fetch origin dev && git rebase origin/dev`, resolve per commit,
    `--force-with-lease`; a conflict that forces a real decision is asked in writing first.
    *Why:* a merge hides which side won.

## 1. How we work here

What the people here corrected most often, May to November, counted. An explicit ask overrides any.

- **A question gets an answer, not a change.** "Why is X", "should we", "can we", a ticket written
  as questions: diagnose or weigh the options in prose, with a recommendation, and stop. Edit only
  when told; "continue" on such a thread means keep talking, not start building.
- **Keep it simple.** The simplest code that works; complexity when it is necessary, not
  pre-emptively. If the design needs a paragraph to justify, it is too much.
- **Write plainly.** Short words, short sentences, short paragraphs; write the way you talk; no
  jargon, no analogy; lead with the answer; make it clear what you want the reader to do
  (www.ashu.xyz/ogilvy, all but its last point). An open question to the user is one short line,
  with your recommendation.
- **Stay on this ticket, this worktree, this branch.** No new branch, worktree, ticket or PR
  unless asked; a follow-up is a comment on the ticket. Work for a ticket lives in
  `<folder>/maya-worktrees/<ticket>`; never branch, switch or commit in the shared checkout, nor in
  `~/.tivra-dev/songbird`, which every worktree builds against.
- **The user builds and launches.** Never run `./build` or a cargo build to look at a UI change.
  Read `.context/logs/native-latest.log` (or `ios-latest.log`); if it needs eyes, ask for a screenshot. Unit tests and a scoped
  `cargo check` are fine.
- **Verify what changed, once; do not over-run cargo.** Vitest for the files the change reaches,
  one scoped `cargo check -p <crate> --message-format=short` at the end of a batch, in the
  background, never beside the user's build, nothing re-run when nothing changed. The pre-push
  hook and CI run the rest: that is what they are for, and the agentic loop stays short.
- **Do the work in this session.** No subagents for search or code; grep and read inline.
- **Finish what was asked.** Do not stop midway to ask "shall I continue". When a decision is the
  user's, ask it in one line and keep going on everything that does not depend on it. Numbered
  asks get numbered answers, every number.
- **Stuck means one short question**, not a harness, a second checkout or a long investigation;
  and read the log before theorizing.
- **What should outlive the session goes in the ticket, a spec or a check**, not in an agent's
  private memory. **Say what you did not run**; UI behaviour needs a browser run.

## 2. The map

| Where | What |
|---|---|
| `lit_ui/` | the UI: `components/`, `data/{controllers,signals,sync}`, `platform/`, `utils/` |
| `rust/crates/data/maya-sync/` | the engine: the `maya` and `settings` channels, the store, the prompts |
| `rust/crates/app/maya-app/`, `maya-mobile/` | the desktop Tauri shell; the iOS one |
| `utils/` | `checks/` (hard rules, sync-types parity, stale paths), `sync-types`, `build/build-ios.sh`, `lib/songbird*` |

A reply never needs a key in a test: `MAYA_FIXTURE=1` (and every unit test) answers from canned
replies with no network (`channels/maya/models.rs`). The prompts are the old Python backend's,
word for word (`channels/maya/prompts.rs`); change one on purpose, not in passing.

Songbird: `../songbird`, used as checked out; `lit_ui/tsconfig.json`'s `paths` says where
`@shared` points. Its specs that bind this repo: `../songbird/docs/spec/sibling-app-reuse.md`,
`../songbird/docs/spec/state-architecture.md`, `../songbird/docs/spec/agent-guardrails.md`.

## 3. Build, test, verify

```bash
(cd lit_ui && bun run check && bun run test -- <path>)    # Bun only; never `bun test`
(cd rust && cargo check -p maya-sync --tests --message-format=short)   # one crate, backgrounded
(cd rust && cargo test -p maya-sync --lib channels::maya)             # the channel over the fixture
bash utils/checks/check-hard-rules && bash utils/checks/check-sync-types-parity
```

After touching a `defs.rs`, run `./utils/sync-types` and commit the regenerated bindings with it.
The full set before a push is in `README.md`; the pre-push hook runs the cheap gates.

## 4. Before you say "done"

- [ ] Each hard rule above, read against the diff, not from memory.
- [ ] Nothing in the diff exists already here or in `../songbird` (Rules 2, 6); no logic moved into
      TypeScript (3); no layer a ticket did not need (4); every new command or event is in a
      `defs.rs` with its TS regenerated (7).
- [ ] The checks for what changed passed; what was not run is named. The report leads with the
      outcome, answers every numbered ask, and raises no PR, ticket or branch that was not asked for.

## 5. Branches and PRs

`dev` is the GitHub default and the branch work lands on, the same as in songbird and ide; `main`
is reserved for releases. Name branches after their Linear ticket
(`tiv-1088-rebuild-maya-on-the-tivra-stack-rust-lit-tauri`) and cut them from `origin/dev`; PRs target `dev`. Nothing
outside this repo names a branch.
