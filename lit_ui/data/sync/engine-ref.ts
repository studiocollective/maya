/** The live SyncEngine (songbird's `engine-ref.ts`). */
import type { SyncEngine } from '@shared/data/sync/core/engine';
import type { CommandMap } from './commandMap';

let engine: SyncEngine<CommandMap> | null = null;

export function getSyncEngine(): SyncEngine<CommandMap> | null {
  return engine;
}

export function setSyncEngine(next: SyncEngine<CommandMap> | null): void {
  engine = next;
}
