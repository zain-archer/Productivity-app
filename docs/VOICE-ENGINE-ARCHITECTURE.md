# Ask Focus voice-engine audit and Phase B implementation

## Existing architecture

- `src/renderer/Assistant.tsx` is the single Ask Focus UI. It owns the active conversation, listens to `chat.*` events, and sends recognized turns through the existing `chat.send` command.
- `src/main/assistant.ts` implements local Ollama transport. It persists turns via `Notebook`, uses the configured Qwen/Ollama model, streams Ollama NDJSON frames to saved messages, and supports `AbortController` cancellation through `chat.stop`.
- `src/main/notebook.ts` persists conversations, messages, and assistant settings in SQLite. `src/main/database.ts` owns the schema/migrations.
- `src/main/index.ts` owns Electron IPC and app-data. `src/preload/index.ts` exposes the typed bridge with context isolation and no Node access in renderer. `src/shared/assistant.ts` contains validated IPC/settings schemas.
- Browser speech (`SpeechRecognition`/`speechSynthesis`) was previously the only speech path. It is not inherently offline; provider behavior varies by browser/platform.

## Phase A microphone permission fix

Electron had denied every permission. The request/check handlers now grant only `media` to the existing trusted app main frame. Other permissions remain denied. Capture starts only after the user presses Speak and grants/has microphone permission.

## Phase B: Whisper.cpp local recognition

- `@fugood/whisper.node` provides native whisper.cpp N-API bindings and CPU native packages. Whisper inference is called only from `src/main/whisper.ts` in the Electron main process; renderer has no filesystem or Node access.
- PCM is captured with a user-activated microphone stream, mono Web Audio, and converted to signed little-endian 16-bit PCM at 16 kHz (resampling if the browser returns another rate). Audio stays in memory and is sent over the validated Electron IPC request. Clips are bounded to 28 seconds by the current utterance collector.
- Models are downloaded on explicit user action from the fixed upstream model catalog, into `<app userData>/voice/whisper-models`. The installer does not bundle model weights. Download cancellation, partial-file cleanup, byte bounds, installed-model checks, and load/transcription errors are handled in the main process.
- Supported selections: `tiny.en`, `tiny`, `base.en`, `base`, `small.en`, and `small`. Inference uses CPU and up to four threads. GPU is deliberately disabled for reliable portability.
- Settings persist Automatic / Whisper Offline / Browser Speech and the selected model in the existing assistant settings record. Automatic prefers Whisper when native runtime and weights are available; otherwise it chooses Browser Speech and discloses that browser speech may use an external service. Whisper Offline never falls back. The in-panel status distinguishes native runtime/model state.
- Turns are submitted to the existing `chat.send` and selected conversation. Ending voice mode stops microphone tracks and asks the native service to cancel active recognition. Existing speech output remains system TTS.

## Phase C prototype: Kokoro TTS and local Jarvis/login surfaces

- Added `kokoro-js` with CPU q8 model execution from Electron main process. Model/cache files are directed to `<app userData>/kokoro`; selecting Kokoro and using **Download & initialize** starts first-use asset download. After cache warm-up, inference is local. The main process turns Kokoro float PCM into bounded WAV bytes; the renderer queues sentence-sized WAV playback and cancels renderer audio immediately on interruption/end. This is post-response chunked playback, not simultaneous LLM/TTS token streaming.
- Added a distinct Jarvis navigation destination with an animated orb/command-center dashboard. It opens the existing Ask Focus panel and reports actual app task/goal/timer summaries; it is not an additional chatbot.
- Added a device-local sign-in curtain. Password verifier and display name are protected with Electron `safeStorage`; verifier is derived with scrypt, lock state is enforced at the central IPC request handler, and a lock action is provided. This is a local app lock, not an online identity provider or encryption of the productivity SQLite database. OS user access to the DB remains unchanged. There is no cloud account or sync service.
- Added `sharp` override to a patched release to clear current npm audit advisories inherited through Transformers.js; production dependency audit is clean after install.

## Dependencies, model downloads, limitations

- Added `@fugood/whisper.node@1.2.0-rc.3` (MIT, prebuilt native platform packages are optional dependencies). App build includes the runtime dependency; do not bundle model weights in the installer.
- In Ask Focus, open the model/voice settings, select a Whisper model, and press **Download Whisper model** while online. After installation, choose **Whisper Offline** to prevent browser recognition fallback. The downloaded ggml weights remain in app user data and recognition itself performs no network requests.
- Current model download uses the upstream Hugging Face resolve URL over TLS and validates size bounds; the native whisper.cpp loader performs structural model parsing on first inference. It does not currently pin a published SHA-256 digest.
- Utterance endpointing currently uses a small energy/silence threshold in the renderer, not Silero VAD. Partial text is not emitted from whisper.cpp; local text appears after the silence-delimited utterance has been transcribed. This phase does not implement Silero, Piper, streaming TTS, provider abstraction, or productivity tool calls.
- A real offline inference run requires the model weights. They are not present in this checkout, and the sandbox cannot reach Hugging Face. Native binding load and PCM/service paths can be checked here; end-to-end inference with actual weights and a live microphone must be validated on a desktop after the explicit model download.
