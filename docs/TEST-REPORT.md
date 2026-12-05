## 1.2.1 composer follow-up — verified Windows delivery

New controls follow the user's supplied composer reference. Added a bounded half-duplex voice-session state machine, silence/energy gate, explicit session disclosure/native consent, muted processing/playback, auto-send only inside the opted-in conversation, and cleanup/late-result guards. Dictation retains review/edit/Use transcript and manual Send. Think honestly toggles the existing response-token budget.

Local unit suite: **99 passed** (including nine new session/gate tests). **All eight browser workflows passed**. Typecheck, ESLint, production build and whitespace checks passed. Composer controls were checked within bounds with no horizontal overflow at 1440×900, 1366×768, 1024×768 and 800×650. Windows real speech recognition/TTS, production package and restart, installed app and restart, native conversation-consent wording/audio permission checks, installer/shortcuts, wallpaper apply/restore and uninstall all passed. Actual CPU-only local chat inference also passed. The 1.2.0 results below remain historical and are not proof for the new source.

- Tested application source: `0b831f5b6033b5af862bd658d1998f0944abbaab`. Later delivery-report commits are documentation only.
- Successful Windows and CPU inference run: https://github.com/zain-archer/Productivity-app/actions/runs/47548556002
- Installer artifact: https://github.com/zain-archer/Productivity-app/actions/runs/47548556002/artifacts/15944742730 — contains `FOCUS-365-Setup-1.2.1.exe` and `SHA256.txt` (EXE checksum). ZIP: 159,483,568 bytes; archive SHA-256 `cecdd7b4375d805158712864066b4defc10d2ef729031356ee8992264ed729c7`. This archive digest is not the EXE checksum. Expires 2027-01-04T17:38:55Z.
- Quality reports artifact: `15944374220`; real CPU-model report: `15944910666`.
- Native Windows permission tests use the real handlers and synthetic Chromium microphone, with the user's consent decision stubbed. Both packaged and installed checks verify that conversation consent says speech sends automatically and lasts up to five minutes. No physical microphone/speaker or target-laptop performance benchmark is claimed.
- Restored pinned native speech binaries from the CI cache; the actual recognizer and output engine were exercised again, not replaced by fixture results. CI emitted only nonblocking GitHub Action runtime deprecation notices.

New browser coverage uses a **synthetic oscillator microphone and mocked ASR**, the test-only Ollama protocol fixture, and **real local bundled TTS**: explicit start/native permission request payload, no listening upon dialog open, automatic turn sending, microphone muted through spoken reply, next-turn listening, End/Escape track release, denied consent and late-result suppression. This is not a physical microphone/noise/Urdu accuracy benchmark or a proof of real model answer quality. The native Windows smoke separately exercises the actual Electron permission handler and the real Whisper/TTS check remains required.

---

# Verification report — FOCUS 365 1.2.0

**Verified on 2026-12-05.** Final application source commit: `379cfcd769c1479a60598ba21bf9395ee36c2c8e`. Subsequent documentation-only commits do not change the installer.

## Current download — includes bilingual voice

