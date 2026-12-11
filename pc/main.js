'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell } = require('electron');
const path = require('path');
const os = require('os');
const Store = require('./src/store');
const { Sesiones } = require('./src/sesiones');
const { PuenteServer, PORT } = require('./src/server');
const hooks = require('./src/hooks');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId('io.github.d13g0arj.puente');

const ASSETS = path.join(__dirname, 'assets');
const HOOK_ORIGEN = path.join(__dirname, 'hook', 'puente-hook.cjs').replace('app.asar', 'app.asar.unpacked');
const startHidden = process.argv.includes('--hidden');

let store, sesiones, server, tray, win = null, pairWin = null, quitting = false, hookInfo = null, errorFatal = null;

function prettyName() {
  const h = os.hostname();
  return h.charAt(0).toUpperCase() + h.slice(1).toLowerCase();
}

function createWindow() {
  if (win) { win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 900, height: 620, minWidth: 780, minHeight: 540,
    show: false, backgroundColor: '#0D0E12', title: 'Puente',
    icon: path.join(ASSETS, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0D0E12', symbolColor: '#9A9CA8', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; });
}

function showPairWindow(req) {
  if (pairWin && !pairWin.isDestroyed()) pairWin.destroy();
  const d = screen.getPrimaryDisplay().workArea;
  const w = 720, h = 420;
  // Variable local: la ventana anterior se cierra después y no debe tocar a esta.
  const ventana = new BrowserWindow({
    width: w, height: h, x: Math.round(d.x + (d.width - w) / 2), y: Math.round(d.y + (d.height - h) / 2),
    frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true },
  });
  pairWin = ventana;
  ventana.setAlwaysOnTop(true, 'screen-saver');
  ventana.loadFile(path.join(__dirname, 'renderer', 'pair.html'), { query: { id: req.id, code: req.code, device: req.device, expires: String(req.expires) } });
  ventana.once('ready-to-show', () => { if (!ventana.isDestroyed()) ventana.showInactive(); });
  ventana.on('closed', () => { if (pairWin === ventana) pairWin = null; });
}

const MODOS = { auto: 'Cuando no estoy en el PC', siempre: 'Siempre', nunca: 'Nunca' };

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(ASSETS, 'tray.png')));
  tray.setToolTip('Puente');
  tray.on('click', createWindow);
  updateTray();
}
function updateTray() {
  if (!tray || !server) return;
  const s = server.status();
  const tel = s.phones.length ? `Teléfono: ${s.phones.join(', ')}` : (s.servicio ? 'Teléfono en segundo plano' : 'Ningún teléfono conectado');
  tray.setToolTip(`Puente — ${tel}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Puente', enabled: false },
    { label: tel, enabled: false },
    { label: `${s.sesiones} pestaña${s.sesiones === 1 ? '' : 's'} de Claude abiertas`, enabled: false },
    { type: 'separator' },
    { label: 'Permisos al teléfono', submenu: Object.entries(MODOS).map(([k, label]) => ({ label, type: 'radio', checked: s.modo === k, click: () => server.setModo(k) })) },
    { label: 'Escribir en VS Code lo que mande el teléfono', type: 'checkbox', checked: s.despertar !== false, click: (i) => server.setDespertar(i.checked) },
    { type: 'separator' },
    { label: 'Abrir Puente', click: createWindow },
    { label: 'Salir', click: () => { quitting = true; app.quit(); } },
  ]));
}

function send(channel, data) {
  for (const w of [win, pairWin]) if (w && !w.isDestroyed()) w.webContents.send(channel, data);
}

function estadoCompleto() {
  return { ...server.status(), hooks: hooks.estado(), hookRuta: hookInfo?.ruta, version: app.getVersion(), autostart: !!store.setting('autostart'), fatal: errorFatal };
}

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  if (store.setting('autostart') === undefined) {
    store.setting('autostart', true);
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }
  hookInfo = hooks.prepararHook(app.getPath('userData'), HOOK_ORIGEN);
  // Hooks puestos por una versión anterior (tiempos o ajustes viejos): se ponen al día solos.
  try { if (hooks.anticuados(hookInfo.ruta)) hooks.instalar(hookInfo.ruta); } catch (e) { console.error('hooks', e); }

  sesiones = new Sesiones();
  sesiones.start();
  server = new PuenteServer(store, sesiones, { name: store.setting('name') || prettyName(), secreto: hookInfo.secreto, version: app.getVersion(), abrirUrl: (u) => shell.openExternal(u) });
  server.on('status', () => { send('status', estadoCompleto()); updateTray(); });
  server.on('pair-request', (req) => showPairWindow(req));
  server.on('paired', () => { if (pairWin) pairWin.webContents.send('paired'); });
  server.on('error', (e) => {
    console.error(e);
    if (e.code === 'EADDRINUSE') { errorFatal = `El puerto ${PORT} está ocupado. ¿Hay otra copia de Puente abierta?`; send('status', estadoCompleto()); }
  });
  server.start();

  ipcMain.handle('status', () => estadoCompleto());
  ipcMain.handle('instalarHooks', () => { try { return hooks.instalar(hookInfo.ruta); } catch (e) { return { error: e.message }; } finally { send('status', estadoCompleto()); } });
  ipcMain.handle('quitarHooks', () => { try { return hooks.desinstalar(); } catch (e) { return { error: e.message }; } finally { send('status', estadoCompleto()); } });
  ipcMain.handle('setModo', (_e, m) => server.setModo(String(m)));
  ipcMain.handle('setUmbral', (_e, n) => server.setUmbral(n));
  ipcMain.handle('copy', (_e, text) => require('electron').clipboard.writeText(String(text)));
  ipcMain.handle('revoke', (_e, id) => server.revoke(id));
  ipcMain.handle('cancelPair', (_e, id) => { server.cancelPairing(id); if (pairWin) pairWin.close(); });
  ipcMain.handle('closePair', () => { if (pairWin) pairWin.close(); });
  ipcMain.handle('abrirAjustes', () => shell.showItemInFolder(hooks.AJUSTES));
  ipcMain.handle('setAutostart', (_e, on) => {
    store.setting('autostart', !!on);
    app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] });
    return !!on;
  });
  ipcMain.handle('setName', (_e, name) => {
    name = String(name || '').trim().slice(0, 32) || prettyName();
    store.setting('name', name);
    server.name = name;
    server.changed();
    return name;
  });

  buildTray();
  if (!startHidden) createWindow();
});

app.on('second-instance', createWindow);
app.on('before-quit', () => { quitting = true; if (server) server.stop(); if (sesiones) sesiones.stop(); });
app.on('window-all-closed', () => { /* sigue en la bandeja */ });
