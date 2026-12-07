#!/usr/bin/env bash
# The ts-rs export tests that produce every generated TS binding under
# `lit_ui/data/sync/channels/` (`defs.ts` and `catalog.ts`). Sourced by
# `utils/sync-types` (regenerates in place) and
# `utils/checks/check-sync-types-parity` (regenerates into a temp dir and
# diffs against the tree), so the two cannot run different exports.
# Songbird's utils/lib/sync-types-exports.sh, for Maya's crate.
#
# One entry per crate: `<crate> <cargo test args…>`, run from `rust/` as
# `cargo test -p <crate> <args…> export_bindings --quiet`.
SYNC_TYPES_EXPORTS=(
  # Maya's channels: `{maya,settings}/defs.ts` and each one's `catalog.ts`.
  "maya-sync --lib"
)
