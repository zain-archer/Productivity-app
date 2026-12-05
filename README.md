# FOCUS 365 — Personal Productivity System

An offline-first **Electron + React + TypeScript** desktop application for Windows. Exactly four workspace tabs: Daily Tasks, Goals, Productivity Session, and Progress Dashboard. Wallpaper and preferences live in Settings.

## Delivery status

The application source, SQLite implementation, offline assets, automated tests, and NSIS installer configuration are included. See [the verification report](docs/TEST-REPORT.md) for executed checks and remaining platform verification. A source build is not itself a Windows installer. Do not treat the release as verified until Windows packaging and the packaged-application test pass.

## For everyday use

When a verified Windows artifact is available, run `FOCUS-365-Setup-1.0.0.exe`, choose an installation folder, and launch **FOCUS 365** from your desktop or Start menu. The installed app does not require Node, VS Code, a terminal, a browser, an account, or internet access. This project has no code-signing certificate; Windows may show an unrecognized-publisher warning. Installer execution, shortcuts, Windows notifications and wallpaper application require Windows validation.

- **Daily Tasks:** choose a date, add/edit scheduled tasks, set priorities and deadlines, repeat daily, link a goal, or switch to timeline view. Completing a task updates statistics immediately.
- **Goals:** define measurable progress, categories and target dates. Open a goal to manage milestones and see associated tasks. Measurable goal progress is entered explicitly; completing a task does not invent progress in units such as books or kilometers.
- **Productivity Session:** choose a task and goal, set a focus duration or break, start/pause/resume. Only one timer exists. Paused state and running deadlines survive closing the app. Completed focus sessions count towards focused time; incomplete sessions and breaks do not.
- **Progress Dashboard:** inspect 365 real calendar dates, select a day, open its task schedule, review focus history and completion streaks.
- **Settings:** choose appearance and accent colors, customize timers, define daily targets, design a live wallpaper, and manage backups.

## Back up and restore

In **Settings → Your data**, choose **Back up database** for a SQLite copy or **Export to JSON** for a portable export. Save it somewhere outside the app data folder. To recover, use **Restore database** or **Import from JSON**; confirm replacement in the native dialog. The existing database is preserved as a timestamped recovery copy before replacement. Invalid imports roll back. Wallpaper permissions are reset on imports for safety.

Windows data location: `%APPDATA%/FOCUS 365/` (Electron userData, unless explicitly overridden for testing). `focus365.sqlite` is the active database; `.previous` is the last database image; `focus365.log` contains diagnostics. Never edit or replace the active database while the app is open. Ordinary updates and uninstallation do not intentionally erase user data. Keep independent backups; no storage scheme prevents every disk failure.

## Wallpaper

Preview and PNG generation use real goals/tasks/progress, local fonts, and offline SVG-to-PNG rendering. Enable explicit permission before applying a wallpaper. Automatic refresh is separately opt-in and debounced. **Restore previous** restores the saved desktop image path and disables automatic updates. Only the normal Windows desktop is modified, never the lock screen. Native file dialogs and wallpaper application are intentionally unavailable in the browser inspection preview.

## Development and verification

Node 22.12+ is recommended.

```sh
npm ci
npm run dev             # Electron development application
npm run typecheck
npm run lint
npm test                # domain, SQLite/service, React component tests
npm run test:e2e        # Playwright against real local SQLite service
npm run build           # renderer + main + sandboxed preload
npm run dist:win        # build Windows x64 NSIS installer on Windows
npx playwright test --config playwright.electron.config.ts
```

`npm run preview` starts a development-only SQLite service. Run Vite alongside it for browser inspection. The installed app uses IPC, not Express or a background web server. Browser tests have their own isolated databases.

The Windows CI workflow runs checks, browser workflows, creates an installer, and tests the packaged executable offline and across process restarts. Its installer artifact includes a SHA-256 file. No release is automatically published.

## Project map

```
src/
  shared/domain.ts           Types, Zod contracts, local dates, progress, streaks, timer math
  main/database.ts           SQLite schema v1, atomic persistence, migrations, transactions
  main/service.ts            Domain commands, recurrence, progress, singleton timer, JSON import/export
  main/index.ts              Electron lifecycle, validated IPC sender, dialogs, notifications
  main/wallpaper.ts          Designed SVG and Windows desktop adapter
  main/rasterize.ts          Offline WASM SVG-to-PNG rendering
  preload/index.ts           Context-isolated, narrow renderer bridge
  renderer/                  Four-tab React UI, Zustand, settings, forms, error boundary
public/                      Local fonts, font licenses, application icons
scripts/                     Build, development, preview and QA utilities
tests/                       Unit, integration, accessibility/UI, browser and Electron tests
.github/workflows/windows.yml
```

See [architecture and security](docs/ARCHITECTURE.md) and [verification report](docs/TEST-REPORT.md).
