# Verification report — FOCUS 365 1.1.0

**Verified on 2026-12-05.** Application source commit: `47e7f92630b004fc0e3b8bd9bea6409139b30336`. Subsequent documentation-only changes do not change this installer.

## Current Windows installer

[Download Windows x64 installer ZIP — Notes and local AI](https://github.com/zain-archer/Productivity-app/actions/runs/47525958211/artifacts/15935296792)

- Artifact: `FOCUS-365-Windows-x64`, **140,109,394 bytes**.
- Contains actual `FOCUS-365-Setup-1.1.0.exe` NSIS installer and `SHA256.txt` with the installer checksum.
- GitHub archive digest: `sha256:f8c1a1964b422f4f17eb9e1754e8886584c21b6e49dfc5303bfc5742c8421fbd`. This is the ZIP archive digest, not the EXE checksum.
- Expires **2027-01-04 13:41 UTC**. GitHub sign-in may be required; save a local copy. The installed application does not expire.
- Installer is **unsigned**; Windows may show an unrecognized-publisher / SmartScreen warning.

[Successful final workflow](https://github.com/zain-archer/Productivity-app/actions/runs/47525958211): Windows job `145692438364` passed in **5m03s**, real local CPU inference job `145692438154` passed in **47s**. Job duration includes setup/download/test/cleanup; it is **not model response latency**. An earlier 1.1 run also passed before the final autosave-card regression correction.

## Executed checks

| Check | Result | Scope |
|---|---|---|
| Strict TypeScript / ESLint | PASS | Main, preload, renderer, scripts, all tests |
| Vitest | **79 passed**, 5 files | Original 61 plus 9 notebook and 9 assistant tests |
| Browser workflows | **4 passed** | Linux and Windows; real SQLite, deterministic local protocol fixture for AI |
| Production build | PASS | Vite renderer, Electron main and sandboxed preload |
| Actual Windows x64 installer generation | PASS | NSIS file exists, size checked, SHA-256 generated |
| Packaged executable test | PASS | Offline renderer use, five main tabs, note save and whole-process restart persistence, singleton timer recovery, restricted bridge |
| Install and installed executable test | PASS | Actual installer launch, Desktop/Start menu shortcuts, repeated native test against installed EXE |
| Wallpaper and uninstall | PASS | Actual PNG generation, Windows normal-desktop apply/restore, actual uninstaller and removal check |
| Real local-model inference | PASS | Verified Ollama runtime, actual model download via app controller, actual Qwen 2.5 1.5B CPU-only streamed response persisted as complete |
| Dependency audit | PASS | Local `npm audit`: 0 known vulnerabilities |
| Manual browser layout inspection | PASS | Notes and local setup; panel/send button within 1440×900, 1366×768, 1024×768 and 800×650 viewports |
| Whitespace check | PASS | `git diff --check` |

## Added coverage and corrected bugs

- Notes create/edit/pin/delete, main-owned timestamps, input/length validation, stale-version rejection, missing/deleted-note rejection.
- Notes, chats, attachment snapshots and assistant settings survive closing/reopening the real database.
- Schema v1→v2 migration and reopen idempotence; JSON v2 roundtrip; v1 export compatibility; invalid message relationships roll back; active assistant operations block replacement imports.
- Explicit-only note attachment, 6,000-character snapshot cap, snapshots survive deletion of original notes, conversation-message deletion cascade.
- Fixed-loopback transport, redirect rejection option, CPU-only model options, approved local model list and no cloud fallback when the runtime is unavailable.
- Real streaming protocol parsing, completion/history persistence, partial reply retention, missing model/offline/malformed/disconnection errors, singleton generation, stop, download progress, shutdown recovery, bounded recent model context.
- Browser workflow exercises autosave, pin, full-text search, navigation/reload persistence, delete confirmation, opt-in note attachment, stream, alternate-model download progress, stop, history reload, answer-to-note, conversation deletion.
- Browser regression ensures clicking an autosaving note card cannot reload its older text after the save finishes.
- Loading a new chat clears stale history-loading state; history merges cannot replace terminal replies with delayed streaming snapshots; status reads use current activity after asynchronous runtime checks.
- Chat is a panel, so the five-tab contract is maintained.

## Real-model test, not a production mock

`npm run test:local-model` was executed in a dedicated Linux CI job. It downloads the hash-verified **Ollama v0.40.21** runtime, starts its local loopback service with cloud disabled, and calls the application's **Assistant** controller to download **Qwen 2.5 1.5B** and generate a real reply. It asserts the model is installed and a nonempty completed reply is stored in SQLite, using `num_gpu: 0`, 4 threads, 2048 context tokens and a 256-token reply budget. The job passed for both 1.1 source builds.

[Real-model report artifact](https://github.com/zain-archer/Productivity-app/actions/runs/47525958211/artifacts/15935044289) contains `real-model-smoke.json` (actual reply and measured CI elapsed time) and the runtime log; retained until 2026-12-19. The job's successful assertions were verified through GitHub's job/step status. This sandbox cannot retrieve artifact/log payloads through GitHub's blocked Azure storage redirect; no response text or precise inference latency is quoted here.

The browser tests deliberately use an isolated protocol fixture. The fixture lives under `tests/fixtures` and is never bundled into Electron. It is not the source of real production replies. Production exclusively calls the user's local Ollama service; if unavailable, setup/error UI is shown, not a fake answer.

## Remaining limits and installation guidance

- Real-model inference was tested on a **Linux CI CPU**, not this user's Ryzen 5 4500U and not a Windows-installed Ollama runtime. The Windows app/IPC/persistence and the real inference controller were verified separately. Exact laptop response speed, sustained thermal behavior and manual Ollama installer interaction remain hardware-dependent/unmeasured.
- First model setup requires the separate free Ollama installer and an internet download. The FOCUS installer does not contain the runtime or model weights. After setup, chat requires Ollama running locally but no API key, subscription, hosted inference or internet connection.
- Back up before upgrading. Database migrations/imports are tested; an actual 1.0 installed-user-data → 1.1 installer upgrade was **not** run. App identity and data path are stable. Old app binaries must not open the newer database.
- A local runtime can generate inaccurate advice. It cannot browse or edit records, and text is rendered without executing model-produced HTML or commands.
- Native executable tests verify note persistence and panel opening, not a Windows-native real-model response. The separate real-model job provides actual inference coverage.
- No claim of year-long operation, disk-failure immunity, every display/DPI configuration, or visible Windows toast verification. Keep independent backups. Existing baseline limits below still apply unless superseded here.
- Current changes are delivered on the feature branch; merging into `main` is separate from producing this verified installer.

[Setup, privacy and hardware guide](NOTES-LOCAL-AI.md)

---

The following is the historical 1.0 baseline report. Its installer does **not** include Notes or chat; use the 1.1 download above.

# Historical verification — FOCUS 365 1.0.0

**Verified on 2026-12-05.** Application source commit: `6a9b046d98b7ffc838d2bace107acaec342a68a1`.

## Windows installer delivery

[Download Windows x64 installer ZIP](https://github.com/zain-archer/Productivity-app/actions/runs/47518260076/artifacts/15932580706)

The artifact `FOCUS-365-Windows-x64` contains:

- `FOCUS-365-Setup-1.0.0.exe` — the generated NSIS installer, including the application executable and required runtime.
- `SHA256.txt` — installer checksum generated on the Windows runner.

ZIP size: **140,079,728 bytes**. GitHub reports the archive digest as `sha256:b02851b65688ae2c9541761160558af3b91bb2cb996f5b2a4bfa4b10f8e98bce`. This is the archive digest, not the installer checksum in `SHA256.txt`.

GitHub sign-in may be required to download workflow artifacts. The download is retained until **2027-01-04 12:15 UTC**; save the installer locally before then. The installed application does not expire and works offline.

[Successful final Windows workflow](https://github.com/zain-archer/Productivity-app/actions/runs/47518260076) — Windows job `145668568404`, completed successfully in 4m46s. Three earlier Windows builds also passed during development; the link above is the final application build.

## Executed checks

| Check | Result | Scope |
|---|---|---|
| Strict TypeScript | PASS | Entire main/preload/renderer/test project |
| ESLint | PASS | Source, scripts and tests |
| Vitest | **61 passed**, 3 files | Domain, real SQLite/service integration, React Testing Library |
| Playwright browser workflow | **2 passed** | Real SQLite service; executed on Linux and Windows |
| Production build | PASS | Vite renderer, Electron main and sandboxed preload |
| Windows x64 NSIS packaging | PASS | Actual installer file generated and size checked |
| Packaged Electron executable test | **1 passed** | Unpacked production executable, native IPC, real files, offline renderer operations, full process restart |
| Installation smoke test | PASS | Actual installer executed silently into a test installation directory |
| Shortcut creation | PASS | Desktop and Start menu `.lnk` files checked after installation |
| Installed Electron executable test | **1 passed** | Same native integration test repeated against the installed executable |
| Windows wallpaper integration | PASS | Real PNG export, desktop apply and previous-background restore, in both executable tests |
| Uninstallation | PASS | Actual uninstaller executed; application executable removal checked |
| Dependency audit | PASS | `npm audit`: 0 known vulnerabilities when executed locally |
| Git whitespace check | PASS | `git diff --check` |

## Covered functionality

### Domain and storage

- Exactly 365 unique local calendar dates including today; month/year boundaries and leap dates.
- Invalid dates, blank task titles and negative task durations rejected.
- Task creation, editing, date moves, completion, deletion, duplicate-ID upserts and foreign-key validation.
- Goal creation, measured progress, automatic reached-target completion and rejection of inconsistent completed states.
- Milestone persistence and goal-delete cascades; task/session links safely clear when their parent records are removed.
- Database initialization and migration idempotence; foreign keys and singleton-timer index enabled.
- Actual task/target completion percentages, heatmap intensity thresholds and current/longest streak calculations.
- Recurrence across missed dates, exclusion of intentionally deleted occurrences, recurrence template retention after first-occurrence deletion and explicit series stopping.
- Complete JSON graph validation and transactional replacement; invalid references, duplicate IDs and invalid recurring templates cannot partially replace current data.
- Historical daily targets stay attached to their dates when today's preferences change.
- Theme, accent, wallpaper settings and tasks survive reopening the actual SQLite file.
- Simulated atomic-file replacement failure reverts in-memory state to the previously saved database image.
- Corrupt database input is rejected without overwriting its contents.

### Focus timer

- Singleton start; additional starts rejected while running or paused.
- Absolute deadlines, pause/resume remaining time and no accumulated interval drift.
- Completion settles once, with real session history and focus-minute totals.
- Paused timer recovery after database close/reopen; expired running timer recovery.
- Cancelled sessions and break sessions do not inflate focused minutes.
- Browser test waits for a real one-minute session to finish; it does not mock elapsed time.
- Native packaged and installed tests close the complete Electron process and verify the same paused session after relaunch.

### Interface and native desktop

- Exactly four main navigation controls.
- Goal creation, linked task creation/completion/editing, timeline mode and validation/deletion confirmation.
- Dashboard updates from actual records and exposes exactly 365 activity controls.
- Accessible select names, completion state, numeric progress, Escape behavior and focus restoration.
- Parent rerenders do not steal dialog input focus.
- Live wallpaper preview and persisted dark mode.
- Escaped user text in SVG and a real 1920×1080 PNG produced with offline WASM and bundled fonts.
- Renderer `require` is unavailable and the preload exposes only `request` and `subscribe`.
- Native file-dialog selection is stubbed only to choose a test output path; actual PNG generation and disk writing are exercised.
- Windows SystemParametersInfo applies and restores the **normal desktop wallpaper** on the disposable CI runner. No lock-screen API is used.
- The installed executable runs without VS Code or a development server.

## Issues found and corrected

- Daily progress counters were initially deserialized as booleans; import/export tests caught this, and counts are now numeric.
- Linux test browser NSS dependencies were missing; QA-only libraries are now extracted from the installed Chromium package without weakening production security.
- The preview proxy originally rewrote Host and broke origin checks; `changeOrigin: false` fixed the mismatch.
- Select controls now have explicit accessible names.
- Dialogs no longer reset focus on parent rerenders.
- Electron development URLs are normalized before sender validation.
- Recurring templates persist independently of occurrences; deleting one occurrence no longer accidentally ends recurrence or recreates a deleted day.
- Import validation checks recurrence metadata before replacing any data.
- Timeline ordering remains chronological even when earlier tasks are complete.
- Active timers display their persisted task/goal associations, not a newly selected task from another tab.
- Initial desktop window size respects Windows work-area dimensions and display scaling.
- A restore operation cannot race an in-flight wallpaper apply.

## Local environment limitation and practical resolution

The Linux sandbox could not retrieve Electron runtime artifacts because GitHub's asset redirects go to hosts outside its outbound-network allowlist. Local Windows packaging therefore failed; certificate trust was corrected without disabling TLS, but the redirect remained blocked.

The practical resolution was to **build and test on a real Windows GitHub Actions runner**. That build succeeded and uploaded the installer artifact linked above. Downloading the large artifact back into this sandbox is also blocked by its Azure blob redirect, so the installer is delivered through GitHub, not as a local repository binary. Generated binaries and personal databases are deliberately excluded from Git.

## Limits and release notes

- The installer is **unsigned**: no code-signing identity was supplied. Windows may show an unrecognized-publisher / SmartScreen warning. Check the download source and supplied checksum.
- Shortcut **creation** is checked; automated tests launch the installed executable directly rather than physically double-clicking a shortcut.
- Windows notification delivery depends on OS notification and Focus Assist settings. Timer completion is tested; notification code is implemented, but visible toast delivery is not asserted.
- Full HD image generation is verified. Other supported resolutions are validated and implemented, but physical multi-monitor arrangements and every DPI/resolution combination have not been hardware-tested.
- A change from one released application version to a second release has not been exercised. Stable app identity/data paths and NSIS data-retention configuration are in place for ordinary updates.
- Only completed focus sessions count as focused minutes. A running session whose persisted deadline has passed is recovered as completed when reopened. OS clock manipulation can affect timestamp timers.
- Measurable goal units are explicitly updated by the user; task completion does not fabricate books read or kilometers run.
- Tests do not establish crash immunity, survival of disk failure, or year-long continuous-operation performance. Keep independent backups.
- Production starts empty: no seeded tasks, goals, sessions or fabricated heatmap activity.
