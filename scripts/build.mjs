import fs from 'node:fs';
import { build } from 'esbuild';
await build({
  entryPoints: ['src/main/index.ts'],
  outfile: 'dist-electron/main.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: [
    'electron',
    'sql.js',
    'kokoro-js',
    '@huggingface/transformers',
    'onnxruntime-node',
    'phonemizer',
  ],
  sourcemap: true,
});
await build({
  entryPoints: ['src/preload/index.ts'],
  outfile: 'dist-electron/preload.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
});

// Development needs Vite's WebSocket; packaged renderer has no network capability.
const html = fs
  .readFileSync('dist/index.html', 'utf8')
  .replace("connect-src 'self' ws:", "connect-src 'self'");
fs.writeFileSync('dist/index.html', html);
