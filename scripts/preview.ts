import express from 'express';
import path from 'node:path';
import { Store } from '../src/main/database';
import { errorMessage } from '../src/shared/errors';
import { Service } from '../src/main/service';
import { commands, type Command } from '../src/shared/domain';
const store = await Store.open(
  path.resolve(process.env.FOCUS365_DATA_DIR || '.preview-data', 'focus365.sqlite'),
  path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'),
);
const service = new Service(store);
const app = express();
app.use(express.json({ limit: '2mb' }));
app.post('/api/request', async (req, res) => {
  try {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) {
      res.status(403).json({ error: 'Origin rejected' });
      return;
    }
    const command = req.body.command as Command;
    if (!Object.hasOwn(commands, command)) throw new Error('Unknown command');
    if (
      command.startsWith('data.') ||
      ['wallpaper.apply', 'wallpaper.restore', 'wallpaper.generate'].includes(command)
    )
      throw new Error(
        'This operation uses native file dialogs or Windows integration. Open the installed desktop application to continue.',
      );
    const result = await service.execute(command, req.body.input ?? {});
    res.json({ result });
  } catch (e) {
    res.status(400).json({ error: errorMessage(e) });
  }
});
const timer = setInterval(() => {
  try {
    service.tick();
  } catch (e) {
    console.error(e);
  }
}, 1000);
app.listen(Number(process.env.FOCUS365_API_PORT || 4318), '0.0.0.0', () =>
  console.log('Local preview data service ready'),
);
process.on('SIGTERM', () => {
  clearInterval(timer);
  store.close();
  process.exit(0);
});
