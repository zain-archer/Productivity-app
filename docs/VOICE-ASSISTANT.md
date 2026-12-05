# FOCUS 365 1.2.1 — private voice and a more useful chat assistant

## What changed

There are still five workspace tabs. **Ask Focus** now supports natural general-purpose follow-ups (writing, learning, explanations, coding, brainstorming, and productivity), Markdown lists/headings/tables/code blocks, copy-message/code controls, and retry of the latest reply. Urdu requests are answered in Urdu script unless you request another style. A small local model is not ChatGPT: these improvements change interaction and presentation, not the fundamental capabilities of its weights. No hosted GPT service, account, API key or cloud fallback is added.

**Retry replaces the latest answer**, keeping the original prompt and optional note snapshot without duplicating it. If you want to keep an answer, copy it or save it as a note first. An older reply cannot be retried once you have added another turn.

## Talk to Focus (Windows desktop)

1. Open **Ask Focus → Voice**.
2. Choose a multilingual speech model and click **Download speech model**. It downloads directly from the fixed Hugging Face whisper.cpp model repository. The checksum is verified before installation; cancelled/broken downloads are removed, not treated as installed. Downloading is the only voice network step.
3. **Base multilingual (142 MiB)** is lighter and recommended initially for this Ryzen 5/16 GB laptop. Urdu and mixed-language recognition can be inaccurate. **Small multilingual (466 MiB)** may improve recognition but consumes more memory/CPU and takes longer. Keep at least another 1 GB free for speech weights and temporary installation headroom.
4. Select **Detect Urdu / English**, or explicitly select **Urdu** or **English**. Automatic Whisper detection chooses a dominant language, not perfect word-by-word code switching. If Urdu is recognized incorrectly or in another script, explicitly choose Urdu and correct the transcript.
5. Click the **small microphone** in the rounded composer, then explicitly allow the app's native microphone permission request. Windows microphone privacy settings must also allow desktop apps access.
6. Speak, then click **Finish recording**. Clips stop automatically at 60 seconds. The discard button cancels without recognition. Closing the panel/changing chats also stops recording and releases tracks.
7. The CPU-only local Whisper engine transcribes the audio. You may cancel while it works. Review/edit the transcript, then click **Use transcript** to insert it in your draft. **Nothing is sent to chat until you press Send.** An insertion that would exceed the message limit is rejected without deleting the draft/transcript.

There is no wake word, continuous background listening, or microphone access at startup. The native permission is short-lived and scoped to audio from the trusted main window. Camera and other permission requests remain denied. Audio is retained only in renderer memory during recording and in a restricted temporary WAV during recognition, then removed on normal completion/cancellation/error. Unexpected OS termination can leave an OS-temp directory; these files are not part of the database, chat history, exports, or backups. Do not record sensitive speech if that risk is unacceptable. Dictation text is only saved when you explicitly send it as a chat message. In the separate voice-conversation mode below, starting explicitly opts into automatic sending and chat-history storage.

## Rounded composer and spoken conversations (1.2.1)

The composer follows the supplied reference: **+**, editable **Ask Focus** draft, **Think**, small **dictation microphone**, and a **blue waveform**. The + reveals the saved-note attachment picker; it is not an unrestricted file upload. A typed draft replaces the waveform with Send. Think toggles the existing durable response budget between 256 and 512 tokens (longer/slower replies), not hidden reasoning or a different GPT model; its tooltip states this. The advanced 128-token budget remains available in setup.

