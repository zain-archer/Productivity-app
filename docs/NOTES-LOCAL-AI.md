# Notes and local AI — FOCUS 365 1.1

## Five tabs, one optional assistant

Notes is the **fifth main navigation tab**. The original Daily Tasks, Goals, Productivity Session, and Progress Dashboard tabs remain. **Ask Focus** opens a contextual chat panel from any tab, not a sixth main tab.

## Notes

- Create, edit, search full text, pin/unpin, and delete with confirmation.
- Notes autosave after a short typing pause and on editor blur. **Ctrl+S** saves immediately.
- An editor stays mounted when switching tabs, so a pending save is not discarded by navigation.
- The status distinguishes saved, saving, unsaved, and save failure. The app warns before closing with an unsaved note.
- A failed/conflicting save keeps the draft visible. Retry, save a new copy, or explicitly discard it and reload the saved version.
- Note writes use optimistic version checks and main-owned timestamps; a stale editor cannot silently overwrite a restored or changed note.
- Each plain-text note supports up to 100,000 characters; titles support 160 characters.
- Notes live in the same local SQLite database as tasks and survive application restarts. They are included in SQLite backups and JSON exports.

## Local chatbot setup on your Windows 11 laptop

Recommended configuration for Ryzen 5 4500U, 16 GB RAM, integrated Radeon graphics:

- **Qwen 2.5 1.5B** as the default model.
- **4 CPU threads**, **2048-token recent context**, **256-token replies**.
- GPU acceleration is explicitly disabled. No dedicated GPU is needed.
- Try **Llama 3.2 1B** as an alternative for shorter, simpler replies. **Qwen 2.5 3B** is also available but is likely slower.
- Model download sizes shown are approximate. Ollama itself also requires storage. Keep several GB free; budgeting around **8–10 GB** for the runtime, one compact model and installation headroom is prudent. Actual usage varies by runtime version.

### One-time setup — no terminal needed

1. Install FOCUS 365 1.1, then click **Ask Focus** in the top bar.
2. Expand **Local setup** and click **Get Ollama for Windows**. This opens the official download page. Install the free Ollama runtime, then open Ollama from the Windows Start menu.
3. Return to FOCUS 365 and click **Check connection**. The app checks only `127.0.0.1:11434`.
4. Select **Qwen 2.5 · 1.5B** and click **Download model**. This requires internet once and downloads roughly 1 GB of model weights through Ollama. The app shows real download progress and supports cancellation.
5. When the model is ready, type a message. After the download, local chats work without internet, provided Ollama is running on this computer.

There are **no API keys, API fees, cloud chatbot accounts, or subscriptions** in this integration. Hardware, storage, electricity, and your internet download connection are not supplied by the application. Model performance and answer quality vary; the app does not promise instant or hosted-frontier-model quality responses on a low-power laptop.

### Using the assistant

- Start a new conversation, revisit saved chats, stop an active reply, or delete a conversation with confirmation.
- Replies stream as text arrives. Closing the panel does not cancel an ongoing reply.
- Only one reply or model download may run at a time. If another chat is generating, the panel offers a way back to it.
- Chat history stays in local SQLite. An interrupted reply is labelled as interrupted after restart; no fabricated answer is substituted.
- Click **Save as note** on a reply to create a real, editable note.
- Adjust CPU threads, recent context, and reply length under **CPU & response settings**. Longer context/replies cost memory and time.
- Entire conversations are saved; only a bounded recent context is sent to the model. Very long input/context can be shortened. Start a new conversation after 500 messages.
- The first reply may be slower while Ollama loads the model. A five-minute reply timeout prevents an indefinitely stuck request; model downloads have a separate 30-minute timeout.

## Note attachments and privacy

No notes, goals, or tasks are automatically added to prompts. Use a note's **Ask Focus** button or the optional attachment selector to explicitly attach a note excerpt to your next message.

An attachment saves a snapshot of up to **6,000 characters** in that conversation; the model may receive a shorter excerpt to fit its context budget. Deleting the original note does not erase a snapshot already attached to a conversation; delete that conversation to remove those messages. Original notes are not deleted when a chat is deleted.

The renderer cannot choose a network endpoint, shell command, executable path, or arbitrary model. Main-process requests use a fixed loopback origin, reject redirects, enforce a small local-model allowlist, and explicitly request CPU inference. Cloud model names and remote-model entries are excluded. The assistant has no tools to run commands, browse the web, or alter tasks/notes. Its answers are selectable text (safe Markdown in version 1.2), never executed as raw HTML.

The app only opens the fixed official Ollama download URL on an explicit button click. Ollama's model download contacts its registry; this is the intentional, opt-in network step. Normal chats are sent to the local runtime, not a hosted AI provider. Like other local files/services, protection also depends on the security of your Windows user account and the software installed on your machine.

## Upgrade and recovery

SQLite schema **v2** adds notes, conversations and chat messages using a forward migration. Existing v1 task/goal/session records are kept. Back up your database before upgrading. The app identity and userData path are unchanged.

JSON export **v2** includes notes, conversations, message snapshots, and assistant preferences. Legacy v1 exports remain importable, with empty notes/chat sections. Import is a confirmed replacement, not a merge; a recovery copy is saved first. Broken conversation references or duplicate IDs reject the entire import. Finish/cancel a reply or download before replacing data.

Ollama's runtime and model files are owned by Ollama, outside the FOCUS 365 database and installer. FOCUS backups include chat history and selected settings, **not** model weights; reinstall/download them separately if moving to another computer.

## Preview and testing boundaries

The browser inspection preview runs its service on the preview host. It cannot reach Ollama on your Windows laptop. Use the installed Electron application for on-device chat. The renderer's network access remains restricted; main-process IPC owns the local connection.

Automated browser tests use a clearly labelled **protocol fixture** under `tests/fixtures`, outside production code. Unit tests inject bounded HTTP responses to cover streaming and failure conditions. These are protocol/UI checks, not proof of model quality. A separate `test:local-model` script and CI job download the real recommended model and run the actual application controller against Ollama on CPU; its result is recorded separately in the release verification report.

## Version 1.2 voice extension
See [voice setup and boundaries](VOICE-ASSISTANT.md) for explicit microphone recording, local Urdu/English recognition and offline spoken answers. Core Ollama setup and the five-tab layout remain unchanged.
