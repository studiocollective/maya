import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import ts from 'typescript';
import { linkTicketSongbird } from '../utils/lib/songbird-dir.mjs';

// The shared Lit design system (today the songbird checkout's lit_ui, at
// ../songbird or, from a ticket's worktree, ../../songbird) is imported as
// `@shared/…`, nothing vendored. tsconfig.json's `paths` is the one
// definition of where `@shared` points; this takes the first that exists,
// as TypeScript does.
// Songbird's own `@/…` imports keep resolving inside it, and bare imports
// from it resolve against this app's node_modules (the checkout's own
// node_modules aren't used, and a second signal-polyfill would split the
// signal graph).
linkTicketSongbird(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const tsconfig = ts.readConfigFile(path.resolve(import.meta.dirname, 'tsconfig.json'), ts.sys.readFile).config;
const foundUi = (tsconfig.compilerOptions.paths['@shared/*'] as string[])
  .map((entry) => path.resolve(import.meta.dirname, entry.replace(/\/\*$/, '')))
  .filter((dir) => fs.existsSync(path.join(dir, 'components')))
  .map((dir) => fs.realpathSync(dir))[0];
if (!foundUi) {
  throw new Error('maya: no songbird at ../songbird or ../../songbird. Clone songbird next to this repo (../songbird).');
}
export const songbirdUi: string = foundUi;

const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'));
export const songbirdDedupe = Object.keys(pkg.dependencies);

export const songbirdInternalAlias: Plugin = {
  name: 'maya:songbird-internal-alias',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!source.startsWith('@/') || !importer) return null;
    if (!path.normalize(importer).startsWith(songbirdUi + path.sep)) return null;
    return this.resolve(path.join(songbirdUi, source.slice(2)), importer, { skipSelf: true });
  },
};

const FONT_TYPES: Record<string, string> = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Songbird's theme `fonts.css` declares its faces at absolute `/fonts/…`
// URLs, served from songbird's `lit_ui/tooling/public/`. This app has no
// copy of that tree, so without this every brand face 404s and falls back
// to system type: dev serves `/fonts/*` straight from the checkout, and the
// build emits just the files `fonts.css` references.
const fontsDir = path.join(songbirdUi, 'tooling', 'public', 'fonts');
const songbirdFonts: Plugin = {
  name: 'maya:songbird-fonts',
  configureServer(server) {
    server.middlewares.use('/fonts', (req, res, next) => {
      const rel = decodeURIComponent((req.url ?? '').split('?')[0]);
      const file = path.join(fontsDir, rel);
      const type = FONT_TYPES[path.extname(file).toLowerCase()];
      if (!type || !file.startsWith(fontsDir + path.sep) || !fs.existsSync(file)) return next();
      res.setHeader('Content-Type', type);
      fs.createReadStream(file).pipe(res);
    });
  },
  generateBundle() {
    const css = fs.readFileSync(path.join(songbirdUi, 'components', 'theme', 'fonts.css'), 'utf8');
    const referenced = new Set(
      [...css.matchAll(/url\(['"]?\/fonts\/([^'")]+)['"]?\)/g)].map((m) => decodeURIComponent(m[1])),
    );
    for (const rel of referenced) {
      const file = path.join(fontsDir, rel);
      if (fs.existsSync(file))
        this.emitFile({ type: 'asset', fileName: `fonts/${rel}`, source: fs.readFileSync(file) });
      else this.warn(`songbird font missing: ${file}`);
    }
  },
};

export default defineConfig({
  plugins: [songbirdInternalAlias, songbirdFonts, tailwindcss()],
  server: { fs: { allow: [import.meta.dirname, songbirdUi] } },
  resolve: {
    alias: { '@shared': songbirdUi, 'signal-polyfill': path.join(songbirdUi, 'utils/signals/tc39.ts') },
    dedupe: songbirdDedupe,
  },
});
