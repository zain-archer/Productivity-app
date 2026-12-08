import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared/domain';
const bridge: Bridge = {
  request: (command, input = {}) => ipcRenderer.invoke('focus:request', command, input),
  subscribeChat: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: import('../shared/assistant').ChatEvent,
    ) => cb(value);
    ipcRenderer.on('focus:chat', listener);
    return () => ipcRenderer.removeListener('focus:chat', listener);
  },
  subscribeVoice: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: import('../shared/assistant').WhisperEngineProgress,
    ) => cb(value);
    ipcRenderer.on('focus:voice', listener);
    return () => ipcRenderer.removeListener('focus:voice', listener);
  },
  subscribeKokoro: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: import('../shared/assistant').KokoroEngineStatus,
    ) => cb(value);
    ipcRenderer.on('focus:kokoro', listener);
    return () => ipcRenderer.removeListener('focus:kokoro', listener);
  },
  subscribe: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('focus:changed', listener);
    return () => ipcRenderer.removeListener('focus:changed', listener);
  },
};
contextBridge.exposeInMainWorld('focus365', bridge);
