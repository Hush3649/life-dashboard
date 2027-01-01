import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "preview" makes one self-contained HTML file. The normal build makes the installable app.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    preact(),
    ...(mode === 'preview'
      ? [viteSingleFile(), { name: 'strip-app-head', enforce: 'pre' as const, transformIndexHtml: (h: string) => h.replace(/<!--app-only-->[\s\S]*?<!--\/app-only-->/g, '') }]
      : []),
  ],
  publicDir: mode === 'preview' ? false : 'public',
  build: { outDir: mode === 'preview' ? 'dist-preview' : 'dist', target: 'es2022', ...(mode !== 'preview' && { rollupOptions: { input: ['index.html', 'tv.html'] } }) },
  test: { environment: 'node' },
}) as never);
