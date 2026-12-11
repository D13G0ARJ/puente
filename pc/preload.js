'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invocar = (canal) => (...a) => ipcRenderer.invoke(canal, ...a);

contextBridge.exposeInMainWorld('puente', {
  status: invocar('status'),
  instalarHooks: invocar('instalarHooks'),
  quitarHooks: invocar('quitarHooks'),
  setModo: invocar('setModo'),
  setUmbral: invocar('setUmbral'),
  copy: invocar('copy'),
  revoke: invocar('revoke'),
  cancelPair: invocar('cancelPair'),
  closePair: invocar('closePair'),
  abrirAjustes: invocar('abrirAjustes'),
  setAutostart: invocar('setAutostart'),
  setName: invocar('setName'),
  onStatus: (fn) => ipcRenderer.on('status', (_e, s) => fn(s)),
  onPaired: (fn) => ipcRenderer.on('paired', () => fn()),
});
