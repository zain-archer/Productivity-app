# Offline voice components and source

## whisper.cpp — MIT
Version v1.8.2, source revision `4979e04f5dcaccb36057e059bbaed8a2f5288315`.
Source: https://github.com/ggml-org/whisper.cpp/tree/4979e04f5dcaccb36057e059bbaed8a2f5288315
The installer contains the CPU CLI built from this source and its MIT LICENSE. `scripts/prepare-voice.ps1` records the build options. No vendor binary is downloaded at runtime.

Whisper model weights are separate, user-initiated downloads from https://huggingface.co/ggerganov/whisper.cpp (Base or Small multilingual). The application checks the content SHA-1 published by whisper.cpp before installation. Whisper's original implementation/model license: https://github.com/openai/whisper/blob/main/LICENSE (MIT).

## eSpeak-NG Emscripten — GPL-3.0
`@echogarden/espeak-ng-emscripten` version 0.3.5, copyright its contributors. Its full npm distribution, including JavaScript, language data, COPYING and README, is shipped unchanged alongside the standalone speech adapter, outside the app archive. No paid speech service is used.

Package/source/build instructions: https://github.com/echogarden-project/espeak-ng-emscripten
Underlying source and build scripts: https://github.com/echogarden-project/espeak-ng/tree/fork
The standalone adapter source is `scripts/speech-worker.mjs` in this repository and is licensed GPL-3.0-or-later. It exchanges text/PCM WAV with the application; no proprietary speech engine or API is linked. The included COPYING governs that component; it carries no warranty. The eSpeak voice is synthetic and can sound mechanical, particularly on mixed-language text and Roman Urdu.

Markdown rendering uses react-markdown (MIT) and remark-gfm (MIT), distributed with their npm dependency licenses.
