#!/usr/bin/env bash
# Maya's iOS build: songbird's shared platforms/build-ios.sh (simulator,
# build, release, plugged-in device, device HMR) with Maya's crate, UI and
# port. `./build --ios [mode] [simulator name]`, modes as that script's:
#   ./build --ios                    the simulator Tauri picks, HMR
#   ./build --ios "iPhone 17 Pro"    that simulator, HMR
#   ./build --ios --sim              the same, on IOS_SIM (else iPhone 17 Pro)
#   ./build --ios --device           signed release .ipa, install and launch
#   ./build --ios --device-hot       plugged-in device, HMR over the LAN
#   ./build --ios --build | --release
#   ./build --ios --testflight       App Store build, uploaded to TestFlight
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"
# shellcheck source=../lib/songbird.sh
source "$ROOT_DIR/utils/lib/songbird.sh"

SONGBIRD_DIR="$(songbird_dir "$ROOT_DIR")" || {
  echo "build: no songbird checkout at ../songbird or ../../songbird" >&2
  exit 1
}
SHARED="$SONGBIRD_DIR/platforms/build-ios.sh"
if [[ ! -x "$SHARED" ]]; then
  echo "build: $SONGBIRD_DIR has no platforms/build-ios.sh; update it (songbird#1024)" >&2
  exit 1
fi

# The Vite port is this worktree's, so apps and worktrees run side by side:
# agent-headless.sh's offset (hash of the folder, 10-98) and Maya's slot in
# it (+70 UI), plus 5. IOS_VITE_PORT overrides it.
PWD_HASH=$(printf %s "$ROOT_DIR" | cksum | awk '{print $1}')
PORT_OFFSET=$(( (PWD_HASH % 89) + 10 ))
VITE_PORT="${IOS_VITE_PORT:-$((10000 + PORT_OFFSET * 100 + 75))}"

# An old run of this worktree (a crashed one, or a terminal since closed) can
# still hold the port, and --strictPort misses a holder on the other address
# family: the app would load a hung page. The port is this worktree's, so its
# own Vite and the Tauri run pointed at it are replaced; anything else stops
# the build. Same idea as ./build's stale-server reap.
free_vite_port() {
  local pid cwd own_ui own_pids=""
  own_ui="$(cd "$ROOT_DIR/lit_ui" && pwd -P)"
  for pid in $(lsof -nP -iTCP:"$VITE_PORT" -sTCP:LISTEN -t 2>/dev/null); do
    cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
    if [[ "$cwd" != "$own_ui" ]] || ! ps -o command= -p "$pid" | grep -q vite; then
      echo "build: port $VITE_PORT is held by pid $pid, which isn't this worktree's Vite." >&2
      echo "  Stop it, or use another port: IOS_VITE_PORT=<port> ./build --ios --sim" >&2
      exit 1
    fi
    echo "build: stopping this worktree's old Vite (pid $pid)"
    kill "$pid" 2>/dev/null || true
    own_pids="$own_pids $pid"
  done
  pkill -f "cargo-tauri.*localhost:$VITE_PORT" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    lsof -nP -iTCP:"$VITE_PORT" -sTCP:LISTEN -t >/dev/null 2>&1 || return 0
    sleep 0.3
  done
  # A hung Vite never handles the polite signal; only these pids, checked above.
  for pid in $own_pids; do
    echo "build: old Vite (pid $pid) ignored the stop; forcing it"
    kill -9 "$pid" 2>/dev/null || true
  done
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    lsof -nP -iTCP:"$VITE_PORT" -sTCP:LISTEN -t >/dev/null 2>&1 || return 0
    sleep 0.3
  done
  echo "build: port $VITE_PORT is still held after stopping the old Vite." >&2
  exit 1
}
free_vite_port

if [[ ! -d lit_ui/node_modules ]]; then
  (cd lit_ui && bun install)
fi

# TestFlight builds come from the repository's default branch unless TESTFLIGHT_BRANCH names
# another (empty skips the check); the launcher names no branch itself.
default_branch="$(git symbolic-ref -q --short refs/remotes/origin/HEAD 2>/dev/null || true)"
export TESTFLIGHT_BRANCH="${TESTFLIGHT_BRANCH-${default_branch#origin/}}"

# --sim names a simulator, so Tauri doesn't pick a plugged-in device over it.
args=()
for arg in "$@"; do
  if [[ "$arg" == --sim ]]; then
    args+=("${IOS_SIM:-iPhone 17 Pro}")
  else
    args+=("$arg")
  fi
done

exec "$SHARED" \
  --crate rust/crates/app/maya-mobile \
  --ui-dir lit_ui \
  --ui-build 'node ./node_modules/vite/bin/vite.js build' \
  --ui-dev "node ./node_modules/vite/bin/vite.js --host 0.0.0.0 --port $VITE_PORT --strictPort" \
  --ui-device-hot "node ./node_modules/vite/bin/vite.js --host 0.0.0.0 --port $VITE_PORT --strictPort" \
  --dev-url "http://localhost:$VITE_PORT" \
  ${args[@]+"${args[@]}"}
