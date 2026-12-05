export type VoicePhase =
  'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'ended' | 'error';
export type VoiceReply = { id: string; content: string };
export type SessionState = { phase: VoicePhase; heard: string; answer: string; error: string };
export type SessionActions = {
  listen: (signal: AbortSignal) => Promise<string | null>;
  transcribe: (pcm: string, signal: AbortSignal) => Promise<string>;
  reply: (text: string, signal: AbortSignal) => Promise<VoiceReply>;
  speak: (reply: VoiceReply, signal: AbortSignal) => Promise<void>;
  changed: (state: SessionState) => void;
  release: () => void;
};
export const aborted = () => new DOMException('Voice conversation ended', 'AbortError');
export function assertActive(signal: AbortSignal) {
  if (signal.aborted) throw aborted();
}
/** Explicitly started, bounded, half-duplex session. No background or automatic restart. */
export class VoiceSession {
  private controller = new AbortController();
  private started = false;
  private state: SessionState = { phase: 'idle', heard: '', answer: '', error: '' };
  constructor(
    private actions: SessionActions,
    private limitMs = 5 * 60000,
  ) {}
  stop() {
    this.controller.abort();
  }
  async run() {
    if (this.started) return;
    this.started = true;
    const signal = this.controller.signal;
    const timer = setTimeout(() => this.stop(), this.limitMs);
    const update = (patch: Partial<SessionState>) => {
      this.state = { ...this.state, ...patch };
      this.actions.changed(this.state);
    };
    try {
      while (!signal.aborted) {
        update({ phase: 'listening' });
        const pcm = await this.actions.listen(signal);
        assertActive(signal);
        if (!pcm) {
          update({ phase: 'ended', error: 'No speech detected. Start again when you are ready.' });
          return;
        }
        update({ phase: 'transcribing' });
        const text = (await this.actions.transcribe(pcm, signal)).trim();
        assertActive(signal);
        if (!text)
          throw new Error('No words recognized. Try choosing Urdu or English in Voice settings.');
        update({ phase: 'thinking', heard: text, answer: '' });
        const reply = await this.actions.reply(text, signal);
        assertActive(signal);
        update({ phase: 'speaking', answer: reply.content });
        await this.actions.speak(reply, signal);
        assertActive(signal);
      }
    } catch (error) {
      if (!signal.aborted)
        update({
          phase: 'error',
          error: error instanceof Error ? error.message : 'Voice conversation failed.',
        });
    } finally {
      clearTimeout(timer);
      this.actions.release();
      if (signal.aborted) update({ phase: 'ended' });
    }
  }
}
/** Small deterministic energy gate: sustained voice then a natural pause. Not a neural VAD. */
export class SpeechGate {
  private voicedMs = 0;
  private lastVoice = 0;
  private heard = false;
  constructor(
    private silenceMs = 1400,
    private noSpeechMs = 20000,
    private maxMs = 30000,
  ) {}
  feed(rms: number, elapsedMs: number, frameMs: number): 'continue' | 'send' | 'empty' {
    if (rms >= 0.012) {
      this.voicedMs += frameMs;
      this.lastVoice = elapsedMs;
      if (this.voicedMs >= 180) this.heard = true;
    }
    if (this.heard && (elapsedMs - this.lastVoice >= this.silenceMs || elapsedMs >= this.maxMs))
      return 'send';
    if (!this.heard && elapsedMs >= this.noSpeechMs) return 'empty';
    return 'continue';
  }
}
