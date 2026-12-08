import { create } from 'zustand';
import type { Bridge, Command, State } from '../shared/domain';
declare global {
  interface Window {
    focus365?: Bridge;
  }
}
export const bridge: Bridge = window.focus365 ?? {
  request: async (command, input = {}) => {
    const response = await fetch('/api/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, input }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not reach your local data');
    return data.result;
  },
  subscribe: () => () => {},
  subscribeVoice: () => () => {},
  subscribeKokoro: () => () => {},
  subscribeChat: (cb) => {
    const events = new EventSource('/api/chat-events');
    events.onmessage = (event) => {
      try {
        cb(JSON.parse(event.data));
      } catch (error) {
        console.error('Invalid assistant update', error);
      }
    };
    return () => events.close();
  },
};
type UIState = {
  data: State | null;
  error: string | null;
  message: string | null;
  busy: boolean;
  refresh: () => Promise<void>;
  run: (command: Command, input?: unknown) => Promise<boolean>;
  notify: (message: string) => void;
  clear: () => void;
};
let pending = 0;
export const useApp = create<UIState>((set, get) => ({
  data: null,
  error: null,
  message: null,
  busy: false,
  refresh: async () => {
    try {
      const data = (await bridge.request('state')) as State;
      set({ data });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Unable to load data' });
    }
  },
  run: async (command, input = {}) => {
    pending++;
    set({ busy: true, error: null });
    try {
      const result = await bridge.request(command, input);
      if (result && typeof result === 'object' && 'message' in result)
        set({ message: String(result.message) });
      await get().refresh();
      return true;
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Operation failed' });
      return false;
    } finally {
      pending--;
      set({ busy: pending > 0 });
    }
  },
  notify: (message) => set({ message }),
  clear: () => set({ error: null, message: null }),
}));
