// `bun utils/lib/songbird-dir.test.mjs`: the ticket's songbird worktree wins, the main checkout is
// the fallback, the link follows it both ways and Cargo always points at the checkout in use.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { linkTicketSongbird, mainSongbird, songbirdDir, ticketSongbird } from './songbird-dir.mjs';

const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'songbird-dir-')));
const checkout = (dir) => {
  fs.mkdirSync(path.join(dir, 'lit_ui/components'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'rust/crates/data/tivra-sync'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'rust/crates/data/tivra-sync/Cargo.toml'), '');
};
const main = path.join(folder, 'songbird');
const ticket = path.join(folder, 'songbird-worktrees/DAW-1');
const repo = path.join(folder, 'maya-worktrees/DAW-1');
const other = path.join(folder, 'maya-worktrees/DAW-2');
const link = path.join(repo, '.context/songbird');
const cargo = path.join(repo, '.cargo/config.toml');
checkout(main);
fs.mkdirSync(repo, { recursive: true });
fs.mkdirSync(other, { recursive: true });

try {
  // No ticket worktree: the main checkout, no link, Cargo on the main checkout's crates it has.
  assert.equal(songbirdDir(repo), main);
  assert.equal(linkTicketSongbird(repo), null);
  assert.equal(fs.existsSync(path.join(repo, '.context')), false);
  assert.match(fs.readFileSync(cargo, 'utf8'), /tivra-sync = \{ path = "\.\.\/\.\.\/songbird\/rust\/crates\/data\/tivra-sync" \}/);
  assert.equal(fs.readFileSync(cargo, 'utf8').includes('tivra-mcp'), false);

  // One appears: it wins for its ticket only, link and Cargo alike.
  checkout(ticket);
  assert.equal(songbirdDir(repo), ticket);
  assert.equal(songbirdDir(other), main);
  assert.equal(mainSongbird(repo), main);
  assert.equal(linkTicketSongbird(repo), ticket);
  assert.equal(fs.realpathSync(link), ticket);
  assert.match(fs.readFileSync(cargo, 'utf8'), /"\.\.\/\.\.\/songbird-worktrees\/DAW-1\/rust\/crates\/data\/tivra-sync"/);

  // Running again changes nothing.
  const before = fs.statSync(cargo).mtimeMs;
  linkTicketSongbird(repo);
  assert.equal(fs.statSync(cargo).mtimeMs, before);

  // It goes: the link clears, Cargo goes back to the main checkout.
  fs.rmSync(ticket, { recursive: true });
  assert.equal(linkTicketSongbird(repo), null);
  assert.throws(() => fs.lstatSync(link));
  assert.match(fs.readFileSync(cargo, 'utf8'), /"\.\.\/\.\.\/songbird\/rust/);

  // What ./build wrote before this script owned the file is replaced; a hand-written one is kept.
  checkout(ticket);
  fs.writeFileSync(cargo, '# Written by utils/lib/songbird.sh (./build): old\n[patch.crates-io]\n');
  linkTicketSongbird(repo);
  assert.match(fs.readFileSync(cargo, 'utf8'), /songbird-worktrees\/DAW-1/);
  fs.writeFileSync(cargo, '[patch.crates-io]\n');
  fs.rmSync(link);
  fs.mkdirSync(link, { recursive: true });
  linkTicketSongbird(repo);
  assert.equal(fs.readFileSync(cargo, 'utf8'), '[patch.crates-io]\n');
  assert.equal(fs.lstatSync(link).isDirectory(), true);

  // A main checkout, or songbird's own worktree, has no ticket to follow.
  assert.equal(ticketSongbird(path.join(folder, 'maya')), null);
  assert.equal(ticketSongbird(ticket), null);
  console.log('songbird-dir: ok');
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
