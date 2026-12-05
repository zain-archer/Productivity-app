import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import './build.mjs';
const vite = await createServer({ server: { host: '0.0.0.0', port: 5173 } });
await vite.listen();
const electron = spawn('node_modules/.bin/electron', ['.'], {
  stdio: 'inherit',
  env: { ...process.env, FOCUS365_DEV_URL: 'http://localhost:5173' },
});
electron.on('exit', () => {
  vite.close();
  process.exit();
});
