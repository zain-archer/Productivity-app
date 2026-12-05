import { Voice } from './voice';
import type { voiceCommands } from '../shared/voice';
import { Assistant } from './assistant';
import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Notification,
  Menu,
  screen,
  shell,
  clipboard,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Store } from './database';
import { errorMessage } from '../shared/errors';
import { renderPng } from './rasterize';
import { Service } from './service';
import { commands, type Command } from '../shared/domain';
import { wallpaperSvg, getWindowsWallpaper, setWindowsWallpaper } from './wallpaper';
let window: BrowserWindow | null = null,
  store: Store | undefined,
  service: Service,
  assistant: Assistant | undefined,
  voice: Voice | undefined,
  heartbeat: ReturnType<typeof setInterval> | undefined,
  wallpaperTimeout: ReturnType<typeof setTimeout> | undefined;
let wallpaperBusy = false;
let microphoneLeaseUntil = 0;
const userData = () => process.env.FOCUS365_DATA_DIR || app.getPath('userData');
function log(error: unknown) {
  const message = `${new Date().toISOString()} ${error instanceof Error ? error.stack : String(error)}\n`;
  console.error(message);
  try {
    fs.mkdirSync(userData(), { recursive: true });
    fs.appendFileSync(path.join(userData(), 'focus365.log'), message);
  } catch (e) {
    console.error('Logging failed', e);
  }
}
function surface(error: unknown) {
  log(error);
  if (window && !window.isDestroyed()) window.webContents.send('focus:changed');
  dialog.showErrorBox('FOCUS 365', error instanceof Error ? error.message : String(error));
}
process.on('uncaughtException', surface);
process.on('unhandledRejection', surface);
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app
    .whenReady()
    .then(async () => {
      try {
        app.setAppUserModelId('com.focus365.desktop');
        const wasm = app.isPackaged
          ? path.join(process.resourcesPath, 'sql-wasm.wasm')
          : path.join(app.getAppPath(), 'node_modules/sql.js/dist/sql-wasm.wasm');
        store = await Store.open(path.join(userData(), 'focus365.sqlite'), wasm);
        service = new Service(store);
        assistant = new Assistant(service.notebook);
        const voiceResources = app.isPackaged
          ? path.join(process.resourcesPath, 'voice')
          : path.join(app.getAppPath(), 'native-voice');
        voice = new Voice(
          store,
          path.join(userData(), 'speech-models'),
          path.join(voiceResources, 'whisper-cli.exe'),
          app.isPackaged
            ? path.join(voiceResources, 'speech-worker.mjs')
            : path.join(app.getAppPath(), 'scripts/speech-worker.mjs'),
          app.isPackaged
            ? path.join(voiceResources, 'espeak/espeak-ng.js')
            : path.join(
                app.getAppPath(),
                'node_modules/@echogarden/espeak-ng-emscripten/espeak-ng.js',
              ),
        );
        service.beforeImport = () => {
          if (voice?.status().busy)
            throw new Error('Finish or cancel the current voice operation before replacing data.');
          if (assistant?.isBusy())
            throw new Error(
              'Stop the assistant reply or model download before replacing your data',
            );
        };
        assistant.onEvent = (event) => {
          if (window && !window.isDestroyed()) window.webContents.send('focus:chat', event);
        };
        const entry = path.join(__dirname, '../dist/index.html');
        const devUrl = process.env.FOCUS365_DEV_URL
          ? new URL(process.env.FOCUS365_DEV_URL).href
          : undefined;
        // Respect logical pixels / Windows display scaling on laptop screens.
        const workArea = screen.getPrimaryDisplay().workAreaSize;
        window = new BrowserWindow({
          width: Math.min(1440, workArea.width),
          height: Math.min(960, workArea.height),
          minWidth: Math.min(980, workArea.width),
          minHeight: Math.min(700, workArea.height),
          backgroundColor: '#f6f8fa',
          title: 'FOCUS 365',
          icon: path.join(__dirname, '../dist/icon.png'),
          webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            backgroundThrottling: false,
          },
        });
        Menu.setApplicationMenu(null);
        const trustedMedia = (contents: Electron.WebContents | null) =>
          !!window && contents === window.webContents;
        window.webContents.session.setPermissionRequestHandler(
          (contents, permission, callback, details) => {
            callback(
              permission === 'media' &&
                trustedMedia(contents) &&
                details.isMainFrame &&
                details.requestingUrl === (devUrl || pathToFileURL(entry).href) &&
                'mediaTypes' in details &&
                !!details.mediaTypes?.length &&
                details.mediaTypes.every((type) => type === 'audio') &&
                Date.now() < microphoneLeaseUntil,
            );
          },
        );
        window.webContents.session.setPermissionCheckHandler(
          (contents, permission, _origin, details) =>
            permission === 'media' &&
            trustedMedia(contents) &&
            details.mediaType === 'audio' &&
            Date.now() < microphoneLeaseUntil &&
            details.isMainFrame &&
            details.requestingUrl === (devUrl || pathToFileURL(entry).href),
        );
        window.webContents.on('will-prevent-unload', (event) => {
          const response = dialog.showMessageBoxSync(window!, {
            type: 'warning',
            title: 'Unsaved note',
            message: 'Your note has unsaved changes.',
            detail: 'Keep the app open to finish saving, or explicitly discard the unsaved edits.',
            buttons: ['Keep open', 'Discard and close'],
            defaultId: 0,
            cancelId: 0,
          });
          if (response === 1) event.preventDefault();
        });
        window.webContents.on('will-attach-webview', (event) => event.preventDefault());
        window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        window.webContents.on('will-navigate', (event, url) => {
          if (url !== (devUrl || pathToFileURL(entry).href)) event.preventDefault();
        });
        window.webContents.on('render-process-gone', (_e, details) => {
          log(details);
          dialog
            .showMessageBox({
              type: 'error',
              message: 'The display stopped unexpectedly. Your saved data is safe.',
              buttons: ['Reload', 'Close'],
            })
            .then(({ response }) => (response === 0 ? window?.reload() : app.quit()))
            .catch(log);
        });
        ipcMain.handle('focus:request', async (event, command: Command, input: unknown = {}) => {
          try {
            const url = event.senderFrame?.url;
            if (
              event.sender !== window?.webContents ||
              event.senderFrame !== event.sender.mainFrame ||
              !(url === (devUrl || pathToFileURL(entry).href))
            )
              throw new Error('Untrusted IPC sender');
            if (!Object.hasOwn(commands, command)) throw new Error('Unknown command');
            commands[command].parse(input);
            if (command === 'chat.copy') {
              clipboard.writeText((input as { text: string }).text);
              return { message: 'Copied to clipboard' };
            }
            if (command === 'chat.install') {
              await shell.openExternal('https://ollama.com/download/windows');
              return {
                message:
                  'Ollama download page opened. Install it, then return here and check the connection.',
              };
            }
            if (command === 'voice.microphone') {
              const conversation = (input as { mode?: string }).mode === 'conversation';
              const result = await dialog.showMessageBox(window!, {
                type: 'question',
                title: 'Microphone access',
                message: conversation
                  ? 'Start a local voice conversation?'
                  : 'Allow a local voice recording?',
                detail: conversation
                  ? 'Listens in turns for up to five minutes. Pauses send recognized speech automatically to local AI and save it in this chat. Microphone is muted while processing or speaking. End or close the voice panel to release the microphone. No cloud speech.'
                  : 'Only records when you click the microphone, for up to 60 seconds. Audio is transcribed on this computer; temporary files are deleted afterward. Review the transcript before sending.',
                buttons: ['Not now', 'Allow microphone'],
                defaultId: 0,
                cancelId: 0,
              });
              microphoneLeaseUntil = result.response === 1 ? Date.now() + 65000 : 0;
              return { allowed: result.response === 1 };
            }
            if (command.startsWith('voice.'))
              return await voice!.execute(command as keyof typeof voiceCommands, input);
            if (command.startsWith('chat.')) return await assistant!.execute(command, input);
            if (command.startsWith('data.')) return await dataOperation(command);
            if (command === 'wallpaper.generate') {
              const file = await generateWallpaper();
              const result = await dialog.showSaveDialog(window!, {
                title: 'Save wallpaper',
                defaultPath: 'FOCUS-365-wallpaper.png',
                filters: [{ name: 'PNG image', extensions: ['png'] }],
              });
              if (!result.canceled && result.filePath) {
                protectDatabase(result.filePath);
                fs.copyFileSync(file, result.filePath);
              }
              return { message: result.canceled ? 'Export cancelled' : 'Wallpaper image saved' };
            }
            if (command === 'wallpaper.apply') {
              await applyWallpaper();
              return { message: 'Desktop wallpaper applied' };
            }
            if (command === 'wallpaper.restore') {
              if (wallpaperBusy)
                throw new Error('A wallpaper update is in progress. Please try again shortly.');
              const prev = store!.get<string | null>('metadata', 'previousWallpaper', null);
              if (prev === null) throw new Error('No previous wallpaper has been saved');
              if (prev && !fs.existsSync(prev))
                throw new Error('The previous wallpaper file no longer exists');
              await setWindowsWallpaper(prev);
              store!.transaction(() => {
                store!.put('wallpaper_settings', 'settings', {
                  ...service.wallpaper(),
                  autoUpdate: false,
                });
              });
              service.onChange();
              return { message: 'Previous wallpaper restored; automatic updates disabled' };
            }
            return await service.execute(command, input);
          } catch (e) {
            log(e);
            throw new Error(errorMessage(e));
          }
        });
        service.onChange = (scope) => {
          window?.webContents.send('focus:changed');
          if (scope === 'notes') return;
          if (wallpaperTimeout) clearTimeout(wallpaperTimeout);
          if (service.wallpaper().autoUpdate && service.wallpaper().consent)
            wallpaperTimeout = setTimeout(() => applyWallpaper().catch(surface), 1200);
        };
        service.onComplete = (s) => {
          if (service.preferences().notifications && Notification.isSupported())
            new Notification({
              title: s.kind === 'focus' ? 'Focus session complete' : 'Break complete',
              body:
                s.kind === 'focus'
                  ? 'Well done. Take a breath and enjoy a break.'
                  : 'Ready for your next focused step?',
            }).show();
        };
        heartbeat = setInterval(() => {
          try {
            service.tick();
          } catch (e) {
            surface(e);
          }
        }, 1000);
        if (devUrl) await window.loadURL(devUrl);
        else await window.loadFile(entry);
      } catch (e) {
        surface(e);
        app.quit();
      }
    })
    .catch(surface);
  app.on('window-all-closed', () => app.quit());
  let shutdownStarted = false;
  app.on('will-quit', (event) => {
    if (shutdownStarted) return;
    event.preventDefault();
    shutdownStarted = true;
    if (heartbeat) clearInterval(heartbeat);
    if (wallpaperTimeout) clearTimeout(wallpaperTimeout);
    void (async () => {
      try {
        await voice?.shutdown();
        assistant?.shutdown();
        store?.close();
      } catch (error) {
        log(error);
      } finally {
        // Let Electron unwind the prevented will-quit event and reset its native
        // is_quitting flag before requesting the final, clean shutdown.
        setImmediate(() => app.quit());
      }
    })();
  });
}
async function generateWallpaper() {
  const svg = wallpaperSvg(service.state(), service.wallpaper());
  const wasm = app.isPackaged
    ? path.join(process.resourcesPath, 'resvg.wasm')
    : path.join(app.getAppPath(), 'node_modules/@resvg/resvg-wasm/index_bg.wasm');
  const fonts = path.join(app.getAppPath(), 'dist/wallpaper-fonts');
  const image = await renderPng(svg, wasm, fonts);
  const file = path.join(userData(), 'wallpaper.png');
  const temp = file + '.tmp';
  fs.writeFileSync(temp, image);
  fs.renameSync(temp, file);
  return file;
}
async function applyWallpaper() {
  if (wallpaperBusy) return;
  wallpaperBusy = true;
  try {
    if (!service.wallpaper().consent)
      throw new Error('Enable wallpaper permission in settings first');
    const previous = await getWindowsWallpaper();
    if (store!.get<string | null>('metadata', 'previousWallpaper', null) === null)
      store!.transaction(() => store!.put('metadata', 'previousWallpaper', previous));
    const file = await generateWallpaper();
    await setWindowsWallpaper(file);
  } finally {
    wallpaperBusy = false;
  }
}
async function dataOperation(command: Command) {
  if (command === 'data.export' || command === 'data.backup') {
    const backup = command === 'data.backup';
    const result = await dialog.showSaveDialog(window!, {
      title: backup ? 'Back up database' : 'Export productivity data',
      defaultPath: `FOCUS-365-${new Date().toISOString().slice(0, 10)}.${backup ? 'sqlite' : 'json'}`,
      filters: [
        {
          name: backup ? 'SQLite database' : 'JSON export',
          extensions: [backup ? 'sqlite' : 'json'],
        },
      ],
    });
    if (result.canceled || !result.filePath) return { message: 'Cancelled' };
    protectDatabase(result.filePath);
    if (backup) fs.writeFileSync(result.filePath, store!.db.export());
    else fs.writeFileSync(result.filePath, JSON.stringify(service.exportData(), null, 2));
    return { message: backup ? 'Database backup saved' : 'JSON export saved' };
  }
  const sqlite = command === 'data.restore';
  const result = await dialog.showOpenDialog(window!, {
    title: sqlite ? 'Restore database backup' : 'Import JSON data',
    properties: ['openFile'],
    filters: [
      {
        name: sqlite ? 'SQLite database' : 'JSON export',
        extensions: [sqlite ? 'sqlite' : 'json'],
      },
    ],
  });
  if (result.canceled) return { message: 'Cancelled' };
  const confirm = await dialog.showMessageBox(window!, {
    type: 'warning',
    message: 'Replace all current productivity data?',
    detail: 'An automatic recovery copy will be saved before replacement.',
    buttons: ['Cancel', 'Replace data'],
    defaultId: 0,
    cancelId: 0,
  });
  if (confirm.response !== 1) return { message: 'Cancelled' };
  const file = result.filePaths[0];
  if (fs.statSync(file).size > 100 * 1024 * 1024)
    throw new Error('This file exceeds the 100 MB import limit');
  fs.writeFileSync(path.join(userData(), `pre-restore-${Date.now()}.sqlite`), store!.db.export());
  if (sqlite) {
    const temp = path.join(userData(), `restore-${Date.now()}.sqlite`);
    fs.copyFileSync(file, temp);
    let candidate: Store | undefined;
    try {
      const wasm = app.isPackaged
        ? path.join(process.resourcesPath, 'sql-wasm.wasm')
        : path.join(app.getAppPath(), 'node_modules/sql.js/dist/sql-wasm.wasm');
      candidate = await Store.open(temp, wasm);
      const candidateService = new Service(candidate);
      service.importData(candidateService.exportData());
    } finally {
      candidate?.close();
      for (const f of [temp, temp + '.previous', temp + '.tmp'])
        if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  } else service.importData(JSON.parse(fs.readFileSync(file, 'utf8')));
  return { message: 'Data restored successfully' };
}

function protectDatabase(file: string) {
  if (
    [store!.file, store!.file + '.previous'].some(
      (protectedPath) =>
        path.resolve(file).toLowerCase() === path.resolve(protectedPath).toLowerCase(),
    )
  )
    throw new Error(
      'Choose a different destination. The live database and its recovery image cannot be overwritten by an export.',
    );
}
