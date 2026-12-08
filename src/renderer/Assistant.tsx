import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MessageCircle,
  X,
  Plus,
  Pause,
  Play,
  PhoneOff,
  Trash2,
  Send,
  Square,
  Download,
  RefreshCw,
  ShieldCheck,
  Cpu,
  ChevronDown,
  NotebookPen,
  Paperclip,
  ArrowUpRight,
  Loader2,
  AlertCircle,
  Bot,
  User,
  Check,
  Mic,
  Volume2,
} from 'lucide-react';
import { bridge, useApp } from './store';
import { Modal } from './components';
import {
  defaultAssistantSettings,
  localModels,
  type Note,
  type Conversation,
  type ChatMessage,
  type AssistantStatus,
  type AssistantSettings,
  type ChatEvent,
} from '../shared/assistant';
type VoiceRecognitionEvent = {
  resultIndex?: number;
  results?: ArrayLike<ArrayLike<{ transcript?: string; isFinal?: boolean }>>;
};
type VoiceRecognition = {
  start: () => void;
  stop: () => void;
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: VoiceRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};
type VoiceRecognitionConstructor = new () => VoiceRecognition;
function speechChunks(text: string, limit = 760): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [text];
  const output: string[] = [];
  let part = '';
  for (const sentence of sentences) {
    if ((part + sentence).length > limit && part) {
      output.push(part.trim());
      part = '';
    }
    if (sentence.length > limit) {
      for (let i = 0; i < sentence.length; i += limit)
        output.push(sentence.slice(i, i + limit).trim());
    } else part += `${sentence} `;
  }
  if (part.trim()) output.push(part.trim());
  return output;
}
function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map(existing.map((m) => [m.id, m]));
  for (const message of incoming) {
    const old = map.get(message.id);
    if (old && old.status !== 'streaming' && message.status === 'streaming') continue;
    if (old && old.status === message.status && old.content.length > message.content.length)
      continue;
    map.set(message.id, message);
  }
  return [...map.values()].sort((a, b) => a.createdAt - b.createdAt);
}
export function ChatAssistant({
  open,
  onClose,
  notes,
  attachment,
}: {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  attachment: { id: string; key: number } | null;
}) {
  const [runtime, setRuntime] = useState<AssistantStatus | null>(null),
    [settings, setSettings] = useState<AssistantSettings>(defaultAssistantSettings),
    [setup, setSetup] = useState(false),
    [checking, setChecking] = useState(false),
    [operation, setOperation] = useState(false),
    [conversations, setConversations] = useState<Conversation[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [messages, setMessages] = useState<ChatMessage[]>([]),
    [text, setText] = useState(''),
    [noteId, setNoteId] = useState(''),
    [error, setError] = useState(''),
    [deleting, setDeleting] = useState(false),
    [sending, setSending] = useState(false),
    [historyLoading, setHistoryLoading] = useState(false),
    [listening, setListening] = useState(false),
    [speaking, setSpeaking] = useState(false),
    [voiceMode, setVoiceMode] = useState(false),
    [voicePaused, setVoicePaused] = useState(false),
    [muted, setMuted] = useState(false),
    [interimTranscript, setInterimTranscript] = useState(''),
    [speechRate, setSpeechRate] = useState(1),
    [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]),
    [speechVoice, setSpeechVoice] = useState(''),
    [kokoroStatus, setKokoroStatus] = useState<{
      ready: boolean;
      loading: boolean;
      downloaded: boolean;
      message: string;
    } | null>(null),
    [whisperProgress, setWhisperProgress] = useState<
      import('../shared/assistant').WhisperEngineProgress | null
    >(null),
    [whisperInstalled, setWhisperInstalled] = useState(false),
    [whisperEngineAvailable, setWhisperEngineAvailable] = useState(false),
    [speechBackend, setSpeechBackend] = useState<'whisper' | 'browser' | null>(null),
    [transcribing, setTranscribing] = useState(false);
  const recognition = useRef<VoiceRecognition | null>(null),
    voiceModeRef = useRef(false),
    pausedRef = useRef(false),
    mutedRef = useRef(false),
    mediaStreamRef = useRef<MediaStream | null>(null),
    audioContextRef = useRef<AudioContext | null>(null),
    audioProcessorRef = useRef<ScriptProcessorNode | null>(null),
    audioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null),
    audioChunksRef = useRef<Float32Array[]>([]),
    speechFramesRef = useRef(0),
    silenceMsRef = useRef(0),
    whisperBusyRef = useRef(false),
    audioRef = useRef<HTMLAudioElement | null>(null),
    ttsTurnRef = useRef(0),
    speakingRef = useRef(false);
  const runtimeRef = useRef<AssistantStatus | null>(null);
  runtimeRef.current = runtime;
  const selectedRef = useRef<string | null>(null),
    scroll = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    initialized = useRef(false),
    openRef = useRef(open);
  openRef.current = open;
  speakingRef.current = speaking;
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'The local assistant could not complete this action');
  const list = useCallback(async () => {
    const result = (await bridge.request('chat.list')) as Conversation[];
    setConversations(result);
    return result;
  }, []);
  const choose = useCallback(async (id: string | null) => {
    selectedRef.current = id;
    setSelected(id);
    setMessages([]);
    setError('');
    if (!id) {
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    try {
      const result = (await bridge.request('chat.history', { id })) as ChatMessage[];
      if (selectedRef.current === id) setMessages((old) => mergeMessages(old, result));
    } catch (e) {
      if (selectedRef.current === id) fail(e);
    } finally {
      if (selectedRef.current === id) setHistoryLoading(false);
    }
  }, []);
  const check = useCallback(async () => {
    setChecking(true);
    try {
      const result = (await bridge.request('chat.status')) as AssistantStatus;
      setRuntime(result);
      setSettings(result.settings);
      if (!result.available || !result.installedModels.includes(result.settings.model))
        setSetup(true);
      return result;
    } catch (e) {
      fail(e);
      return null;
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    void (async () => {
      const status = await check();
      try {
        const chats = await list();
        if (!initialized.current) {
          initialized.current = true;
          await choose(status?.active?.conversationId ?? chats[0]?.id ?? null);
        }
      } catch (e) {
        fail(e);
      }
    })();
    setTimeout(() => input.current?.focus(), 100);
  }, [open, check, list, choose]);
  useEffect(() => {
    if (!open || !window.focus365) return;
    void bridge
      .request('voice.kokoro.status')
      .then((value) => setKokoroStatus(value as typeof kokoroStatus))
      .catch(() => setKokoroStatus(null));
    return bridge.subscribeKokoro((status) => setKokoroStatus(status));
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void bridge
      .request('voice.whisper.status', { model: settings.whisperModel })
      .then((value) => {
        const status = value as {
          installed: boolean;
          engineAvailable: boolean;
          state?: import('../shared/assistant').WhisperEngineProgress | null;
        };
        if (alive) {
          setWhisperInstalled(status.installed);
          setWhisperEngineAvailable(status.engineAvailable);
          setWhisperProgress(status.state ?? null);
        }
      })
      .catch(() => {
        if (alive) setWhisperInstalled(false);
      });
    const unsubscribe = bridge.subscribeVoice((progress) => {
      setWhisperProgress(progress);
      if (progress.status === 'ready' || progress.status === 'unavailable')
        setWhisperInstalled(progress.status === 'ready' || progress.downloaded > 0);
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [open, settings.whisperModel]);
  useEffect(() => {
    if (attachment) {
      setNoteId(attachment.id);
      setSetup(false);
    }
  }, [attachment]);
  useEffect(
    () =>
      bridge.subscribeChat((event: ChatEvent) => {
        if (event.type === 'message') {
          if (
            event.message.role === 'assistant' &&
            event.message.status === 'complete' &&
            voiceModeRef.current &&
            event.message.content
          ) {
            window.speechSynthesis?.cancel();
            audioRef.current?.pause();
            if (settings.speechOutput === 'kokoro' && window.focus365) {
              const turn = ++ttsTurnRef.current;
              setSpeaking(true);
              void (async () => {
                try {
                  for (const chunk of speechChunks(event.message.content)) {
                    if (turn !== ttsTurnRef.current || !voiceModeRef.current) return;
                    const response = (await bridge.request('voice.kokoro.speak', {
                      text: chunk,
                      voice: settings.kokoroVoice,
                      speed: speechRate,
                    })) as { wav: string };
                    if (turn !== ttsTurnRef.current || !voiceModeRef.current) return;
                    const audio = new Audio(`data:audio/wav;base64,${response.wav}`);
                    audioRef.current = audio;
                    await new Promise<void>((resolve, reject) => {
                      audio.onended = () => resolve();
                      audio.onerror = () => reject(new Error('Kokoro audio playback failed.'));
                      void audio.play().catch(reject);
                    });
                  }
                } catch (reason) {
                  fail(reason);
                } finally {
                  if (turn === ttsTurnRef.current) {
                    setSpeaking(false);
                    if (
                      voiceModeRef.current &&
                      !pausedRef.current &&
                      !mutedRef.current &&
                      speechBackend !== 'whisper'
                    ) {
                      try {
                        recognition.current?.start();
                        setListening(true);
                      } catch {
                        /* already listening */
                      }
                    }
                  }
                }
              })();
            } else {
              const utterance = new SpeechSynthesisUtterance(event.message.content);
              utterance.rate = speechRate;
              utterance.voice = availableVoices.find((voice) => voice.name === speechVoice) ?? null;
              utterance.onstart = () => {
                setListening(false);
                setSpeaking(true);
              };
              utterance.onend = () => {
                setSpeaking(false);
                if (
                  voiceModeRef.current &&
                  !pausedRef.current &&
                  !mutedRef.current &&
                  speechBackend !== 'whisper'
                ) {
                  try {
                    recognition.current?.start();
                    setListening(true);
                  } catch {
                    /* recognition active */
                  }
                }
              };
              window.speechSynthesis?.speak(utterance);
            }
          }
          if (selectedRef.current === event.message.conversationId)
            setMessages((old) => mergeMessages(old, [event.message]));
          if (event.message.status !== 'streaming' && openRef.current) void list().catch(fail);
        } else if (event.type === 'activity') {
          setRuntime((old) => (old ? { ...old, active: event.active } : old));
          if (!event.active && openRef.current) void list().catch(fail);
        } else {
          setRuntime((old) => (old ? { ...old, download: event.progress } : old));
          if (event.progress?.status === 'success' && openRef.current) void check();
        }
      }),
    [
      check,
      list,
      speechRate,
      speechVoice,
      availableVoices,
      settings.speechOutput,
      settings.kokoroVoice,
      speechBackend,
    ],
  );
  useEffect(() => {
    scroll.current?.scrollIntoView({ block: 'end', behavior: 'auto' });
  }, [messages, open]);
  useEffect(() => {
    if (open) {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !deleting) onClose();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
  }, [open, onClose, deleting]);
  const downloadActive =
      !!runtime?.download && !['success', 'error', 'cancelled'].includes(runtime.download.status),
    active = runtime?.active,
    busy = !!active || downloadActive || sending,
    ready = runtime?.available && runtime.installedModels.includes(settings.model),
    chosenModel = localModels.find((m) => m.id === settings.model)!;
  async function saveSettings(patch: Partial<AssistantSettings>) {
    setOperation(true);
    setError('');
    try {
      const value = (await bridge.request('chat.settings', {
        ...settings,
        ...patch,
      })) as AssistantSettings;
      setSettings(value);
      setRuntime((old) => (old ? { ...old, settings: value } : old));
    } catch (e) {
      fail(e);
    } finally {
      setOperation(false);
    }
  }
  async function send(content = text, voiceTurn = false) {
    if (!content.trim() || (!voiceTurn && busy) || operation || !ready) return;
    setSending(true);
    setError('');
    try {
      const result = (await bridge.request('chat.send', {
        conversationId: selectedRef.current,
        content,
        noteId: noteId || null,
      })) as { conversation: Conversation; user: ChatMessage; assistant: ChatMessage };
      selectedRef.current = result.conversation.id;
      setSelected(result.conversation.id);
      setMessages((old) => mergeMessages(old, [result.user, result.assistant]));
      setRuntime((old) =>
        old
          ? {
              ...old,
              active: { conversationId: result.conversation.id, messageId: result.assistant.id },
            }
          : old,
      );
      setText('');
      setNoteId('');
      const saved = (await bridge.request('chat.history', {
        id: result.conversation.id,
      })) as ChatMessage[];
      if (selectedRef.current === result.conversation.id)
        setMessages((old) => mergeMessages(old, saved));
      if (saved.find((message) => message.id === result.assistant.id)?.status !== 'streaming')
        setRuntime((old) =>
          old
            ? { ...old, active: old.active?.messageId === result.assistant.id ? null : old.active }
            : old,
        );
      await list();
    } catch (e) {
      fail(e);
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }
  async function transcribeWhisperTurn(floatChunks: Float32Array[], sampleRate: number) {
    whisperBusyRef.current = true;
    setTranscribing(true);
    setListening(false);
    setInterimTranscript('Transcribing locally…');
    try {
      const length = floatChunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const joined = new Float32Array(length);
      let offset = 0;
      for (const chunk of floatChunks) {
        joined.set(chunk, offset);
        offset += chunk.length;
      }
      const ratio = sampleRate / 16000;
      const pcm = new Uint8Array(Math.floor(joined.length / ratio) * 2);
      const view = new DataView(pcm.buffer);
      for (let i = 0; i < pcm.length / 2; i++) {
        const sourceIndex = i * ratio;
        const left = Math.floor(sourceIndex);
        const mix = sourceIndex - left;
        const sample =
          (joined[left] ?? 0) * (1 - mix) +
          (joined[Math.min(left + 1, joined.length - 1)] ?? 0) * mix;
        view.setInt16(
          i * 2,
          Math.max(-1, Math.min(1, sample)) * (sample < 0 ? 32768 : 32767),
          true,
        );
      }
      let binary = '';
      for (let i = 0; i < pcm.length; i += 0x8000)
        binary += String.fromCharCode(...pcm.subarray(i, Math.min(i + 0x8000, pcm.length)));
      const result = (await bridge.request('voice.whisper.transcribe', {
        model: settings.whisperModel,
        pcm: btoa(binary),
      })) as { text: string; cancelled: boolean };
      if (result.text?.trim() && !result.cancelled && voiceModeRef.current) {
        const phrase = result.text.trim();
        setInterimTranscript('');
        setText(phrase);
        window.speechSynthesis?.cancel();
        const interrupted = !!runtimeRef.current?.active;
        if (interrupted) {
          try {
            await bridge.request('chat.stop');
          } catch {
            /* best effort cancellation */
          }
          setRuntime((old) => (old ? { ...old, active: null } : old));
        }
        window.setTimeout(() => void send(phrase, true), interrupted ? 250 : 0);
      }
    } catch (e) {
      fail(e);
      setInterimTranscript('');
    } finally {
      whisperBusyRef.current = false;
      setTranscribing(false);
      if (voiceModeRef.current && !pausedRef.current && !mutedRef.current) setListening(true);
    }
  }
  async function startWhisperMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('This app cannot access a microphone on this device.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    mediaStreamRef.current = stream;
    const context = new AudioContext({ sampleRate: 16000 });
    audioContextRef.current = context;
    const source = context.createMediaStreamSource(stream);
    audioSourceRef.current = source;
    const processor = context.createScriptProcessor(4096, 1, 1);
    audioProcessorRef.current = processor;
    audioChunksRef.current = [];
    speechFramesRef.current = 0;
    silenceMsRef.current = 0;
    processor.onaudioprocess = (event) => {
      if (!voiceModeRef.current || pausedRef.current || mutedRef.current || whisperBusyRef.current)
        return;
      const input = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input);
      const frameMs = (input.length / context.sampleRate) * 1000;
      let energy = 0;
      for (let i = 0; i < input.length; i++) energy += input[i] * input[i];
      const rms = Math.sqrt(energy / input.length);
      if (speakingRef.current && rms > 0.022) {
        // Barge-in: immediately stop the current audio; the captured utterance continues to Whisper.
        ++ttsTurnRef.current;
        audioRef.current?.pause();
        audioRef.current = null;
        window.speechSynthesis?.cancel();
        setSpeaking(false);
        const activeGeneration = !!runtimeRef.current?.active;
        if (activeGeneration) {
          void bridge.request('chat.stop').catch(() => {});
          setRuntime((old) => (old ? { ...old, active: null } : old));
        }
      }
      if (rms > 0.012) {
        speechFramesRef.current++;
        silenceMsRef.current = 0;
        audioChunksRef.current.push(copy);
        if (speechFramesRef.current >= 2) {
          setListening(true);
          setInterimTranscript('Speech detected · capturing locally');
        }
      } else if (speechFramesRef.current >= 2) {
        audioChunksRef.current.push(copy);
        silenceMsRef.current += frameMs;
      }
      const utteranceSamples = audioChunksRef.current.reduce((sum, chunk) => sum + chunk.length, 0);
      if (
        speechFramesRef.current >= 2 &&
        (silenceMsRef.current >= 850 || utteranceSamples >= context.sampleRate * 28)
      ) {
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        speechFramesRef.current = 0;
        silenceMsRef.current = 0;
        void transcribeWhisperTurn(chunks, context.sampleRate);
      }
    };
    source.connect(processor);
    const silentOutput = context.createGain();
    silentOutput.gain.value = 0;
    processor.connect(silentOutput);
    silentOutput.connect(context.destination);
    voiceModeRef.current = true;
    pausedRef.current = false;
    mutedRef.current = false;
    setVoiceMode(true);
    setVoicePaused(false);
    setMuted(false);
    setSpeechBackend('whisper');
    setListening(true);
    setError('');
  }
  function stopWhisperMicrophone() {
    if (audioProcessorRef.current) {
      audioProcessorRef.current.onaudioprocess = null;
      audioProcessorRef.current.disconnect();
    }
    audioSourceRef.current?.disconnect();
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    void audioContextRef.current?.close();
    audioProcessorRef.current = null;
    audioSourceRef.current = null;
    mediaStreamRef.current = null;
    audioContextRef.current = null;
    audioChunksRef.current = [];
    speechFramesRef.current = 0;
    silenceMsRef.current = 0;
  }
  async function toggleVoice() {
    if (voiceMode) {
      if (listening || voicePaused) pauseVoice();
      else if (muted) toggleMute();
      return;
    }
    pausedRef.current = false;
    mutedRef.current = false;
    setVoicePaused(false);
    setMuted(false);
    try {
      let backend: 'whisper' | 'browser' =
        settings.speechEngine === 'browser' ? 'browser' : 'whisper';
      if (backend === 'whisper' && !window.focus365) {
        if (settings.speechEngine === 'whisper')
          throw new Error('Whisper Offline requires the installed desktop application.');
        backend = 'browser';
        setError(
          'Whisper is available in the installed desktop app; using Browser Speech in this preview. Browser recognition may use an external service.',
        );
      }
      if (backend === 'whisper') {
        const status = (await bridge.request('voice.whisper.status', {
          model: settings.whisperModel,
        })) as { installed: boolean; engineAvailable: boolean; engineError: string | null };
        setWhisperInstalled(status.installed);
        setWhisperEngineAvailable(status.engineAvailable);
        if (!status.engineAvailable && settings.speechEngine === 'whisper')
          throw new Error(
            `Whisper engine unavailable: ${status.engineError ?? 'install the app runtime again.'}`,
          );
        if (!status.engineAvailable || !status.installed) {
          if (settings.speechEngine === 'whisper')
            throw new Error(
              `The Whisper ${settings.whisperModel} model is not installed. Download it in Ask Focus settings, or choose Browser Speech.`,
            );
          backend = 'browser';
          setError(
            'Whisper model not installed; using Browser Speech because Automatic mode is selected. Browser recognition may use an external service.',
          );
        }
      }
      if (backend === 'whisper') {
        await startWhisperMicrophone();
        return;
      }
      const win = window as Window & {
        SpeechRecognition?: VoiceRecognitionConstructor;
        webkitSpeechRecognition?: VoiceRecognitionConstructor;
      };
      const SpeechRecognition = win.SpeechRecognition ?? win.webkitSpeechRecognition;
      if (!SpeechRecognition)
        throw new Error(
          'Browser Speech Recognition is unavailable. Select Whisper Offline and install its model.',
        );
      const instance = new SpeechRecognition();
      instance.lang = navigator.language || 'en-US';
      instance.interimResults = true;
      instance.continuous = true;
      instance.maxAlternatives = 1;
      instance.onresult = (event: VoiceRecognitionEvent) => {
        let finalText = '';
        let interim = '';
        for (let i = event.resultIndex ?? 0; i < (event.results?.length ?? 0); i++) {
          const result = event.results![i];
          const transcript = String(result?.[0]?.transcript ?? '');
          if (result?.[0]?.isFinal) finalText += `${transcript} `;
          else interim += transcript;
        }
        setInterimTranscript(interim.trim());
        if (finalText.trim() && voiceModeRef.current) {
          const phrase = finalText.trim();
          setInterimTranscript('');
          setText(phrase);
          window.speechSynthesis?.cancel();
          const interrupted = !!runtimeRef.current?.active;
          void (async () => {
            if (interrupted) {
              try {
                await bridge.request('chat.stop');
              } catch {
                /* best effort */
              }
              setRuntime((old) => (old ? { ...old, active: null } : old));
            }
            window.setTimeout(() => void send(phrase, true), interrupted ? 250 : 0);
          })();
        }
      };
      instance.onerror = () => {
        setListening(false);
        setError('Could not access the microphone. Check the microphone permission.');
      };
      instance.onend = () => {
        setListening(false);
        if (voiceModeRef.current && !pausedRef.current && !mutedRef.current)
          window.setTimeout(() => {
            if (voiceModeRef.current && !pausedRef.current && !mutedRef.current)
              try {
                instance.start();
                setListening(true);
              } catch {
                /* already active */
              }
          }, 180);
      };
      recognition.current = instance;
      voiceModeRef.current = true;
      setVoiceMode(true);
      setSpeechBackend('browser');
      setError('');
      instance.start();
      setListening(true);
    } catch (e) {
      voiceModeRef.current = false;
      setVoiceMode(false);
      setListening(false);
      fail(e);
    }
  }
  function endVoice() {
    voiceModeRef.current = false;
    pausedRef.current = false;
    mutedRef.current = false;
    setVoiceMode(false);
    setVoicePaused(false);
    setMuted(false);
    setListening(false);
    setSpeaking(false);
    setInterimTranscript('');
    recognition.current?.stop();
    stopWhisperMicrophone();
    void bridge.request('voice.whisper.stop').catch(() => {});
    window.speechSynthesis?.cancel();
    ++ttsTurnRef.current;
    audioRef.current?.pause();
    audioRef.current = null;
  }
  function pauseVoice() {
    const next = !voicePaused;
    pausedRef.current = next;
    setVoicePaused(next);
    if (next) {
      audioRef.current?.pause();
      if (speechBackend === 'whisper') stopWhisperMicrophone();
      else recognition.current?.stop();
      window.speechSynthesis?.pause();
      setListening(false);
    } else {
      if (audioRef.current && !audioRef.current.ended) void audioRef.current.play().catch(fail);
      window.speechSynthesis?.resume();
      if (speechBackend === 'whisper') void startWhisperMicrophone().catch(fail);
      else
        try {
          recognition.current?.start();
          setListening(true);
        } catch {
          /* already active */
        }
    }
  }
  function toggleMute() {
    const next = !muted;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      if (speechBackend === 'whisper') stopWhisperMicrophone();
      else recognition.current?.stop();
      setListening(false);
    } else if (!voicePaused) {
      if (speechBackend === 'whisper') void startWhisperMicrophone().catch(fail);
      else
        try {
          recognition.current?.start();
          setListening(true);
        } catch {
          /* already active */
        }
    }
  }
  useEffect(() => {
    if (!open && voiceModeRef.current) endVoice();
  }, [open]);
  useEffect(() => {
    const synthesis = window.speechSynthesis;
    if (!synthesis) return;
    const refreshVoices = () => setAvailableVoices(synthesis.getVoices());
    refreshVoices();
    synthesis.addEventListener('voiceschanged', refreshVoices);
    return () => synthesis.removeEventListener('voiceschanged', refreshVoices);
  }, []);
  useEffect(
    () => () => {
      voiceModeRef.current = false;
      recognition.current?.stop();
      stopWhisperMicrophone();
      void bridge.request('voice.whisper.stop').catch(() => {});
      window.speechSynthesis?.cancel();
    },
    [],
  );
  if (!open) return null;
  return (
    <aside className="assistant-drawer" role="complementary" aria-label="Focus local AI assistant">
      <header className="assistant-heading">
        <div className="assistant-logo">
          <MessageCircle size={21} />
        </div>
        <div>
          <h2>A little help thinking.</h2>
          <p>
            <span className={`status-dot ${ready ? '' : 'not-ready'}`} />
            Focus AI · on-device, no API fees
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="Close assistant"
          title="Close assistant"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </header>
      <div className="assistant-history-controls">
        <label>
          <span className="sr-only">Conversation</span>
          <select
            aria-label="Conversation"
            value={selected ?? ''}
            onChange={(e) => void choose(e.target.value || null)}
          >
            <option value="">New conversation</option>
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <button
          className="icon-button"
          aria-label="New conversation"
          title="New conversation"
          onClick={() => {
            void choose(null);
            setNoteId('');
          }}
        >
          <Plus size={17} />
        </button>
        <button
          className="icon-button danger"
          aria-label="Delete conversation"
          title="Delete conversation"
          disabled={!selected || active?.conversationId === selected}
          onClick={() => setDeleting(true)}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <button
        className="assistant-setup-toggle"
        onClick={() => setSetup(!setup)}
        aria-expanded={setup}
      >
        <span>
          <Cpu size={14} />
          {chosenModel.label}
          <i />
          {checking ? 'Checking…' : ready ? 'Local · CPU mode' : 'Local setup needed'}
        </span>
        <ChevronDown size={14} />
      </button>
      {setup && (
        <div className="assistant-setup">
          <div className="assistant-setup-title">
            <strong>Your laptop is the server.</strong>
            <button
              className="icon-button"
              title="Check local connection"
              aria-label="Check local connection"
              disabled={checking}
              onClick={() => void check()}
            >
              <RefreshCw size={14} className={checking ? 'spin' : ''} />
            </button>
          </div>
          <p>
            Install the free Ollama runtime once. Download a model, then chat without internet or
            API fees. Models are stored by Ollama, outside this app.
          </p>
          {!runtime?.available && (
            <div className="runtime-notice">
              <AlertCircle size={15} />
              <span>{runtime?.message ?? 'Checking Ollama on this computer…'}</span>
            </div>
          )}
          <div className="runtime-actions">
            {!runtime?.available && (
              <button
                className="button"
                onClick={async () => {
                  try {
                    await bridge.request('chat.install');
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Get Ollama for Windows
                <ArrowUpRight size={13} />
              </button>
            )}
            <button className="button" disabled={checking} onClick={() => void check()}>
              <RefreshCw size={13} />
              Check connection
            </button>
          </div>
          <label className="field">
            <span>Local model</span>
            <select
              aria-label="Local model"
              disabled={busy || operation}
              value={settings.model}
              onChange={(e) =>
                void saveSettings({ model: e.target.value as AssistantSettings['model'] })
              }
            >
              {localModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · {m.download}
                  {runtime?.installedModels.includes(m.id) ? ' · Installed' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="model-description">
            {chosenModel.description}. Your integrated AMD GPU is not required.
          </p>
          {ready ? (
            <div className="model-ready">
              <Check size={14} />
              Model installed and ready on this computer
            </div>
          ) : (
            <button
              className="button primary model-download"
              disabled={!runtime?.available || busy || operation}
              onClick={async () => {
                setError('');
                try {
                  await bridge.request('chat.download', { model: settings.model });
                  await check();
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Download size={14} />
              Download model · {chosenModel.download}
            </button>
          )}
          {runtime?.download && (
            <div className="model-download-progress" role="status">
              <div>
                <span>{runtime.download.status}</span>
                <span>
                  {runtime.download.total
                    ? `${Math.min(100, Math.round((runtime.download.completed / runtime.download.total) * 100))}%`
                    : ''}
                </span>
              </div>
              {runtime.download.total > 0 && (
                <progress max={runtime.download.total} value={runtime.download.completed} />
              )}
              {runtime.download.error && <p className="form-error">{runtime.download.error}</p>}
              {downloadActive && (
                <button
                  className="text-link"
                  onClick={async () => {
                    try {
                      await bridge.request('chat.download.cancel');
                    } catch (e) {
                      fail(e);
                    }
                  }}
                >
                  Cancel download
                </button>
              )}
            </div>
          )}
          <details className="assistant-advanced">
            <summary>CPU, response & voice settings</summary>
            <div>
              <label className="field">
                <span>Speech recognition engine</span>
                <select
                  aria-label="Speech recognition engine"
                  value={settings.speechEngine}
                  onChange={(e) =>
                    void saveSettings({
                      speechEngine: e.target.value as AssistantSettings['speechEngine'],
                    })
                  }
                >
                  <option value="automatic">Automatic · Whisper first</option>
                  <option value="whisper">Whisper Offline · never use browser speech</option>
                  <option value="browser">Browser Speech · may use an external service</option>
                </select>
              </label>
              <label className="field">
                <span>Whisper model</span>
                <select
                  aria-label="Whisper model"
                  value={settings.whisperModel}
                  onChange={(e) =>
                    void saveSettings({
                      whisperModel: e.target.value as AssistantSettings['whisperModel'],
                    })
                  }
                >
                  <option value="tiny.en">Tiny English · ~75 MB</option>
                  <option value="tiny">Tiny multilingual · ~75 MB</option>
                  <option value="base.en">Base English · ~142 MB</option>
                  <option value="base">Base multilingual · ~142 MB</option>
                  <option value="small.en">Small English · ~466 MB</option>
                  <option value="small">Small multilingual · ~466 MB</option>
                </select>
              </label>
              <div className="whisper-model-actions">
                <span
                  className={`whisper-state ${whisperInstalled && whisperEngineAvailable ? 'ready' : ''}`}
                >
                  {whisperProgress?.status === 'loading'
                    ? 'Loading model…'
                    : whisperProgress?.status === 'downloading'
                      ? `Downloading · ${Math.round((100 * whisperProgress.downloaded) / Math.max(1, whisperProgress.total))}%`
                      : whisperProgress?.status === 'error'
                        ? `Error · ${whisperProgress.error}`
                        : !whisperEngineAvailable
                          ? 'Whisper native engine unavailable'
                          : whisperInstalled
                            ? 'Whisper model installed · local CPU'
                            : 'Model not installed'}
                </span>
                {!whisperInstalled && (
                  <button
                    type="button"
                    className="button"
                    disabled={!whisperEngineAvailable || whisperProgress?.status === 'downloading'}
                    onClick={async () => {
                      try {
                        await bridge.request('voice.whisper.download', {
                          model: settings.whisperModel,
                        });
                        const info = (await bridge.request('voice.whisper.status', {
                          model: settings.whisperModel,
                        })) as { installed: boolean; engineAvailable: boolean };
                        setWhisperInstalled(info.installed);
                        setWhisperEngineAvailable(info.engineAvailable);
                      } catch (e) {
                        fail(e);
                      }
                    }}
                  >
                    <Download size={12} /> Download Whisper model
                  </button>
                )}
                {whisperProgress?.status === 'downloading' && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => void bridge.request('voice.whisper.cancel').catch(fail)}
                  >
                    Cancel
                  </button>
                )}
                {whisperInstalled && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={async () => {
                      try {
                        const info = (await bridge.request('voice.whisper.remove', {
                          model: settings.whisperModel,
                        })) as { installed: boolean };
                        setWhisperInstalled(info.installed);
                      } catch (e) {
                        fail(e);
                      }
                    }}
                  >
                    Remove model
                  </button>
                )}
              </div>
              <p className="voice-engine-notice">
                Whisper runs locally after the model is downloaded. Automatic mode falls back to
                browser speech only if Whisper is unavailable. Audio is processed in memory and not
                saved.
              </p>
              <label className="field">
                <span>Spoken response engine</span>
                <select
                  aria-label="Spoken response engine"
                  value={settings.speechOutput}
                  onChange={(e) =>
                    void saveSettings({
                      speechOutput: e.target.value as AssistantSettings['speechOutput'],
                    })
                  }
                >
                  <option value="system">System voice</option>
                  <option value="kokoro">Kokoro · local neural voice</option>
                </select>
              </label>
              {settings.speechOutput === 'kokoro' && (
                <>
                  <label className="field">
                    <span>Kokoro voice</span>
                    <select
                      aria-label="Kokoro voice"
                      value={settings.kokoroVoice}
                      onChange={(e) =>
                        void saveSettings({
                          kokoroVoice: e.target.value as AssistantSettings['kokoroVoice'],
                        })
                      }
                    >
                      <option value="af_heart">Heart · American female</option>
                      <option value="af_bella">Bella · American female</option>
                      <option value="af_nova">Nova · American female</option>
                      <option value="af_sarah">Sarah · American female</option>
                      <option value="am_adam">Adam · American male</option>
                      <option value="am_michael">Michael · American male</option>
                      <option value="bf_emma">Emma · British female</option>
                      <option value="bm_george">George · British male</option>
                    </select>
                  </label>
                  <div className="whisper-model-actions">
                    <span className={`whisper-state ${kokoroStatus?.ready ? 'ready' : ''}`}>
                      {kokoroStatus?.message ?? 'Kokoro engine unavailable in browser preview.'}
                    </span>
                    <button
                      type="button"
                      className="button"
                      disabled={!!kokoroStatus?.loading || !window.focus365}
                      onClick={async () => {
                        try {
                          setKokoroStatus({
                            ready: false,
                            loading: true,
                            downloaded: false,
                            message: 'Loading Kokoro model… first setup downloads model files.',
                          });
                          const status = (await bridge.request(
                            'voice.kokoro.load',
                          )) as typeof kokoroStatus;
                          setKokoroStatus(status);
                        } catch (e) {
                          fail(e);
                          setKokoroStatus({
                            ready: false,
                            loading: false,
                            downloaded: false,
                            message: e instanceof Error ? e.message : 'Kokoro failed to load.',
                          });
                        }
                      }}
                    >
                      <Download size={12} />{' '}
                      {kokoroStatus?.ready ? 'Kokoro ready' : 'Download & initialize'}
                    </button>
                  </div>
                  <p className="voice-engine-notice">
                    Kokoro q8 inference runs locally on CPU after first-use downloads. Initial
                    loading requires internet and uses app-local model cache. System voice remains
                    available as fallback.
                  </p>
                </>
              )}
              <label className="field">
                <span>CPU threads</span>
                <select
                  aria-label="CPU threads"
                  disabled={busy || operation}
                  value={settings.threads}
                  onChange={(e) => void saveSettings({ threads: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                      {n === 4 ? ' · recommended' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Reply length</span>
                <select
                  aria-label="Reply length"
                  disabled={busy || operation}
                  value={settings.responseTokens}
                  onChange={(e) =>
                    void saveSettings({
                      responseTokens: Number(e.target.value) as AssistantSettings['responseTokens'],
                    })
                  }
                >
                  <option value={128}>Brief · 128 tokens</option>
                  <option value={256}>Balanced · 256 tokens</option>
                  <option value={512}>Longer · 512 tokens</option>
                </select>
              </label>
              <label className="field">
                <span>Recent context</span>
                <select
                  aria-label="Recent context"
                  disabled={busy || operation}
                  value={settings.contextTokens}
                  onChange={(e) =>
                    void saveSettings({ contextTokens: Number(e.target.value) as 2048 | 4096 })
                  }
                >
                  <option value={2048}>2048 tokens · lighter</option>
                  <option value={4096}>4096 tokens · more memory</option>
                </select>
              </label>
            </div>
          </details>
          <p className="assistant-privacy">
            <ShieldCheck size={12} />
            Only 127.0.0.1 is contacted for chats. No cloud models or API keys.
          </p>
          {!window.focus365 && (
            <p className="preview-ai-note">
              In this browser preview, runtime checks run on the preview server—not your laptop. Use
              the installed desktop app to connect to your local Ollama.
            </p>
          )}
        </div>
      )}
      <div
        className="assistant-messages"
        aria-label="Chat messages"
        aria-live="polite"
        aria-relevant="additions"
      >
        {voiceMode && (
          <section
            className={`voice-stage ${speaking ? 'speaking' : listening ? 'listening' : ''}`}
            aria-label="Voice conversation"
          >
            <div className="voice-orb" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <strong>
              {transcribing
                ? 'Transcribing locally'
                : speaking
                  ? 'Speaking'
                  : active
                    ? 'Thinking'
                    : voicePaused
                      ? 'Paused'
                      : muted
                        ? 'Microphone muted'
                        : listening
                          ? 'Listening'
                          : 'Voice conversation'}
            </strong>
            <p>
              {interimTranscript ||
                (speaking
                  ? 'You can interrupt at any time.'
                  : 'Talk naturally. Your transcript stays in this conversation.')}
            </p>
            <small className="voice-engine-notice">
              {speechBackend === 'whisper'
                ? 'Whisper.cpp · offline transcription on this computer'
                : 'Browser speech recognition · may use an external service'}
            </small>
            <div className="voice-controls">
              <button
                type="button"
                className={muted ? 'muted' : ''}
                onClick={toggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                title={muted ? 'Unmute microphone' : 'Mute microphone'}
              >
                <Mic size={15} />
              </button>
              <button
                type="button"
                onClick={pauseVoice}
                aria-label={voicePaused ? 'Resume listening' : 'Pause listening'}
                title={voicePaused ? 'Resume listening' : 'Pause listening'}
              >
                {voicePaused ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <label className="voice-rate" title="Speech speed">
                <Volume2 size={14} />
                <input
                  aria-label="Speech speed"
                  type="range"
                  min="0.75"
                  max="1.25"
                  step="0.05"
                  value={speechRate}
                  onChange={(event) => setSpeechRate(Number(event.target.value))}
                />
              </label>
              {availableVoices.length > 0 && (
                <select
                  className="voice-select"
                  aria-label="Speaking voice"
                  value={speechVoice}
                  onChange={(event) => setSpeechVoice(event.target.value)}
                >
                  <option value="">System voice</option>
                  {availableVoices.map((voice) => (
                    <option key={voice.name} value={voice.name}>
                      {voice.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="voice-end"
                onClick={endVoice}
                aria-label="End voice conversation"
                title="End voice conversation"
              >
                <PhoneOff size={15} />
              </button>
            </div>
          </section>
        )}
        <div className="assistant-context-note">
          <ShieldCheck size={12} />
          Your notes stay private unless you attach an excerpt.
        </div>
        {historyLoading && (
          <div className="chat-loading">
            <Loader2 size={18} className="spin" />
            Loading saved conversation…
          </div>
        )}
        {!historyLoading && !messages.length && (
          <div className="chat-empty">
            <div>
              <MessageCircle size={25} />
            </div>
            <h3>A fresh perspective.</h3>
            <p>Break down a goal, think through a note, or ask something you’re curious about.</p>
            {['Help me plan a focused day', 'How can I build a consistent habit?'].map((prompt) => (
              <button
                key={prompt}
                onClick={() => {
                  setText(prompt);
                  input.current?.focus();
                }}
              >
                {prompt}
                <ArrowUpRight size={13} />
              </button>
            ))}
          </div>
        )}
        {messages.map((message) => (
          <article key={message.id} className={`chat-message ${message.role}`}>
            <div className="chat-speaker">
              {message.role === 'assistant' ? <Bot size={15} /> : <User size={14} />}
              <strong>{message.role === 'assistant' ? 'Focus' : 'You'}</strong>
              <span>
                {new Date(message.createdAt).toLocaleTimeString('en-US', {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            </div>
            {message.noteTitle && (
              <details className="chat-attachment">
                <summary>
                  <Paperclip size={12} />
                  {message.noteTitle} · excerpt
                </summary>
                <p>{message.noteContent}</p>
              </details>
            )}
            <div className="chat-message-text">
              {message.content ||
                (message.status === 'streaming' ? (
                  <span className="thinking">
                    <Loader2 size={13} className="spin" />
                    Warming up the local model…
                  </span>
                ) : message.status === 'cancelled' ? (
                  'Reply stopped.'
                ) : message.status === 'interrupted' ? (
                  'This reply was interrupted.'
                ) : (
                  'No reply was generated.'
                ))}
            </div>
            {message.error && <p className="chat-message-error">{message.error}</p>}
            {message.status === 'cancelled' && (
              <span className="chat-message-state">Stopped · partial reply kept</span>
            )}
            {message.status === 'interrupted' && (
              <span className="chat-message-state">Interrupted · send a follow-up to continue</span>
            )}
            {message.role === 'assistant' && message.content && message.status !== 'streaming' && (
              <button
                className="chat-save-note"
                onClick={async () => {
                  const now = Date.now();
                  if (
                    await useApp.getState().run('note.save', {
                      id: crypto.randomUUID(),
                      title: (
                        conversations.find((c) => c.id === message.conversationId)?.title ??
                        'A thought from Focus'
                      ).slice(0, 160),
                      content: message.content,
                      pinned: false,
                      createdAt: now,
                      updatedAt: now,
                      expectedUpdatedAt: null,
                    })
                  )
                    useApp.getState().notify('Reply saved to Notes');
                }}
              >
                <NotebookPen size={12} />
                Save as note
              </button>
            )}
          </article>
        ))}
        <div ref={scroll} />
      </div>
      {active && active.conversationId !== selected && (
        <button className="chat-other-active" onClick={() => void choose(active.conversationId)}>
          <Loader2 size={13} className="spin" />A reply is running in another chat. Open it
          <ArrowUpRight size={13} />
        </button>
      )}
      {error && (
        <div className="assistant-error" role="alert">
          <AlertCircle size={14} />
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label="Dismiss assistant error"
            onClick={() => setError('')}
          >
            <X size={13} />
          </button>
        </div>
      )}
      <form
        className="assistant-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label className="chat-note-select">
          <Paperclip size={13} />
          <select
            aria-label="Attach note to message"
            value={noteId}
            onChange={(e) => setNoteId(e.target.value)}
          >
            <option value="">Attach a note · optional</option>
            {notes.map((note) => (
              <option value={note.id} key={note.id}>
                {note.title}
              </option>
            ))}
          </select>
          {noteId && (
            <button
              type="button"
              className="icon-button"
              aria-label="Remove attached note"
              onClick={() => setNoteId('')}
            >
              <X size={12} />
            </button>
          )}
        </label>
        {noteId && (
          <p className="attachment-hint">
            A snapshot of up to 6,000 characters will be saved in this chat. Long context may be
            shortened for the model.
          </p>
        )}
        <div className="chat-input-wrap">
          <textarea
            ref={input}
            aria-label="Message Focus"
            rows={2}
            maxLength={4000}
            placeholder={ready ? 'What’s on your mind?' : 'Set up your local model to get started…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="button"
            className={`chat-send voice-toggle ${listening ? 'is-listening' : ''}`}
            aria-label={listening ? 'Stop listening' : 'Start voice chat'}
            title={
              listening ? 'Stop listening' : voiceMode ? 'Voice chat enabled' : 'Start voice chat'
            }
            onClick={toggleVoice}
          >
            <Mic size={16} />
          </button>
          {active ? (
            <button
              type="button"
              className="chat-send stop"
              aria-label="Stop reply"
              title="Stop reply"
              onClick={async () => {
                try {
                  await bridge.request('chat.stop');
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              className="chat-send"
              aria-label="Send message"
              title="Send message"
              disabled={!ready || busy || operation || !text.trim()}
            >
              <Send size={16} />
            </button>
          )}
        </div>
        <div className="chat-composer-footer">
          <span>
            {voiceMode ? <Volume2 size={11} /> : <Cpu size={11} />}
            {voiceMode
              ? 'Voice chat · speak, then listen to replies'
              : `CPU-only · ${settings.threads} threads · ${settings.contextTokens} context`}
          </span>
          <span>{text.length}/4000</span>
        </div>
        <p className="chat-disclaimer">
          Local AI can make mistakes. First replies may take longer while the model loads.
        </p>
      </form>
      {deleting && selected && (
        <Modal
          title="Delete this conversation?"
          subtitle="All messages and attached note snapshots in this chat will be permanently removed. Your original notes are kept."
          onClose={() => setDeleting(false)}
        >
          <div className="modal-footer">
            <button className="button" onClick={() => setDeleting(false)}>
              Keep chat
            </button>
            <button
              className="button destructive"
              onClick={async () => {
                try {
                  await bridge.request('chat.delete', { id: selected });
                  await choose(null);
                  await list();
                  setDeleting(false);
                } catch (e) {
                  fail(e);
                  setDeleting(false);
                }
              }}
            >
              Delete conversation
            </button>
          </div>
        </Modal>
      )}
    </aside>
  );
}
