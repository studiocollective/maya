#!/usr/bin/env bash
# One bad fixture per hard rule (TIV-767): a clean fixture tree must pass
# utils/checks/check-hard-rules, and each single-file mutation must fail
# it with that rule's message. Bash 3.2-safe (macOS /bin/bash).
#
# Run: bash utils/checks/tests/test-hard-rules.sh
set -uo pipefail

TESTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CHECK="$TESTS_DIR/../check-hard-rules"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAILURES=0

base() {
  rm -rf "$TMP/tree"
  mkdir -p "$TMP/tree/lit_ui/components/atoms" "$TMP/tree/lit_ui/components/molecules" \
    "$TMP/tree/lit_ui/components/panels/a" "$TMP/tree/lit_ui/components/panels/b" \
    "$TMP/tree/lit_ui/data/controllers" "$TMP/tree/lit_ui/utils"
  printf '{\n  "dependencies": {\n    "lit-html": "^3.3.3"\n  }\n}\n' > "$TMP/tree/lit_ui/package.json"
  printf '{\n  "compilerOptions": {\n    "strict": true\n  }\n}\n' > "$TMP/tree/lit_ui/tsconfig.json"
  printf 'declare global {\n  interface HTMLElementTagNameMap {}\n}\nexport {};\n' > "$TMP/tree/lit_ui/components/tags.d.ts"
  printf "export const ok = 1;\n" > "$TMP/tree/lit_ui/utils/ok.ts"
  printf "@import 'tailwindcss';\n" > "$TMP/tree/lit_ui/index.css"
  printf '<meta http-equiv="Content-Security-Policy" content="default-src \x27self\x27; script-src \x27self\x27" />\n' > "$TMP/tree/lit_ui/index.html"
  (cd "$TMP/tree" && git init -q . && git add -A >/dev/null 2>&1)
}

run() { HARD_RULES_ROOT="$TMP/tree" bash "$CHECK" > "$TMP/out" 2>&1; }

# expect_fail <name> <message fragment> <file> <contents>
expect_fail() {
  base
  mkdir -p "$(dirname "$TMP/tree/$3")"
  printf '%s\n' "$4" > "$TMP/tree/$3"
  (cd "$TMP/tree" && git add -A >/dev/null 2>&1)
  if run; then
    echo "FAIL $1: the check passed"
    FAILURES=$((FAILURES + 1))
  elif ! grep -qF -- "$2" "$TMP/out"; then
    echo "FAIL $1: no \"$2\" in:"
    sed 's/^/    /' "$TMP/out"
    FAILURES=$((FAILURES + 1))
  else
    echo "ok   $1"
  fi
}

base
if run; then echo "ok   clean fixture passes"; else
  echo "FAIL clean fixture:"; sed 's/^/    /' "$TMP/out"; FAILURES=$((FAILURES + 1))
fi

base
printf 'public/wasm/\n' > "$TMP/tree/lit_ui/.gitignore"
mkdir -p "$TMP/tree/lit_ui/public/wasm"
printf 'export const generated = undefined as any;\n' > "$TMP/tree/lit_ui/public/wasm/mail_wasm_bg.wasm.d.ts"
(cd "$TMP/tree" && git add lit_ui/.gitignore)
if run; then echo "ok   ignored WASM declarations are skipped"; else
  echo "FAIL ignored WASM declarations:"; sed 's/^/    /' "$TMP/out"; FAILURES=$((FAILURES + 1))
fi

expect_fail deleted-dependency "declares a deleted dependency" lit_ui/package.json '{
  "dependencies": {
    "react": "^19.0.0"
  }
}'
expect_fail deleted-import "imports a deleted package" lit_ui/utils/a.ts "import { create } from 'zustand';"
expect_fail tier-nested-molecule "tier imports go down only" lit_ui/components/molecules/toolbar/a.ts "import { b } from '../../organisms/editor/b';"
expect_fail tsx "no .tsx/.jsx files" lit_ui/utils/a.tsx "export const a = 1;"
expect_fail lit-element "light-DOM HTMLElement subclasses only" lit_ui/components/atoms/a.ts "export class A extends LitElement {}"
expect_fail sb-tag "no sb-* tags" lit_ui/components/atoms/a.ts "export const t = '<sb-button>';"
expect_fail component-imports-state "imports the sync layer" lit_ui/components/atoms/a.ts "import { tabs } from '../../data/signals/ui/shell';"
expect_fail component-sends "belong in lit_ui/data/controllers" lit_ui/components/atoms/a.ts "export const go = (client: { send(c: string): void }) => client.send('x');"
expect_fail local-storage "no localStorage" lit_ui/utils/a.ts "export const read = () => localStorage.getItem('k');"
expect_fail inline-style "no style= in Lit templates" lit_ui/components/atoms/a.ts 'export const t = (w: number) => html`<box style=${`width:${w}px`}></box>`;'
expect_fail native-title "no native title= in Lit templates" lit_ui/components/atoms/a.ts 'export const t = html`<button title="Archive"></button>`;'
expect_fail controller-query "controllers never query into components" lit_ui/data/controllers/a.ts "export const find = (root: HTMLElement) => root.querySelector('x');"
expect_fail pub-sub "no subscribe/getSnapshot" lit_ui/utils/a.ts "export const store = { getSnapshot: () => 1 };"
expect_fail raw-command "no raw 'channel.command' strings" lit_ui/components/atoms/a.ts "export const cmd = 'git.status';"
expect_fail module-global "no browser globals at module load" lit_ui/utils/a.ts "export const width = window.innerWidth;"
expect_fail attribute-selector "no attribute-first selectors" lit_ui/components/atoms/a.css "[title] { color: red; }"
expect_fail tier-import "tier imports go down only" lit_ui/components/molecules/a.ts "import { b } from '../organisms/b';"
expect_fail panel-internals "no panel→panel internals" lit_ui/components/panels/a/a.ts "import { b } from '../b/b';"
expect_fail strict-tsconfig "must keep \"strict\": true" lit_ui/tsconfig.json '{ "compilerOptions": { "strict": false } }'
expect_fail ratchet-payload "ratchet payload-unknown" lit_ui/utils/a.ts "export interface E { payload: unknown }"
expect_fail ratchet-ts-escape "ratchet ts-escape" lit_ui/utils/a.ts "export const a = (1 as any) + 1;"
expect_fail stale-path "agent docs name a path that does not exist" AGENTS.md 'See `lit_ui/shell/App.tsx` for the shell.'
expect_fail unsafe-html "unsafeHTML only in files on" lit_ui/data/controllers/a.ts "export const t = unsafeHTML(text);"
expect_fail csp-missing "must carry a Content-Security-Policy" lit_ui/index.html '<title>Maya</title>'
expect_fail csp-inline "must not allow 'unsafe-inline'" lit_ui/index.html "<meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'self' 'unsafe-inline'\" />"
expect_fail lit-grammar-div "Lit component grammar" lit_ui/components/atoms/a.ts 'export const t = html`<div class="p-2"></div>`;'

expect_fail lit-grammar-undeclared-tag "is not declared" lit_ui/components/atoms/a.ts 'export const t = html`<toast-body></toast-body>`;'
expect_fail lit-grammar-untyped-box "has no HTMLElementTagNameMap entry" lit_ui/components/molecules/a.css 'fixture-box { display: block; }'

if [ "$FAILURES" -gt 0 ]; then
  echo "[test-hard-rules] $FAILURES failure(s)"
  exit 1
fi
echo "[test-hard-rules] ok"
