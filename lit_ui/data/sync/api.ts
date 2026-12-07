/**
 * Sync — the public API (songbird's `api.ts`): `send()` dispatches one
 * command through the SyncEngine. Maya has no optimistic edits yet: every
 * change arrives back as a `maya:*` push.
 */
import type { CommandArgs, CommandKey, CommandMap, ResultMap } from './commandMap';
import { getSyncEngine } from './engine-ref';

/** Rejects until `initSyncEngine` has run. */
export function send<K extends CommandKey>(command: K, ...args: CommandArgs<K>): Promise<ResultMap[K]> {
  const engine = getSyncEngine();
  if (!engine) return Promise.reject(new Error('no Maya backend yet'));
  return engine.send(command, (args[0] ?? {}) as CommandMap[K]) as Promise<ResultMap[K]>;
}
