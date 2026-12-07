/**
 * Sync — core type definitions. Maya's counterpart to songbird's
 * `lit_ui/data/sync/types.ts`, reduced to what its channels need: the
 * command-map extractor, and the engine's own channel, transport and
 * subscriber types.
 */

/** `{ command: "a.b", x } | …` → `{ "a.b": { x } }`. */
export type ExtractCommands<T extends { command: string }> = {
  [K in T['command']]: NullableOptional<Omit<Extract<T, { command: K }>, 'command'>>;
};

/** A Rust `Option<T>` field arrives as `T | null`; serde reads a missing key as `None`. */
type NullableKeys<T> = { [K in keyof T]-?: null extends T[K] ? K : never }[keyof T];
type NullableOptional<T> = Omit<T, NullableKeys<T>> & Partial<Pick<T, NullableKeys<T>>>;

export type { Subscriber, SyncChannel, Transport, UpdateSource } from '@shared/data/sync/core/types';
