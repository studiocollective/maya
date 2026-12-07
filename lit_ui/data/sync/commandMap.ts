/**
 * Sync — Command Map. Payload and answer maps for every typed command,
 * so `send('maya.send', {...})` is checked at compile time. Payloads come
 * from the Rust `defs.rs` enums via `bun run sync-types`; never
 * hand-write them here.
 */
import type { MayaCommands, MayaResults } from './channels/maya/commands';
import type { SettingsCommands, SettingsResults } from './channels/settings/commands';

export type CommandMap = MayaCommands & SettingsCommands;
export type ResultMap = MayaResults & SettingsResults;
export type CommandKey = keyof CommandMap & keyof ResultMap;

/** `send(cmd)` when the payload has no required fields, `send(cmd, payload)` otherwise. */
export type CommandArgs<K extends CommandKey> = Record<string, never> extends CommandMap[K]
  ? [payload?: CommandMap[K]]
  : [payload: CommandMap[K]];
