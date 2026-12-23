import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// Compile the same React book for file://. No Vite runtime, API client or remote assets.
function offlineReader() {
  const id = 'virtual:memoir-reader';
  const directory = fileURLToPath(new URL('./src/features/memoir/', import.meta.url));
  return {
    name: 'memoir-reader',
    resolveId(name) { if (name === id) return '\0' + id; },
    async load(name) {
      if (name !== '\0' + id) return;
      const result = await build({
        absWorkingDir: directory, entryPoints: ['offlineReader.tsx'], outdir: 'reader',
        write: false, bundle: true, format: 'iife', minify: true, jsx: 'automatic',
        metafile: true, define: { 'process.env.NODE_ENV': '"production"' },
        plugins: [{
          name: 'offline-only',
          setup(builder) {
            builder.onResolve({ filter: /^\.\/MemoirEntryArt$/ }, () => ({ path: directory + 'OfflineEntryArt.tsx' }));
            builder.onResolve({ filter: /^\.\/ExportDialog$/ }, () => ({ path: 'dialog', namespace: 'offline' }));
            builder.onLoad({ filter: /^dialog$/, namespace: 'offline' }, () => ({ contents: 'export const ExportDialog = () => null;' }));
            // An exported book already has a title. Keep the online API client out of file://.
            builder.onResolve({ filter: /^\.\/memoirApi$/ }, () => ({ path: 'titles', namespace: 'offline' }));
            builder.onLoad({ filter: /^titles$/, namespace: 'offline' }, () => ({
              contents: 'export const suggestMemoirBookTitles = async () => ({ titles: [] });',
            }));
          },
        }],
      });
      for (const file of Object.keys(result.metafile.inputs)) {
        if (!file.includes('node_modules') && !file.startsWith('offline:')) this.addWatchFile(directory + file);
      }
      const output = ext => result.outputFiles.find(f => f.path.endsWith(ext)).text;
      return 'export const reader = ' + JSON.stringify({js: output('.js'), css: output('.css')});
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineReader()],
});
