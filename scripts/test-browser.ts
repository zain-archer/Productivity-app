import fs from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
export function prepareBrowserLibraries() {
  if (process.platform !== 'linux') return;
  const target = path.resolve('.cache/chromium-libs');
  fs.mkdirSync(target, { recursive: true });
  const archive = path.join(target, 'al2023.tar');
  if (!fs.existsSync(path.join(target, 'lib/libnspr4.so'))) {
    fs.writeFileSync(
      archive,
      brotliDecompressSync(
        fs.readFileSync(path.resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br')),
      ),
    );
    execFileSync('tar', ['-xf', archive, '-C', target]);
    fs.unlinkSync(archive);
  }
  process.env.LD_LIBRARY_PATH = `${target}/lib:/tmp:${process.env.LD_LIBRARY_PATH || ''}`;
}
