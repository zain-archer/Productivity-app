import { it, expect, vi, afterEach } from 'vitest';
import {
  VoiceSession,
  SpeechGate,
  type SessionActions,
  type VoicePhase,
  assertActive,
} from '../src/renderer/voice-session';
function fixture() {
  const phases: VoicePhase[] = [];
  const actions: SessionActions = {
    listen: vi.fn().mockResolvedValueOnce('pcm').mockResolvedValue(null),
    transcribe: vi.fn().mockResolvedValue(' hello '),
    reply: vi.fn().mockResolvedValue({ id: 'reply', content: 'Hello back' }),
    speak: vi.fn().mockResolvedValue(undefined),
    changed: (state) => phases.push(state.phase),
    release: vi.fn(),
  };
  return { actions, phases };
}
afterEach(() => vi.useRealTimers());
it('runs half-duplex listen/recognize/reply/speak then listens again; silence ends and releases', async () => {
  const { actions, phases } = fixture();
  const session = new VoiceSession(actions);
  await session.run();
  await session.run();
  expect(phases).toEqual([
    'listening',
    'transcribing',
    'thinking',
    'speaking',
    'listening',
    'ended',
  ]);
  expect(actions.reply).toHaveBeenCalledWith('hello', expect.any(AbortSignal));
  expect(actions.speak).toHaveBeenCalledOnce();
  expect(actions.release).toHaveBeenCalledOnce();
});
for (const phase of ['listen', 'transcribe', 'reply', 'speak'] as const)
  it(`stop during ${phase} rejects late results and never restarts listening`, async () => {
    const { actions, phases } = fixture();
    let finish!: (value: never) => void;
    actions[phase] = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const session = new VoiceSession(actions);
    const running = session.run();
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    session.stop();
    finish(
      (phase === 'reply'
        ? { id: 'r', content: 'late' }
        : phase === 'speak'
          ? undefined
          : 'late') as never,
    );
    await running;
    expect(phases.at(-1)).toBe('ended');
    expect(actions.listen).toHaveBeenCalledOnce();
    expect(actions.release).toHaveBeenCalledOnce();
    if (phase !== 'speak') expect(actions.speak).not.toHaveBeenCalled();
    if (phase === 'listen' || phase === 'transcribe') expect(actions.reply).not.toHaveBeenCalled();
  });
it('recognition errors stop rather than sending or restarting', async () => {
  const { actions, phases } = fixture();
  actions.transcribe = vi.fn().mockRejectedValue(new Error('engine failed'));
  await new VoiceSession(actions).run();
  expect(phases.at(-1)).toBe('error');
  expect(actions.reply).not.toHaveBeenCalled();
  expect(actions.release).toHaveBeenCalledOnce();
});
it('empty recognition does not send a message', async () => {
  const { actions } = fixture();
  actions.transcribe = vi.fn().mockResolvedValue(' ');
  await new VoiceSession(actions).run();
  expect(actions.reply).not.toHaveBeenCalled();
  expect(actions.release).toHaveBeenCalledOnce();
});
it('five-minute deadline aborts an active listening turn', async () => {
  vi.useFakeTimers();
  const { actions, phases } = fixture();
  actions.listen = (signal) =>
    new Promise((_, reject) =>
      signal.addEventListener(
        'abort',
        () => {
          try {
            assertActive(signal);
          } catch (error) {
            reject(error);
          }
        },
        { once: true },
      ),
    );
  const running = new VoiceSession(actions).run();
  await vi.advanceTimersByTimeAsync(300001);
  await running;
  expect(phases.at(-1)).toBe('ended');
  expect(actions.reply).not.toHaveBeenCalled();
  expect(actions.release).toHaveBeenCalledOnce();
});
it('energy gate waits for sustained speech and pause, limits turns and ends empty silence', () => {
  const gate = new SpeechGate();
  expect(gate.feed(0, 1000, 50)).toBe('continue');
  expect(gate.feed(0.1, 1100, 200)).toBe('continue');
  expect(gate.feed(0, 2400, 50)).toBe('continue');
  expect(gate.feed(0, 2500, 50)).toBe('send');
  expect(new SpeechGate().feed(0, 20000, 50)).toBe('empty');
  expect(new SpeechGate().feed(0.1, 30000, 200)).toBe('send');
});
