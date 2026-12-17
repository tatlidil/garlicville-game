import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Release builds forbid every network connection in the CSP (the dev server needs ws: for hot reload). */
const lockCsp = (): Plugin => ({
  name: 'lock-csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace("connect-src 'self' ws: http://localhost:*", "connect-src 'none'"),
});

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [lockCsp()],
  // No modulepreload polyfill: it uses fetch, which the release CSP (connect-src 'none') blocks on older iOS.
  build: { outDir: 'dist', target: 'es2022', modulePreload: { polyfill: false } },
});