1. With an empty draft, click the **blue waveform**. Opening the dialog does not access the microphone or send anything.
2. Read the automatic-sending disclosure, then click **Start voice conversation** and allow the explicit native conversation consent dialog. Both a local chat model and speech model must be installed. This is Windows desktop-only, not microphone recording on a remote preview server.
3. While **Listening**, speak for up to 30 seconds. A simple energy gate waits for sustained audio, then about 1.4 seconds of quiet to send the turn. **Send voice turn now** ends capture manually. Background noise can trigger this gate; it is not neural speaker detection.
4. The microphone track is **disabled** during recognition, local AI generation, speech synthesis and playback. The granted stream stays open for the session so Windows may still show a microphone indicator. Focus speaks the completed answer (up to 2,000 characters), then enables the track for the next turn. There is no simultaneous listening or voice interruption/barge-in.
5. **End voice conversation**, Escape, close, hiding the tab/window document or leaving the assistant releases the microphone tracks, stops playback and cancels owned work. No automatic restart. Recognition results arriving after End are discarded without sending. Already-sent turns remain in SQLite chat history. A pending AI reply is stopped; an error ends the loop instead of retrying silently.
6. A session lasts at most five minutes. Twenty seconds without detected speech ends it. Each AI reply has a four-minute wait bound, also subject to the session limit. Start again explicitly to continue.

Voice conversations never attach a selected note or send a typed draft. Normal auto-read is suppressed for voice-generated replies to prevent duplicate/late playback. Dictation remains review-before-send, even when conversation mode is available. Models, ASR/TTS, mechanical voice and hardware limitations are unchanged: this provides a similar interaction layout, **not ChatGPT's real-time voice or intelligence**.

## Hear replies

- Click **Read aloud** below an answer. Click **Stop speaking** to stop it.
- Under Voice, enable **Read new replies aloud while this panel is open** for optional automatic speech after a complete reply. This is off by default; reopening history does not automatically read old messages.
- Output is entirely local using bundled eSpeak-NG voices: English and Urdu are both available without Windows language-pack downloads. The voice is synthetic/mechanical, not a natural cloud voice.
- **Switch by written script** changes between English and Urdu portions of a reply. Roman Urdu is not reliably pronounced; use Urdu script or explicit voice selection. Mixed-language pronunciation is imperfect.
- Reads up to 2,000 characters and skips fenced code blocks/images/URLs. Longer replies remain fully visible as text. Closing the panel, switching chats, or sending a message stops playback. Speakers/output devices still depend on Windows settings.

## Storage and setup

The Windows installer includes the CPU-only whisper.cpp executable and eSpeak-NG speech output engine. No Python, Node, terminal, external speech server, or speech API is needed on your laptop. The speech model is a separate one-time internet download, stored in `%APPDATA%/FOCUS 365/speech-models/`. Once installed, recognition and speech output work offline. Ollama and its separate chat model are still needed for generating AI answers.

Voice preferences are saved in SQLite and included in JSON exports/database backups. Model weights are outside the database and must be downloaded again on another computer. Legacy backups default to voice auto-reading off. Browser preview recognition is deliberately unavailable because the preview server is not your laptop; it can demonstrate the local output engine running on that server.

Only the fixed model source and a restricted HTTPS redirect allowlist can be used. Downloads have size/time limits and checksum verification. The renderer cannot select executables, file paths, download URLs or shell commands. Recognition uses a fixed executable, argument array, CPU-only mode and a timeout. Speech output runs in a cancellable isolated worker; generated WAV data is played locally, not via browser/cloud speech services. Raw model HTML/remote images are not executed/loaded by the Markdown renderer. Copy is a narrow, text-only clipboard command.

See [voice third-party licenses and sources](VOICE-THIRD-PARTY.md).

## Verification boundaries

Automated tests distinguish real local speech generation/recognition from UI protocol fixtures. English and Urdu waveform generation are tested with the actual bundled engine. A separate Windows test downloads the actual Base weights and transcribes whisper.cpp's real English JFK sample through the app's controller. Packaged/installed tests exercise the bundled speech worker and microphone permission wiring using a synthetic Chromium device, not a physical microphone. Browser recording/transcript tests use generated audio and an explicitly mocked recognizer response.

Urdu/mixed-speech **accuracy**, physical microphone quality, speaker audibility, and response speed on your particular Ryzen laptop are not guaranteed by these tests. Small models can mishear, hallucinate speech in noise, or produce weak Urdu responses. Review transcripts and answers; use the Small recognition model or Qwen 2.5 3B chat model if you prefer potential quality over speed. Neither makes the app equivalent to a hosted frontier model.
