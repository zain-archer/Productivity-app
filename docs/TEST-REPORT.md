# Verification report — FOCUS 365 1.0.0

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
