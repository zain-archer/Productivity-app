import fs from 'node:fs';
import path from 'node:path';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
let ready: Promise<void> | undefined;
export async function renderPng(
  svg: string,
  wasmFile: string,
  fontDirectory: string,
): Promise<Uint8Array> {
  ready ??= initWasm(fs.readFileSync(wasmFile));
  await ready;
  const fonts = ['DejaVuSans.ttf', 'DejaVuSerif.ttf', 'DejaVuSansMono.ttf'].map((f) =>
    fs.readFileSync(path.join(fontDirectory, f)),
  );
  if (process.platform === 'win32')
    for (const name of ['segoeui.ttf', 'georgia.ttf', 'consola.ttf']) {
      const file = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', name);
      if (fs.existsSync(file)) fonts.push(fs.readFileSync(file));
    }
  const renderer = new Resvg(svg, {
    font: {
      fontBuffers: fonts,
      defaultFontFamily: 'DejaVu Sans',
      sansSerifFamily: 'DejaVu Sans',
      serifFamily: 'DejaVu Serif',
      monospaceFamily: 'DejaVu Sans Mono',
    },
  });
  try {
    const image = renderer.render();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  } finally {
    renderer.free();
  }
}
