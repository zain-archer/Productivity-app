> **New: verified 1.2.1 Windows build** — [download the installer ZIP](https://github.com/zain-archer/Productivity-app/actions/runs/47548556002/artifacts/15944742730), extract it, and run `FOCUS-365-Setup-1.2.1.exe`. Rounded + / Think / microphone / blue-waveform controls, reviewable dictation and explicitly enabled local spoken conversation. Think means a longer response budget, not GPT reasoning. [Usage and privacy](docs/VOICE-ASSISTANT.md) · [successful Windows verification](https://github.com/zain-archer/Productivity-app/actions/runs/47548556002). Unsigned; GitHub sign-in may be needed. Artifact expires January 4, 2027. Older 1.2.0 links below do not include this update.

# FOCUS 365 — Personal Productivity System

An offline-first **Electron + React + TypeScript** desktop application for Windows. Five workspace tabs: Daily Tasks, Goals, Productivity Session, Progress Dashboard, and Notes. A contextual Ask Focus panel adds local AI without another main tab. Wallpaper and preferences live in Settings.

## Voice and richer conversations in version 1.2

Version 1.2 adds **click-to-record Urdu/English voice input**, editable transcript review, **offline spoken replies**, optional auto-reading, formatted Markdown/code, copy controls and retry of the latest reply. A broader local assistant can help with writing, coding, learning and general questions; it is not a hosted GPT model and does not match ChatGPT capability. Speech recognition uses a one-time multilingual model download; English/Urdu speech output is bundled and synthetic. [Voice setup, privacy and limitations](docs/VOICE-ASSISTANT.md) · [third-party licenses](docs/VOICE-THIRD-PARTY.md).

The verified **1.2 installer below includes voice**. Open Ask Focus → Voice to download the recognition model once; speech output is already bundled.

## Notes and local AI in version 1.1

Version 1.1 adds autosaved, searchable, pinnable **Notes** as the fifth tab and an **Ask Focus** local chatbot panel. Default: Qwen 2.5 1.5B via free Ollama, 4 CPU threads, no GPU required. No API keys or API fees; the runtime and model need a one-time installation/download. Notes/chat history stay in SQLite. See [setup, hardware guidance and privacy](docs/NOTES-LOCAL-AI.md).

The installer below includes Notes, the local assistant, and bilingual voice. Back up your existing data before upgrading; version 1.1 migrates the database forward to schema v2.

## Download and install — version 1.2

**[Download the verified Windows x64 installer ZIP](https://github.com/zain-archer/Productivity-app/actions/runs/47542493728/artifacts/15942531178)**

1. Download and extract `FOCUS-365-Windows-x64.zip` (GitHub sign-in may be required).
2. Run **`FOCUS-365-Setup-1.2.0.exe`** and complete the installer.
3. Open **FOCUS 365** from your desktop or Start menu.

The ZIP includes an installer checksum in `SHA256.txt`. This artifact is available until **2027-01-04**; keep a local copy. The installed application does not expire and requires no Node.js, VS Code, terminal, or development server. Core productivity tools and the bundled speech output work offline. Voice recognition needs a one-time multilingual model download. The optional chatbot additionally needs the free Ollama runtime and a one-time model download; chatting then works offline with Ollama running. The runtime download button opens your browser only for that setup step.

The application was built and installed on Windows, both production and installed executables passed offline-use/restart tests, wallpaper apply/restore passed, shortcut creation was checked, and uninstallation passed. Real Windows CPU recognition and Urdu/English speech output passed; native microphone permission wiring was verified with a synthetic device. See the [successful Windows build](https://github.com/zain-archer/Productivity-app/actions/runs/47542493728) and [detailed verification report](docs/TEST-REPORT.md).

**Signing notice:** no code-signing certificate was supplied. The installer is unsigned, and Windows may show an unrecognized-publisher warning. Verify the source and checksum before installing.

## Everyday use

- **Daily Tasks:** choose a date, add/edit scheduled tasks, set priorities and deadlines, repeat daily, link a goal, or switch to timeline view. Completing a task updates statistics immediately.
- **Goals:** define measurable progress, categories and target dates. Open a goal to manage milestones and see associated tasks. Measurable goal progress is entered explicitly; completing a task does not invent progress in units such as books or kilometers.
- **Productivity Session:** choose a task and goal, set a focus duration or break, start/pause/resume. Only one timer exists. Paused state and running deadlines survive closing the app. Completed focus sessions count towards focused time; incomplete sessions and breaks do not.
- **Progress Dashboard:** inspect 365 real calendar dates, select a day, open its task schedule, review focus history and completion streaks.
- **Notes (1.1):** create and autosave notes, search, pin, and explicitly attach an excerpt to a local chat.
- **Ask Focus:** stream local replies, stop a generation, reopen chat history, and save an answer as a note. Version 1.2 adds voice, formatted answers and copy/retry controls. Install Ollama and download the selected model once; see the setup guide.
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
npm run prepare:voice   # Windows dev/CI: build bundled whisper.cpp CPU engine (CMake + MSVC)
npm run dist:win        # build Windows x64 NSIS installer on Windows
npx playwright test --config playwright.electron.config.ts
```

`npm run preview` starts a development-only SQLite service. Run Vite alongside it for browser inspection. The installed app uses IPC, not Express or a background web server. Browser tests have their own isolated databases.

The Windows CI workflow runs checks and browser workflows, creates an installer, tests the packaged executable, installs it, checks shortcuts, repeats native tests against the installed executable, and uninstalls it. Native tests include offline renderer operations, process restart recovery (including Notes), and real Windows wallpaper apply/restore. A separate Linux CI job downloads the real recommended chat model and checks CPU inference through the application controller. Windows speech verification builds the CPU recognizer from pinned source, downloads actual Base weights, transcribes a real audio sample, and generates English/Urdu speech. Native tests use a synthetic microphone device to check permission wiring. Its installer artifact includes a SHA-256 file. No GitHub release is automatically published.

## Project map

```
src/
  shared/domain.ts           Types, Zod contracts, local dates, progress, streaks, timer math
  main/database.ts           SQLite schema v2, atomic persistence, migrations, transactions
  main/notebook.ts           Notes, conversations, message snapshots, assistant preferences
  main/assistant.ts          Loopback-only Ollama, CPU inference, streaming/cancellation/retry
  main/voice.ts              Fixed-model downloads, local CPU recognition, isolated speech output
  main/service.ts            Domain commands, recurrence, progress, singleton timer, JSON import/export
  main/index.ts              Electron lifecycle, validated IPC sender, dialogs, notifications
  main/wallpaper.ts          Designed SVG and Windows desktop adapter
  main/rasterize.ts          Offline WASM SVG-to-PNG rendering
  preload/index.ts           Context-isolated, narrow renderer bridge
  renderer/                  Five-tab React UI, Zustand, settings, forms, error boundary
public/                      Local fonts, font licenses, application icons
scripts/                     Build, development, preview and QA utilities
tests/                       Unit, integration, accessibility/UI, browser and Electron tests
.github/workflows/windows.yml
```

See [architecture and security](docs/ARCHITECTURE.md) and [verification report](docs/TEST-REPORT.md).
