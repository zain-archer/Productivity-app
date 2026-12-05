import { useEffect, useRef, useState } from 'react';
import { AudioLines, Mic, Square, Loader2, X, ShieldCheck, Volume2 } from 'lucide-react';
import { Modal } from './components';
import { bridge } from './store';
import type { VoiceStatus } from '../shared/voice';
import { VoiceSession, assertActive, type SessionState, type VoiceReply } from './voice-session';
import { listenTurn, playVoice } from './session-audio';
const labels = {
  idle: 'Talk to Focus',
  listening: 'Listening…',
  transcribing: 'Recognizing your words…',
  thinking: 'Focus is thinking…',
  speaking: 'Focus is speaking…',
  ended: 'Voice conversation ended',
  error: 'Voice conversation paused',
};
export function VoiceConversation({
  onClose,
  onSettings,
  onTurn,
}: {
  onClose: () => void;
  onSettings: () => void;
  onTurn: (text: string, signal: AbortSignal) => Promise<VoiceReply>;
}) {
  const [state, setState] = useState<SessionState>({
      phase: 'idle',
      heard: '',
      answer: '',
      error: '',
    }),
    [starting, setStarting] = useState(false),
    [level, setLevel] = useState(0),
    [elapsed, setElapsed] = useState(0),
    [ready, setReady] = useState<VoiceStatus | null>(null),
    [setupError, setSetupError] = useState('');
  const session = useRef<VoiceSession | null>(null),
    preparing = useRef<AbortController | null>(null),
    finishTurn = useRef<(() => void) | null>(null),
    mounted = useRef(true),
    turn = useRef(onTurn),
    release = useRef<() => void>(() => {}),
    owns = useRef(false),
    running = useRef(false),
    startedAt = useRef(0);
  turn.current = onTurn;
  function end() {
    preparing.current?.abort();
    session.current?.stop();
    release.current();
    setStarting(false);
  }
  useEffect(() => {
    mounted.current = true;
    void bridge
      .request('voice.status')
      .then((value) => {
        if (mounted.current) setReady(value as VoiceStatus);
      })
      .catch((error) => {
        if (mounted.current)
          setSetupError(error instanceof Error ? error.message : 'Voice setup unavailable.');
      });
    const hidden = () => {
      if (document.hidden) end();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      mounted.current = false;
      preparing.current?.abort();
      session.current?.stop();
      release.current();
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
  useEffect(() => {
    const timer = setInterval(() => {
      if (running.current && mounted.current)
        setElapsed(Math.min(300, Math.floor((Date.now() - startedAt.current) / 1000)));
    }, 250);
    return () => clearInterval(timer);
  }, []);
  async function start() {
    if (running.current || starting || preparing.current) return;
    setStarting(true);
    setSetupError('');
    const controller = new AbortController();
    preparing.current = controller;
    let stream: MediaStream | undefined, context: AudioContext | undefined;
    const clean = () => {
      if (owns.current) {
        owns.current = false;
        void bridge.request('voice.cancel').catch(() => {});
      }
      stream?.getTracks().forEach((track) => track.stop());
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      finishTurn.current = null;
    };
    release.current = clean;
    try {
      const current = (await bridge.request('voice.status')) as VoiceStatus;
      assertActive(controller.signal);
      setReady(current);
      if (!current.supported || !current.engineReady)
        throw new Error('Voice conversations require the installed Windows desktop app.');
      if (!current.installed.includes(current.settings.model))
        throw new Error('Download a multilingual speech model in Voice settings first.');
      if (current.busy) throw new Error('Finish or cancel the existing voice operation first.');
      const permission = (await bridge.request('voice.microphone', { mode: 'conversation' })) as {
        allowed: boolean;
      };
      assertActive(controller.signal);
      if (!permission.allowed) throw new Error('Microphone permission was not granted.');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      assertActive(controller.signal);
      stream.getAudioTracks().forEach((track) => (track.enabled = false));
      context = new AudioContext();
      await context.resume();
      assertActive(controller.signal);
      const localStream = stream,
        localContext = context;
      startedAt.current = Date.now();
      setElapsed(0);
      running.current = true;
      setStarting(false);
      const voiceRequest = async (
        command: 'voice.transcribe' | 'voice.speak',
        input: unknown,
        signal: AbortSignal,
      ) => {
        assertActive(signal);
        owns.current = true;
        const cancel = () => {
          if (owns.current) {
            owns.current = false;
            void bridge.request('voice.cancel').catch(() => {});
          }
        };
        signal.addEventListener('abort', cancel, { once: true });
        try {
          const result = await bridge.request(command, input);
          assertActive(signal);
          return result;
        } finally {
          owns.current = false;
          signal.removeEventListener('abort', cancel);
        }
      };
      const engine = new VoiceSession({
        listen: (signal) =>
          listenTurn(
            localStream,
            localContext,
            signal,
            (value) => {
              if (mounted.current) setLevel(value);
            },
            (finish) => {
              finishTurn.current = finish;
            },
          ),
        transcribe: async (pcm, signal) =>
          (
            (await voiceRequest(
              'voice.transcribe',
              { pcm, language: current.settings.inputLanguage },
              signal,
            )) as { text: string }
          ).text,
        reply: (text, signal) => turn.current(text, signal),
        speak: async (reply, signal) => {
          const result = (await voiceRequest(
            'voice.speak',
            { text: reply.content.slice(0, 2000), language: current.settings.outputLanguage },
            signal,
          )) as { wav: string };
          await playVoice(result.wav, signal);
        },
        changed: (next) => {
          if (mounted.current) setState(next);
        },
        release: () => {
          clean();
          running.current = false;
        },
      });
      session.current = engine;
      const stop = () => engine.stop();
      controller.signal.addEventListener('abort', stop, { once: true });
      try {
        await engine.run();
      } finally {
        controller.signal.removeEventListener('abort', stop);
      }
    } catch (error) {
      clean();
      running.current = false;
      if (mounted.current && !controller.signal.aborted)
        setSetupError(
          error instanceof Error ? error.message : 'Voice conversation could not start.',
        );
    } finally {
      if (preparing.current === controller) preparing.current = null;
      if (mounted.current) setStarting(false);
    }
  }
  const active =
      starting || ['listening', 'transcribing', 'thinking', 'speaking'].includes(state.phase),
    needsSetup =
      !ready?.supported || !ready.engineReady || !ready.installed.includes(ready.settings.model);
  return (
    <Modal
      title="Voice conversation"
      subtitle="Local AI · English + اردو"
      onClose={() => {
        end();
        onClose();
      }}
    >
      <div className={`voice-conversation phase-${state.phase}`}>
        <div
          className="voice-orb"
          style={{ '--voice-level': level } as React.CSSProperties}
          aria-hidden="true"
        >
          {state.phase === 'listening' ? (
            <Mic size={35} />
          ) : ['transcribing', 'thinking'].includes(state.phase) || starting ? (
            <Loader2 size={35} className="spin" />
          ) : state.phase === 'speaking' ? (
            <Volume2 size={35} />
          ) : (
            <AudioLines size={38} />
          )}
        </div>
        <h3 role="status">{starting ? 'Preparing microphone…' : labels[state.phase]}</h3>
        {active ? (
          <>
            <p>
              {state.phase === 'listening'
                ? 'Speak naturally. A short pause sends your turn.'
                : 'Microphone muted while Focus processes or speaks. No simultaneous listening.'}
            </p>
            <span className="voice-session-clock">
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')} / 5:00 · local
              turn-by-turn voice
            </span>
          </>
        ) : (
          <p>
            Start a voice conversation. Your spoken turns will be{' '}
            <strong>sent automatically to local AI and saved in this chat</strong>. Dictation using
            the small microphone still requires you to press Send.
          </p>
        )}
        {!active && (
          <p className="voice-conversation-limits">
            Local processing has pauses and synthetic speech—not real-time GPT voice. Up to 30
            seconds per turn, five minutes per session. Silence ends a session. Notes and your typed
            draft are not attached or sent.
          </p>
        )}
        {state.heard && (
          <div className="voice-turn-preview">
            <span>You said</span>
            <p dir="auto">{state.heard}</p>
          </div>
        )}
        {state.answer && (
          <div className="voice-turn-preview">
            <span>Focus</span>
            <p dir="auto">
              {state.answer.slice(0, 700)}
              {state.answer.length > 700 ? '…' : ''}
            </p>
          </div>
        )}
        {(setupError || state.error) && (
          <p className="voice-conversation-error" role="alert">
            {setupError || state.error}
          </p>
        )}
        <div className="voice-conversation-actions">
          {active ? (
            <>
              <button
                type="button"
                className="button"
                disabled={state.phase !== 'listening'}
                onClick={() => finishTurn.current?.()}
              >
                <Square size={14} /> Send voice turn now
              </button>
              <button
                type="button"
                className="button destructive"
                onClick={() => {
                  end();
                  setState((old) => ({ ...old, phase: 'ended' }));
                }}
              >
                <X size={15} /> End voice conversation
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="button voice-start"
                disabled={!ready || needsSetup}
                onClick={() => void start()}
              >
                <AudioLines size={17} /> Start voice conversation
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  end();
                  onClose();
                }}
              >
                Back to chat
              </button>
            </>
          )}
        </div>
        {!active && (
          <button
            type="button"
            className="voice-open-settings"
            onClick={() => {
              end();
              onSettings();
            }}
          >
            Voice settings / download speech model
          </button>
        )}
        <p className="voice-session-privacy">
          <ShieldCheck size={12} /> No cloud speech. Microphone is released on End, close, tab
          hiding or error. Review saved turns in chat. Playback reads up to 2,000 characters.
        </p>
      </div>
    </Modal>
  );
}
