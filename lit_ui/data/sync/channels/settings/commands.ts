/** Sync — Settings channel: the preferences the UI keeps across launches, in Rust's store. */
import type { ExtractCommands, SyncChannel, Transport } from '../../types';
import type { SettingsCommand } from './defs';

export type SettingsCommands = ExtractCommands<SettingsCommand>;

export interface SettingsResults {
  'settings.load_preference': { value: string | null };
  'settings.save_preference': Record<string, never>;
}

/** Request/response only: Rust pushes nothing on this channel. */
export function createSettingsChannel(transport: Transport): SyncChannel<never> {
  return {
    id: 'settings',
    authority: 'rust',
    echo: { strategy: 'none' },
    persistence: { type: 'none', debounceMs: 0 },
    inboundTransport: transport,
    outboundTransport: transport,
    events: [],
    subscribers: [],
  };
}
