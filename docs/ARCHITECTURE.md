# FOCUS 365 architecture

## Process and trust boundaries
- Electron main owns files, SQLite, notifications, a single timer heartbeat and wallpaper integration.
- Sandboxed React renderer has no Node access. A context-isolated preload exposes only `request(command, input)` and state-change and typed chat-event subscriptions. Zod validates every command and every imported record in the main process. The main process validates the sender frame.
- Main window denies new windows and navigation; CSP disallows remote assets and code. All fonts/assets are bundled. No telemetry.
- Browser development preview uses the identical service through a development-only Express adapter. This server is not packaged or used by Electron.

## Modules
`src/shared`: domain types, validation, calendar/progress/timer calculations.
`src/main`: relational persistence, migrations, command service, wallpaper renderer/Windows adapter, Electron lifecycle.
`src/preload`: minimal IPC bridge.
`src/renderer`: five-tab React application, Zustand store, reusable forms, settings, charts.
`tests`: domain, SQLite/service integration, UI and Playwright workflows.

## Database
SQLite via sql.js (SQLite WASM, no platform native-addon ABI). Database lives in Electron userData. Tables: goals, milestones, tasks (FK goal), sessions (FK task/goal), daily_progress, preferences, wallpaper_settings, metadata, notes, conversations, chat_messages. Versioned schema migrations, foreign keys, indexes, constraints and unique IDs. All mutations are transactional and exported synchronously to an fsync'd temporary file, atomically renamed. A previous valid image is retained; startup never silently replaces unreadable data. JSON imports validate the complete graph before a transactional replacement. SQLite backups and JSON exports use native file dialogs.

## Five tabs
1. Daily Tasks: selected-date task list/timeline, inline completion, detailed editor, goal links, daily recurrence.
2. Goals: measurable progress, milestones, associated task list.
3. Productivity Session: persisted global singleton deadline-based timer, pause/resume, session history and statistics.
4. Progress Dashboard: exact rolling 365 calendar days, date drilldown, real completion statistics and streaks.
5. Notes: autosaved local plain-text notes, search/pin, conflict-safe updates, explicit note-to-chat attachments.

Ask Focus is a contextual panel, not another navigation tab. A main-process Assistant controller owns bounded loopback-only Ollama requests, CPU inference, one generation/download, streaming IPC and cancellation. Notebook owns notes/chat persistence. See NOTES-LOCAL-AI.md for setup and privacy.
Settings holds appearance, explicit daily targets, data tools and wallpaper customization, not extra navigation tabs.

## Completion contract
Without explicit targets: completed tasks / total scheduled tasks; empty day = 0%. With explicit task and/or focus-minute targets: mean of each configured target's capped attainment. Daily task recurrence is materialized once per date with a unique recurrence/date key, including missed days at startup (up to the last 365 days). Historical completion snapshots retain the daily target configuration so changing today's target does not rewrite the past. A successful streak day is 100%; an unfinished today does not erase a streak ending yesterday. Dates are local calendar dates, not UTC date slices.

## Timer
One active row (database unique partial index). Running timers persist their absolute deadline; paused timers persist remaining milliseconds. Heartbeat merely checks deadlines, never decrements duration. A finished row is settled once in a transaction, even across restarts. Only completed focus sessions contribute focused minutes; break sessions are retained but excluded. On restart an expired running session is recovered as completed with its original end time. Wall-clock changes affect timestamp-based timing; manual OS clock manipulation is outside the app's guarantees.

## Wallpaper
A pure escaped SVG builder creates a designed background from actual state. An offline resvg WASM rasterizer with bundled font files renders PNG. Windows PowerShell calls SystemParametersInfo for the normal desktop only. Original wallpaper path is captured once and preserved. Applying requires explicit consent; automatic refresh is separately opt-in and debounced. No lock-screen access. Unsupported OS returns an actionable message; PNG generation remains available. Native integration and installer launch must be verified on Windows.

## Schema v2 / version 1.1 extension
Adds notes, conversations, and chat_messages with indexed ordering and conversation foreign-key cascades. JSON v2 roundtrips these tables and assistant preferences while accepting legacy v1 exports. The previous schema v1 migration remains intact; newer database versions are refused by old binaries. Chat partial replies are checkpointed at most every 500 ms and marked interrupted after restart. Note versions are checked before updates. Runtime/model installation is explicitly opt-in and not bundled into the application.

## Version 1.2 — voice and conversational presentation

`src/shared/voice.ts` defines bounded PCM/text contracts, voice preference defaults, fixed model metadata and speech segmentation. `src/main/voice.ts` owns exactly one voice job: model download, transcription, or synthesis. A fixed HTTPS model source with restricted redirects, byte/time limits and upstream content hash installs multilingual Base/Small weights outside SQLite. A bundled, pinned-source whisper.cpp CLI receives only main-created temporary paths and validated language flags, with CPU-only options, no shell, a timeout and cancellation. Transcription deletes temporary files after the child closes, including cancellation. Normal quit waits for voice cleanup before closing storage; OS crashes may leave OS-temp audio, documented explicitly.

The standalone GPL eSpeak-NG adapter runs in an isolated Node worker with text-in/WAV-out, a timeout and termination; engine language data stays local. Renderer captures at most 60 seconds of explicitly approved audio, downsamples to 16 kHz PCM, releases tracks when stopped/closed/switched, and presents an editable transcript before any chat send. No browser/cloud SpeechRecognition or speechSynthesis service is used. Main scopes microphone permission to audio-only trusted-window requests during a short-lived native-consent lease; other permission types remain denied. Voice settings persist in SQLite preferences and portable JSON v2 with backward defaults; no schema migration is needed.

Markdown supports lists, code and tables but does not execute raw HTML, load model-produced remote images, or navigate links. Copy uses a bounded text-only clipboard IPC. Retry resets only the most recent assistant message; the original user prompt/snapshot are reused without duplication. The general assistant instruction supports Urdu/English and broader topics but has no external tools, action capabilities or hosted-model fallback. See VOICE-ASSISTANT.md and VOICE-THIRD-PARTY.md.
