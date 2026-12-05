import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared/domain';
const bridge: Bridge = {
  request: (command, input = {}) => ipcRenderer.invoke('focus:request', command, input),
  subscribe: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('focus:changed', listener);
    return () => ipcRenderer.removeListener('focus:changed', listener);
  },
};
contextBridge.exposeInMainWorld('focus365', bridge);
