import { createPortal } from 'react-dom';
import { forwardRef, useImperativeHandle, useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2, Download, ChevronDown, X, Check, Loader2 } from 'lucide-react';
import { bridge } from './store';
import {
  defaultVoiceSettings,
  recognitionModels,
  type VoiceSettings,
  type VoiceStatus,
} from '../shared/voice';
export type VoiceHandle = {
  closeSettings: () => void;
  openSettings: () => void;
  read: (id: string, text: string, automatic?: boolean) => void;
  stop: () => void;
};
export function downsample(samples: Float32Array, rate: number): Int16Array {
  const length = Math.floor((samples.length * 16000) / rate),
    out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor((i * rate) / 16000),
      end = Math.max(start + 1, Math.floor(((i + 1) * rate) / 16000));
    let sum = 0;
    for (let j = start; j < end && j < samples.length; j++) sum += samples[j];
    out[i] = Math.round(Math.max(-1, Math.min(1, sum / (end - start))) * 32767);
  }
  return out;
}
function base64(bytes: Uint8Array) {
  let result = '';
  for (let i = 0; i < bytes.length; i += 8192)
    result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
}
export const VoiceControls = forwardRef<
  VoiceHandle,
  {
    micTarget: HTMLDivElement | null;
    open: boolean;
    scope: string | null;
    disabled: boolean;
    onTranscript: (text: string) => boolean;
    onExpand: () => void;
  }