[Download the verified Windows x64 installer ZIP](https://github.com/zain-archer/Productivity-app/actions/runs/47542493728/artifacts/15942531178)

- Actual NSIS installer: `FOCUS-365-Setup-1.2.0.exe`, plus installer `SHA256.txt`.
- GitHub artifact: `FOCUS-365-Windows-x64`, **159,478,155 bytes**.
- ZIP archive digest: `sha256:4e4b9cdeb470b6d3fcc3dc46bb8c355436243a29ae23e8cdfc224d9cbe0605f8`. This is the ZIP digest, not the EXE checksum in SHA256.txt.
- Artifact expires **2027-01-04 16:38 UTC**. GitHub sign-in may be required; keep a local copy. The installed app does not expire.
- Installer remains **unsigned**. Windows may show an unknown-publisher / SmartScreen warning. Verify source and checksum.

[Successful final workflow](https://github.com/zain-archer/Productivity-app/actions/runs/47542493728): Windows job `145743676498` and real local chat inference job `145743676230` both passed. All browser workflows passed; the explicit browser-failure gate was correctly skipped. Non-blocking CI cache/deprecated-action-runtime warnings do not change the test results.

## Executed checks

| Check | Result | Scope |
|---|---|---|
| Strict TypeScript / ESLint | PASS | Main, preload, renderer, scripts and tests |
| Unit / integration / UI | **90 passed**, 6 files | Original 79, 10 new voice tests and 1 new retry test; run locally and on Windows |
| Browser workflows | **6 passed** on final Windows source | Original workflows plus bilingual formatting/speech/settings and microphone-capture protocol; full Linux suite also passed during development, with changed voice workflows rerun locally |
| Production build | PASS | Renderer, Electron main and sandboxed preload |
| Pinned-source native speech build | PASS | whisper.cpp v1.8.2 CPU CLI, static runtime configuration, normal Windows build tooling |
| Real Windows recognition | PASS | Actual checksum-verified Base multilingual weights downloaded through Voice controller; actual JFK English sample transcribed on CPU, output asserts “country” |
| Real offline speech output | PASS | Actual eSpeak-NG engine generates nonempty RIFF/WAV for English and Urdu; mixed-script output also covered locally and in native app |
| Real local chat inference | PASS | Actual local Ollama + Qwen 2.5 1.5B, CPU-only app controller, completed reply saved in SQLite |
| Packaged desktop native test | PASS | Actual production executable, voice worker/resources, audio permission denial and explicit grant with synthetic device, track release, offline data workflow, full restart |
| Installation / installed native test | PASS | Actual NSIS install, Desktop/Start menu shortcuts, repeated native test against installed executable |
| Wallpaper / uninstall | PASS | Actual PNG, Windows normal-desktop apply/restore, uninstaller and executable removal |
| Dependency audit | PASS | `npm audit`: 0 known vulnerabilities when run locally |
| Layout inspection | PASS | Voice setup and send control checked at 1440×900, 1366×768, 1024×768 and 800×650 |
| Whitespace | PASS | `git diff --check` |

## Voice and conversation coverage

- Real English, Urdu and mixed-script speech synthesis with no HTTP calls; real PCM WAV validation, sample rate and nonempty audio data checks.
- Bounded audio/text payloads; silence rejection; fixed-language/model enums; fixed download source and HTTPS redirect allowlist; checksum rejection and incomplete-file cleanup; cancellation and singleton voice work.
- Voice preferences survive persistence/JSON roundtrips; old exports get safe defaults with auto-read off.
- Recording tests use generated audio and a recognizer **protocol fixture**, never a real user microphone. They verify explicit permission request, track release, stopping on panel close, editable Urdu transcript review, and no automatic chat send.
- Formatted multilingual answers, headings/lists/fenced code, safe HTML omission, no remote-image fetch, clipboard content, latest-reply retry without duplicated user messages, spoken output playback path, stop, and preference reload.
- Finished audio playback no longer sends an unrelated global voice-cancel command, so it cannot accidentally abort a background speech-model download.
- Retry of an older response is rejected. Retrying reuses the original prompt and attachment, replaces the latest answer, and persists the new result.
- General-purpose, language-aware assistant instructions improve interaction, not the weights or intelligence of the local model.

## Issues caught and corrected during validation

- Native source archive extraction was incompatible with the runner's Windows PowerShell/.NET combination; the build now uses Windows' built-in tar, pinned source and explicit CMake policy/runtime options.
- A Windows-hosted browser preview incorrectly inherited “Windows desktop supported”; it now explicitly disables microphone-hosting/model setup regardless of preview server OS.
- Fast successive voice preference edits are now optimistic in the interface but serialized for persistence, with saved/saving feedback and errors handled without unhandled rejections.
- Native quit must wait for voice cancellation/file cleanup without closing SQLite while an unsaved-note close is cancelled. Cleanup now runs at will-quit, drains local work, then defers the final quit to the next event-loop turn so Electron can unwind its prevented native quit event. Packaged and installed restart tests pass.
- Native microphone checks validate the exact trusted document and main frame rather than relying on file-origin string formatting. Audio-only permission is denied until an explicit, short-lived consent lease exists.
- Native test deadlines/progress annotations expose failures instead of leaving a hung teardown. CI still fails if browser checks fail, even while allowing later native diagnostics to run.

## Evidence and limits

The `Test real local speech recognition and bilingual output` workflow step executes `scripts/real-voice-smoke.ts`. It downloads actual Base weights, runs the actual whisper.cpp CLI through the production Voice controller, validates a real English sample transcript, and generates actual English and Urdu WAV audio. The step prints the recognition/timing/audio-size report in its log. Its assertions passed, separate from the fixture-based browser transcription check.

The packaged and installed tests use Chromium's synthetic microphone device. For voice they stub **only the native consent dialog decision**, not the Electron permission handlers, media stream lifecycle, local speech engine, IPC, database or restart behavior. The baseline wallpaper save-dialog path selection is also stubbed; actual PNG writing/apply/restore remains exercised. Both denial before consent and allowed audio after consent pass. They do not establish physical microphone quality or audible speaker output.

The Linux real-chat job is distinct from Windows speech and installation verification. No exact hardware inference latency is quoted: response speed, Urdu/mixed-speech recognition accuracy, Roman Urdu pronunciation, human speech intelligibility, and sustained performance on the user's Ryzen 5 4500U remain **unmeasured**. Base recognition can be weak for Urdu; Small may help at the cost of speed. Bundled eSpeak-NG output is deliberately described as synthetic/mechanical, not a natural cloud voice. The local model is not ChatGPT and does not gain hosted-frontier-model capability from a UI/prompt change.

Speech recognition weights require a separate one-time internet download. Spoken output is bundled. Ollama and its chat model still need their existing setup. After these downloads, all inference is local with no API keys or API fees. Notes/chat/voice preferences are in SQLite; speech/chat weights are external and not included in backups. No always-on microphone, cloud recognition or cloud speech fallback is used. OS termination can leave OS-temp recognition audio; normal completion/cancellation/quit cleans it up.

A physical 1.1-installed-user-data → 1.2 installer upgrade, Windows microphone privacy settings on the user's machine, visible toast notifications, all DPI/multi-monitor layouts, and long-duration/disk-failure survival are not established by these checks. App identity/data path are stable; backups remain essential. The prior baseline restrictions below still apply where not superseded.

[Voice setup/privacy guide](VOICE-ASSISTANT.md) · [Voice third-party licenses/source](VOICE-THIRD-PARTY.md)

---

Historical reports follow. Their older installer links do **not** include voice; use version 1.2 above.

# Historical verification — FOCUS 365 1.1.0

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
