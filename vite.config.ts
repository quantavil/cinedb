import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite-plus';

/** Emit /sw.js with the list of built files to precache. ~10 lines instead of a PWA plugin. */
const serviceWorker = () => ({
  name: 'precache-sw',
  generateBundle(_: unknown, bundle: Record<string, unknown>) {
    const files = [
      '/',
      '/manifest.webmanifest',
      '/icon.svg',
      '/icon-192.png',
      '/fonts/barlow-condensed-500.woff2',
      '/fonts/barlow-condensed-600.woff2',
      ...Object.keys(bundle).map((f) => `/${f}`),
    ];
    const read = (path: string) => readFileSync(new URL(path, import.meta.url));
    const src = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
    // Built assets carry a hash in their name; the page and public files do not, so their contents count too.
    const hash = createHash('sha1').update(files.join()).update(src).update(read('./index.html'));
    for (const f of files.slice(1)) if (!(f.slice(1) in bundle)) hash.update(read(`./public${f}`));
    const version = hash.digest('hex').slice(0, 12);
    (this as any).emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: src.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version),
    });
  },
});

export default defineConfig({
  oxc: { jsx: { importSource: 'preact' } },
  plugins: [serviceWorker()],
  lint: { options: { typeAware: true, typeCheck: true } },
  fmt: {
    singleQuote: true,
    printWidth: 120,
    ignorePatterns: ['data/**', 'AGENTS.md', 'README.md', 'dist/**', 'test-results/**', 'playwright-report/**'],
  },
});
