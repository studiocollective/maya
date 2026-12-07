# The songbird checkout Maya builds against, for ./build and the scripts
# (sourced). It is the ticket's own songbird worktree
# (<folder>/songbird-worktrees/<ticket>) when this is
# <folder>/maya-worktrees/<ticket> and one exists, else ../songbird beside this
# repo, else ../../songbird, the workspace folder's checkout as seen from a
# ticket's worktree. utils/lib/songbird-dir.mjs is the same lookup for the Node
# scripts, and keeps the two gitignored files that tell tsc, Tailwind and Cargo
# the answer; lit_ui/tsconfig.json's `paths` lists all three places.

# Whether $1 is a whole checkout, UI and crates: a stray partial tree must not
# hide the real one further up. (Not git: CI's is a download.)
is_songbird_checkout() {
  [[ -d "$1/lit_ui/components" && -f "$1/rust/crates/data/tivra-sync/Cargo.toml" ]]
}

# Prints the workspace folder's checkout for the repository at $1, or fails.
main_songbird_dir() {
  local up dir
  for up in .. ../..; do
    dir="$(cd "$1/$up" 2>/dev/null && pwd -P)/songbird"
    if is_songbird_checkout "$dir"; then
      # Physical, so a checkout reached through a link compares equal to --songbird-from.
      (cd "$dir" && pwd -P)
      return 0
    fi
  done
  return 1
}

# Prints the checkout to build against for the repository at $1, or fails.
songbird_dir() {
  local root parent ticket
  root="$(cd "$1" 2>/dev/null && pwd -P)" || return 1
  parent="$(basename "$(dirname "$root")")"
  if [[ "$parent" == *-worktrees && "$parent" != songbird-worktrees ]]; then
    ticket="$(dirname "$(dirname "$root")")/songbird-worktrees/$(basename "$root")"
    if is_songbird_checkout "$ticket"; then
      (cd "$ticket" && pwd -P)
      return 0
    fi
  fi
  main_songbird_dir "$root"
}

# Cargo path dependencies can't fall back between two places, so
# rust/Cargo.toml names songbird's crates by version and a gitignored
# .cargo/config.toml at the repo root ($1) patches them to the checkout in
# use: the ticket's songbird worktree, else the folder's. One writer,
# utils/lib/songbird-dir.mjs (vite.config.ts and `bun run check` run it too,
# so a worktree added after ./build is picked up); $2 is accepted for the
# callers that still pass the checkout, and ignored.
write_songbird_cargo_config() {
  bun "$1/utils/lib/songbird-dir.mjs"
}