>(({ micTarget, open, scope, disabled, onTranscript, onExpand }, ref) => {
  const [status, setStatus] = useState<VoiceStatus | null>(null),
    [settings, setSettings] = useState<VoiceSettings>(defaultVoiceSettings),
    [expanded, setExpanded] = useState(false),
    [recording, setRecording] = useState(false),
    [processing, setProcessing] = useState(false),
    [speaking, setSpeaking] = useState(''),
    [error, setError] = useState(''),
    [transcript, setTranscript] = useState(''),
    [seconds, setSeconds] = useState(0),
    [settingsSaving, setSettingsSaving] = useState(false);
  const recordingRef = useRef(false),
    cleanup = useRef<((transcribe: boolean) => void) | null>(null),
    audio = useRef<HTMLAudioElement | null>(null),
    audioUrl = useRef(''),
    generation = useRef(0),
    settingsRef = useRef(settings),
    settingsQueue = useRef<Promise<void>>(Promise.resolve()),
    settingsRevision = useRef(0),
    pendingSettings = useRef(0),
    mounted = useRef(true),
    starting = useRef(false),
    owned = useRef(false);
  settingsRef.current = settings;

  const report = (e: unknown) => {
    if (mounted.current) setError(e instanceof Error ? e.message : 'Local voice operation failed.');
  };
  async function refresh() {
    try {
      const value = (await bridge.request('voice.status')) as VoiceStatus;
      if (mounted.current) {
        setStatus(value);
        if (!pendingSettings.current) setSettings(value.settings);
      }
      return value;
    } catch (e) {
      report(e);
      return null;
    }
  }
  function stopPlayback() {
    generation.current++;
    audio.current?.pause();
    audio.current = null;
    if (audioUrl.current) {
      URL.revokeObjectURL(audioUrl.current);
      audioUrl.current = '';
    }
    setSpeaking('');
    if (owned.current) {
      owned.current = false;
      void bridge.request('voice.cancel').catch(report);
    }
  }
  async function read(id: string, text: string, automatic = false) {
    if (automatic && !settingsRef.current.autoRead) return;
    if (recordingRef.current || starting.current) return;
    stopPlayback();
    const ticket = generation.current;
    setError('');
    setSpeaking(id);
    owned.current = true;
    try {
      const result = (await bridge.request('voice.speak', {
        text: text.slice(0, 2000),
        language: settingsRef.current.outputLanguage,
      })) as { wav: string };
      if (ticket !== generation.current || !mounted.current) return;
      owned.current = false;
      const bytes = Uint8Array.from(atob(result.wav), (c) => c.charCodeAt(0));
      audioUrl.current = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      const player = new Audio(audioUrl.current);
      audio.current = player;
      player.onended = () => {
        if (ticket === generation.current) stopPlayback();
      };
      player.onerror = () => {
        if (ticket === generation.current) {
          stopPlayback();
          setError('Audio playback failed. Check your output device.');
        }
      };
      await player.play();
    } catch (e) {
      if (ticket === generation.current) {
        owned.current = false;
        setSpeaking('');
        report(e);
      }
    }
  }
  useImperativeHandle(ref, () => ({
    read: (id, text, automatic) => void read(id, text, automatic),
    stop: () => {
      cleanup.current?.(false);
      starting.current = false;
      stopPlayback();
    },
    closeSettings: () => setExpanded(false),
    openSettings: () => setExpanded(true),
  }));
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
      cleanup.current?.(false);
      audio.current?.pause();
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      if (owned.current) void bridge.request('voice.cancel').catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (open) void refresh();
    else {
      cleanup.current?.(false);
      stopPlayback();
      starting.current = false;
    }
  }, [open]);
  useEffect(() => {
    cleanup.current?.(false);
    stopPlayback();
    setTranscript('');
    starting.current = false;
  }, [scope]);
  useEffect(() => {
    if (!open || !status?.busy) return;
    const timer = setInterval(() => void refresh(), 700);
    return () => clearInterval(timer);
  }, [open, status?.busy]);
  async function save(patch: Partial<VoiceSettings>) {
    const next = { ...settingsRef.current, ...patch },
      revision = ++settingsRevision.current;
    settingsRef.current = next;
    setSettings(next);
    pendingSettings.current++;
    setSettingsSaving(true);
    settingsQueue.current = settingsQueue.current
      .catch(() => {})
      .then(async () => {
        try {
          const value = (await bridge.request('voice.settings', next)) as VoiceSettings;
          if (mounted.current && revision === settingsRevision.current) {
            setSettings(value);
            setStatus((old) => (old ? { ...old, settings: value } : old));
          }
        } catch (error) {
          report(error);
          if (revision === settingsRevision.current) {
            try {
              const saved = (await bridge.request('voice.status')) as VoiceStatus;
              if (mounted.current) setSettings(saved.settings);
            } catch (recoveryError) {
              report(recoveryError);
            }
          }
        } finally {
          pendingSettings.current--;
          if (!pendingSettings.current && mounted.current) setSettingsSaving(false);
        }
      });
    await settingsQueue.current;
  }
  async function record() {
    if (starting.current || recordingRef.current || processing) return;
    starting.current = true;
    setError('');
    setTranscript('');
    stopPlayback();
    let stream: MediaStream | undefined,
      context: AudioContext | undefined,
      source: MediaStreamAudioSourceNode | undefined,
      processor: ScriptProcessorNode | undefined,
      mute: GainNode | undefined;
    try {
      await settingsQueue.current;
      const state = await refresh();
      if (!state?.supported || !state.engineReady)
        throw new Error('Microphone recognition requires the installed Windows application.');
      if (!state.installed.includes(settingsRef.current.model)) {
        onExpand();
        setExpanded(true);
        throw new Error('Download the selected multilingual speech model first.');
      }
      const permission = (await bridge.request('voice.microphone')) as { allowed: boolean };
      if (!permission.allowed)
        throw new Error('Microphone permission was not granted. You can still type.');
      if (!starting.current || !mounted.current) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (!starting.current || !mounted.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      context = new AudioContext();
      await context.resume();
      if (!starting.current || !mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        await context.close();
        return;
      }
      const rate = context.sampleRate,
        chunks: Float32Array[] = [];
      let length = 0;
      source = context.createMediaStreamSource(stream);
      processor = context.createScriptProcessor(4096, 1, 1);
      mute = context.createGain();
      mute.gain.value = 0;
      source.connect(processor);
      processor.connect(mute);
      mute.connect(context.destination);
      const captureScope = scope;
      recordingRef.current = true;
      setRecording(true);
      setSeconds(0);
      starting.current = false;
      const started = Date.now(),
        timer = setInterval(
          () => setSeconds(Math.min(60, Math.floor((Date.now() - started) / 1000))),
          250,
        ),
        limit = setTimeout(() => cleanup.current?.(true), 60000);
      const finish = (transcribe: boolean) => {
        if (!recordingRef.current) return;
        recordingRef.current = false;
        clearInterval(timer);
        clearTimeout(limit);
        processor!.onaudioprocess = null;
        processor?.disconnect();
        source?.disconnect();
        mute?.disconnect();
        stream?.getTracks().forEach((t) => t.stop());
        void context?.close();
        cleanup.current = null;
        setRecording(false);
        if (!transcribe || !mounted.current) return;
        const all = new Float32Array(Math.min(length, rate * 60));
        let offset = 0;
        for (const chunk of chunks) {
          const slice = chunk.subarray(0, all.length - offset);
          all.set(slice, offset);
          offset += slice.length;
          if (offset >= all.length) break;
        }
        const pcm = downsample(all, rate);
        setProcessing(true);
        owned.current = true;
        const ticket = ++generation.current;
        void bridge
          .request('voice.transcribe', {
            pcm: base64(new Uint8Array(pcm.buffer)),
            language: settingsRef.current.inputLanguage,
          })
          .then((value) => {
            if (mounted.current && ticket === generation.current && captureScope === scope) {
              setTranscript((value as { text: string }).text);
              onExpand();
              setExpanded(true);
            }
          })
          .catch((e) => {
            if (ticket === generation.current) report(e);
          })
          .finally(() => {
            if (ticket === generation.current) owned.current = false;
            if (mounted.current) setProcessing(false);
            void refresh();
          });
      };
      cleanup.current = finish;
      processor.onaudioprocess = (e) => {
        if (recordingRef.current) {
          const chunk = e.inputBuffer.getChannelData(0).slice();
          chunks.push(chunk);
          length += chunk.length;
          if (length >= rate * 60) finish(true);
        }
      };
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      processor?.disconnect();
      source?.disconnect();
      mute?.disconnect();
      void context?.close();
      starting.current = false;
      setRecording(false);
      report(e);
    }
  }
  const downloading = status?.busy === 'download',
    voiceBusy = processing || !!status?.busy;
  return (
    <div className="voice-controls">
      <div className="voice-toolbar">
        {micTarget &&
          createPortal(
            <button
              type="button"
              className={`voice-mic ${recording ? 'recording' : ''}`}
              disabled={disabled || (!recording && voiceBusy)}
              onClick={() => (recording ? cleanup.current?.(true) : void record())}
              aria-label={recording ? 'Finish recording' : 'Record voice message'}
              title="Record locally, then review transcript"
            >
              {recording ? <Square size={13} /> : <Mic size={18} />}{' '}
              {recording ? `${seconds}s` : null}
            </button>,
            micTarget,
          )}
        {recording && (
          <button
            type="button"
            aria-label="Discard recording"
            onClick={() => cleanup.current?.(false)}
          >
            <X size={13} />
          </button>
        )}
        {(speaking || processing) && (
          <button
            type="button"
            aria-label={processing ? 'Cancel transcription' : 'Stop speaking'}
            onClick={stopPlayback}
          >
            {processing ? <Loader2 size={13} className="spin" /> : <Square size={13} />}{' '}
            {processing ? 'Cancel transcription' : 'Stop speaking'}
          </button>
        )}
        <button
          type="button"
          className="voice-settings-toggle"
          aria-expanded={expanded}
          onClick={() => {
            if (!expanded) onExpand();
            setExpanded(!expanded);
          }}
        >
          <Volume2 size={13} /> Voice <ChevronDown size={12} />
        </button>
      </div>
      {expanded && (
        <div className="voice-settings">
          <p>
            Private voice · English + اردو. Record up to 60 seconds; review before sending. No
            background listening. Speech output is offline and synthetic, not a natural cloud voice.
          </p>
          {!status?.supported && (
            <p className="voice-warning">
              Microphone input is desktop-only. This preview can demonstrate offline speech output.
            </p>
          )}
          <label>
            Recognition model
            <select
              aria-label="Speech recognition model"
              value={settings.model}
              disabled={voiceBusy || recording}
              onChange={(e) => void save({ model: e.target.value as VoiceSettings['model'] })}
            >
              {Object.entries(recognitionModels).map(([id, m]) => (
                <option key={id} value={id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <p>
            Base is lighter but Urdu recognition can be inaccurate. Small usually improves
            recognition but uses more CPU/time. Select a language for more predictable results;
            mixed speech may need correction.
          </p>
          {status?.installed.includes(settings.model) ? (
            <span className="voice-ready">
              <Check size={12} /> Recognition model ready offline
            </span>
          ) : (
            <button
              type="button"
              disabled={voiceBusy || !status?.supported || recording}
              onClick={async () => {
                try {
                  await bridge.request('voice.download', { model: settings.model });
                  await refresh();
                } catch (e) {
                  report(e);
                }
              }}
            >
              <Download size={13} /> Download speech model
            </button>
          )}
          {downloading && (
            <div role="status">
              <progress value={status.completed} max={status.total || undefined} />
              <span>{(status.completed / 1048576).toFixed(1)} MiB downloaded</span>
              <button
                type="button"
                onClick={() => void bridge.request('voice.cancel').then(refresh).catch(report)}
              >
                Cancel speech download
              </button>
            </div>
          )}
          {status?.error && (
            <p role="alert" className="voice-warning">
              {status.error}
            </p>
          )}
          <div className="voice-language-grid">
            <label>
              Input language
              <select
                aria-label="Voice input language"
                disabled={voiceBusy || recording}
                value={settings.inputLanguage}
                onChange={(e) =>
                  void save({ inputLanguage: e.target.value as VoiceSettings['inputLanguage'] })
                }
              >
                <option value="auto">Detect Urdu / English</option>
                <option value="ur">Urdu · اردو</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>
              Reading voice
              <select
                aria-label="Reading voice language"
                disabled={voiceBusy || recording}
                value={settings.outputLanguage}
                onChange={(e) =>
                  void save({ outputLanguage: e.target.value as VoiceSettings['outputLanguage'] })
                }
              >
                <option value="auto">Switch by written script</option>
                <option value="ur">Urdu · اردو</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          <p role="status">
            {settingsSaving ? 'Saving voice preferences…' : 'Voice preferences saved locally'}
          </p>
          <label className="voice-autoread">
            <input
              type="checkbox"
              checked={settings.autoRead}
              disabled={voiceBusy}
              onChange={(e) => void save({ autoRead: e.target.checked })}
            />{' '}
            Read new replies aloud while this panel is open
          </label>
          <p>
            Reads up to 2,000 characters; code blocks are skipped. Roman Urdu is not reliably
            pronounced. Text chat still works without voice setup.
          </p>
          {transcript && (
            <div className="voice-transcript">
              <label>
                Review your transcript
                <textarea
                  dir="auto"
                  aria-label="Review voice transcript"
                  maxLength={4000}
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                />
              </label>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    onTranscript(transcript);
                    setTranscript('');
                  }}
                >
                  <Check size={13} /> Use transcript
                </button>
                <button type="button" onClick={() => setTranscript('')}>
                  Discard transcript
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && (
        <div className="voice-warning" role="alert">
          {error}
          <button type="button" aria-label="Dismiss voice error" onClick={() => setError('')}>
            <X size={12} />
          </button>
        </div>
      )}
    </div>
  );
});
VoiceControls.displayName = 'VoiceControls';
