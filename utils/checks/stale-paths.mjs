// Stale-path gate (TIV-767): every repo path an agent doc names in
// backticks must exist. Covers AGENTS.md, README.md, docs/*.md and
// .agents/skills/**/*.md. A path is a backticked token that starts with a
// top-level repo directory; tokens with placeholders (`<`, `*`, `{`, `…`)
// are left alone, a `:line` suffix is stripped, and gitignored build outputs
// count as present.
//
// Run: node utils/checks/stale-paths.mjs  (HARD_RULES_ROOT for fixtures)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { songbirdDir } from '../lib/songbird-dir.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const ROOT = process.env.HARD_RULES_ROOT ? path.resolve(process.env.HARD_RULES_ROOT) : repoRoot;
const TOP = new Set(
  fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !['node_modules', '.git'].includes(e.name))
    .map((e) => e.name),
);

function docs() {
  const out = [];
  for (const f of ['AGENTS.md', 'REVIEW.md', 'README.md']) if (fs.existsSync(path.join(ROOT, f))) out.push(f);
  const walk = (dir) => {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith('.md')) out.push(rel);
    }
  };
  walk('docs');
  walk(path.join('.agents', 'skills'));
  return out;
}

// Build outputs (`builtins/graph/bin`, `public/wasm`) are named but gitignored.
const ignored = (rel) =>
  [rel, `${rel}/`].some((r) => spawnSync('git', ['check-ignore', '-q', r], { cwd: ROOT }).status === 0);

// `../songbird` is the songbird checkout (one level further up from a
// ticket's worktree): its paths are checked when it exists and reported as
// unverified when it doesn't.
const SONGBIRD = '../songbird';
const songbird = songbirdDir(ROOT);
let unverified = 0;

const bad = [];
for (const doc of docs()) {
  const lines = fs.readFileSync(path.join(ROOT, doc), 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/`([^`\s]+)`/g)) {
      let token = m[1].replace(/[),.;]+$/, '').replace(/:\d+(-\d+)?$/, '');
      if (/[<*{…$]/.test(token) || token.includes('://')) continue;
      const top = token.split('/')[0];
      if (token.startsWith(`${SONGBIRD}/`)) {
        token = token.replace(/\/$/, '');
        if (!songbird) unverified += 1;
        else if (!fs.existsSync(path.join(songbird, token.slice(SONGBIRD.length + 1)))) bad.push(`${doc}:${i + 1}: \`${token}\` does not exist`);
        continue;
      }
      if (!token.includes('/') || !TOP.has(top)) continue;
      token = token.replace(/\/$/, '');
      if (fs.existsSync(path.join(ROOT, token)) || ignored(token)) continue;
      bad.push(`${doc}:${i + 1}: \`${token}\` does not exist`);
    }
  });
}

if (bad.length) {
  for (const b of bad) console.log(b);
  process.exit(1);
}
if (unverified) console.error(`stale-paths: ${unverified} ../songbird path(s) unverified (no sibling songbird checkout)`);
