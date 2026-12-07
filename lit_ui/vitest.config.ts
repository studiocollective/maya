import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { songbirdDedupe, songbirdInternalAlias, songbirdUi } from './vite.config';

// Not the app's vite config: no Tailwind. Components and controllers
// run under jsdom; `.css` imports are stubbed by vitest's default `css: false`.
export default defineConfig({
  plugins: [songbirdInternalAlias],
  resolve: { dedupe: songbirdDedupe, alias: { '@shared': songbirdUi, 'signal-polyfill': path.join(songbirdUi, 'utils/signals/tc39.ts') } },
  server: { fs: { allow: [import.meta.dirname, songbirdUi] } },
  test: {
    include: ['**/*.test.ts'],
    environment: 'jsdom',
  },
});
