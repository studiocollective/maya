/**
 * Sync — wiring (songbird's `initSyncEngine`): one SyncEngine from
 * songbird's app-neutral core, the backend transport, and Maya's
 * channels. Commands route to the channel whose generated catalog lists
 * them; pushes run through the engine to the channels' subscribers.
 */
import { SyncEngine } from '@shared/data/sync/core/engine';
import type { CommandMap } from './commandMap';
import type { Transport } from './types';
import { getSyncEngine, setSyncEngine } from './engine-ref';
import { createMayaChannel } from './channels/maya/commands';
import { MAYA_COMMAND_NAMES } from './channels/maya/catalog';
import { createSettingsChannel } from './channels/settings/commands';
import { SETTINGS_COMMAND_NAMES } from './channels/settings/catalog';

const OWNERS = new Map<string, string>(
  (
    [
      ['maya', MAYA_COMMAND_NAMES],
      ['settings', SETTINGS_COMMAND_NAMES],
    ] as const
  ).flatMap(([channel, names]) => names.map((command): [string, string] => [command, channel])),
);

/** A command's channel, from the catalogs; the lookup key is the full name, so it auto-forwards. */
function resolveCommand(command: string): [string, string] | undefined {
  const channel = OWNERS.get(command);
  return channel ? [channel, command] : undefined;
}

/** Installs a fresh engine over `transport`. */
export function initSyncEngine(transport: Transport): SyncEngine<CommandMap> {
  getSyncEngine()?.dispose();
  const engine = new SyncEngine<CommandMap>({ resolveCommand });
  engine.registerTransport(transport);
  engine.registerChannel(createMayaChannel(transport));
  engine.registerChannel(createSettingsChannel(transport));
  setSyncEngine(engine);
  return engine;
}
