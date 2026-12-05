import fs from 'node:fs';
import {initWasm,Resvg} from '@resvg/resvg-wasm';
await initWasm(fs.readFileSync('node_modules/@resvg/resvg-wasm/index_bg.wasm'));
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" rx="57" fill="#16836b"/><g fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"><path d="M78 128V83a24 24 0 1 1 24-24v138a24 24 0 1 1-24-24h100a24 24 0 1 1-24 24V59a24 24 0 1 1 24 24H78"/><path d="M78 128h100"/></g></svg>';
const renderer=new Resvg(svg);const image=renderer.render();const png=Buffer.from(image.asPng());image.free();renderer.free();fs.writeFileSync('public/icon.png',png);fs.writeFileSync('public/icon.svg',svg);
const header=Buffer.alloc(22);header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);header[6]=0;header[7]=0;header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);fs.writeFileSync('public/icon.ico',Buffer.concat([header,png]));
