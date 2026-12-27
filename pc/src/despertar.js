'use strict';
// Escribir en VS Code lo que mandas desde el teléfono, como si lo teclearas allí. Es la única vía que Claude
// reconoce como tuya: lo que llega por un hook lo trata como texto reenviado (sin tu autoridad), y una pestaña quieta no escucha a nadie.
//   1. trae al frente la ventana de VS Code de ese proyecto,
//   2. abre vscode://anthropic.claude-code/open?session=<id>, que pone esa pestaña delante,
//   3. comprueba que el título de la ventana es el de esa pestaña,
//   4. teclea el mensaje (Unicode, sin tocar el portapapeles) y pulsa Enter.
// Si algo no cuadra, no escribe nada.

const path = require('path');
const { spawn } = require('child_process');

let w = null;
try {
  const koffi = require('koffi');
  const u = koffi.load('user32.dll');
  const k = koffi.load('kernel32.dll');
  const KEYBDINPUT = koffi.struct('PUENTE_KEYBDINPUT', { wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
  const INPUT = koffi.struct('PUENTE_INPUT', { type: 'uint32', ki: KEYBDINPUT, pad: koffi.array('uint8', 8) });
  w = {
    koffi,
    FindWindowExW: u.func('void* __stdcall FindWindowExW(void* p, void* after, str16 cls, str16 title)'),
    GetWindowTextW: u.func('int __stdcall GetWindowTextW(void* h, _Out_ uint16_t* buf, int n)'),
    IsWindowVisible: u.func('int __stdcall IsWindowVisible(void* h)'),
    IsIconic: u.func('int __stdcall IsIconic(void* h)'),
    IsWindow: u.func('int __stdcall IsWindow(void* h)'),
    ShowWindow: u.func('int __stdcall ShowWindow(void* h, int cmd)'),
    BringWindowToTop: u.func('int __stdcall BringWindowToTop(void* h)'),
    SetForegroundWindow: u.func('int __stdcall SetForegroundWindow(void* h)'),
    GetForegroundWindow: u.func('void* __stdcall GetForegroundWindow()'),
    GetWindowThreadProcessId: u.func('uint32 __stdcall GetWindowThreadProcessId(void* h, void* pid)'),
    AttachThreadInput: u.func('int __stdcall AttachThreadInput(uint32 a, uint32 b, int attach)'),
    GetCurrentThreadId: k.func('uint32 __stdcall GetCurrentThreadId()'),
    SendInput: u.func('uint32 __stdcall SendInput(uint32 n, PUENTE_INPUT* inputs, int size)'),
    tamINPUT: koffi.sizeof(INPUT),
  };
} catch (e) {
  console.error('despertar: sin koffi', e.message);
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = (h) => (h ? String(w.koffi.address(h)) : '0');

function titulo(h) {
  const buf = new Uint16Array(512);
  const n = w.GetWindowTextW(h, buf, 512);
  return Buffer.from(buf.buffer).toString('utf16le', 0, n * 2);
}

function ventanasVSCode() {
  const out = [];
  let h = null;
  while ((h = w.FindWindowExW(null, h, 'Chrome_WidgetWin_1', null))) {
    if (!w.IsWindowVisible(h)) continue;
    const t = titulo(h);
    if (/ - Visual Studio Code( - Insiders)?$/.test(t)) out.push({ h, t });
  }
  return out;
}

// Partes del título: "<pestaña> - <carpeta> - Visual Studio Code" (la pestaña puede ir recortada con "…").
function partes(t) {
  const p = t.replace(/ - Visual Studio Code( - Insiders)?$/, '').split(' - ');
  return { pestana: p.length > 1 ? p.slice(0, -1).join(' - ') : p[0], carpeta: p.length > 1 ? p[p.length - 1] : '' };
}

// ¿El título de la pestaña activa corresponde a esta sesión?
function esLaPestana(t, nombre) {
  if (!nombre) return false;
  let pes = partes(t).pestana.replace(/^● /, '').trim();
  const recortada = pes.endsWith('…');
  pes = pes.replace(/…$/, '').trim().toLowerCase();
  const n = nombre.trim().toLowerCase();
  if (!pes) return false;
  return recortada ? n.startsWith(pes) : n === pes || n.startsWith(pes);
}

function buscarVentana(cwd, nombre) {
  const todas = ventanasVSCode();
  if (!todas.length) return { error: 'VS Code no está abierto' };
  // La carpeta del título es la raíz del workspace: puede ser cwd o una carpeta padre.
  const nombres = [];
  for (let d = cwd; d && path.dirname(d) !== d; d = path.dirname(d)) nombres.push(path.basename(d).toLowerCase());
  for (const n of nombres) {
    const c = todas.filter((v) => partes(v.t).carpeta.toLowerCase() === n);
    if (c.length === 1) return { v: c[0] };
    if (c.length > 1) return { error: 'Hay varias ventanas de VS Code de ese proyecto' };
  }
  if (todas.length === 1) return { v: todas[0] };
  // Ventana sin carpeta abierta: vale si esa pestaña es la que tiene delante.
  const porPestana = todas.filter((v) => esLaPestana(v.t, nombre));
  if (porPestana.length === 1) return { v: porPestana[0] };
  return { error: 'No encontré la ventana de VS Code de ese proyecto' };
}

function alFrente(h) {
  if (w.IsIconic(h)) w.ShowWindow(h, 9); // SW_RESTORE
  const fg = w.GetForegroundWindow();
  const yo = w.GetCurrentThreadId();
  const suyo = fg ? w.GetWindowThreadProcessId(fg, null) : 0;
  const unir = suyo && suyo !== yo;
  if (unir) w.AttachThreadInput(yo, suyo, 1);
  try {
    w.BringWindowToTop(h);
    w.SetForegroundWindow(h);
  } finally {
    if (unir) w.AttachThreadInput(yo, suyo, 0);
  }
  return dir(w.GetForegroundWindow()) === dir(h);
}

const KEYUP = 0x2, UNICODE = 0x4;
function tecla(vk, flags = 0) { return { type: 1, ki: { wVk: vk, wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 }, pad: [0, 0, 0, 0, 0, 0, 0, 0] }; }
function unidad(c) { return [{ type: 1, ki: { wVk: 0, wScan: c, dwFlags: UNICODE, time: 0, dwExtraInfo: 0 }, pad: [0, 0, 0, 0, 0, 0, 0, 0] }, { type: 1, ki: { wVk: 0, wScan: c, dwFlags: UNICODE | KEYUP, time: 0, dwExtraInfo: 0 }, pad: [0, 0, 0, 0, 0, 0, 0, 0] }]; }
function enviarTeclas(lista) {
  for (let i = 0; i < lista.length; i += 200) {
    const trozo = lista.slice(i, i + 200);
    w.SendInput(trozo.length, trozo, w.tamINPUT);
  }
}
const VK_SHIFT = 0x10, VK_RETURN = 0x0d;
function teclear(texto) {
  const ev = [];
  const lineas = texto.replace(/\r\n?/g, '\n').split('\n');
  lineas.forEach((l, i) => {
    if (i > 0) ev.push(tecla(VK_SHIFT), tecla(VK_RETURN), tecla(VK_RETURN, KEYUP), tecla(VK_SHIFT, KEYUP)); // salto de línea sin enviar
    for (let j = 0; j < l.length; j++) ev.push(...unidad(l.charCodeAt(j)));
  });
  enviarTeclas(ev);
}

function abrirUrlPorDefecto(url) {
  spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

/**
 * @param {{ sessionId: string, cwd: string, nombre: string, texto: string, abrirUrl?: (u:string)=>any, enviar?: boolean }} o
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function despertar(o) {
  if (!w) return { ok: false, error: 'No disponible en este PC' };
  if (!/^[0-9a-f-]{36}$/i.test(o.sessionId)) return { ok: false, error: 'Sesión no válida' };
  const b = buscarVentana(o.cwd || '', o.nombre);
  if (b.error) return { ok: false, error: b.error };
  const h = b.v.h;
  const previa = w.GetForegroundWindow(); // la ventana que estabas usando: vuelve al frente al terminar
  alFrente(h);
  // Si esa pestaña ya es la activa de su ventana, no hace falta el enlace (VS Code pide confirmarlo la primera vez).
  if (!esLaPestana(titulo(h), o.nombre)) (o.abrirUrl || abrirUrlPorDefecto)('vscode://anthropic.claude-code/open?session=' + o.sessionId);

  // Espera a que esa pestaña esté delante, en esa ventana, con la ventana al frente.
  let listo = false;
  for (let i = 0; i < 30 && !listo; i++) {
    await espera(150);
    const fg = w.GetForegroundWindow();
    if (dir(fg) !== dir(h)) { if (i % 5 === 4) alFrente(h); continue; }
    listo = esLaPestana(titulo(h), o.nombre);
  }
  if (!listo) return { ok: false, error: 'No pude poner esa pestaña delante. Si VS Code pregunta "Allow … to open this URI?", marca "Do not ask me again" y pulsa Open.' };
  await espera(500); // que la caja de texto reciba el foco

  if (dir(w.GetForegroundWindow()) !== dir(h) || !esLaPestana(titulo(h), o.nombre)) return { ok: false, error: 'La ventana cambió antes de escribir' };
  teclear(o.texto);
  if (o.enviar === false) return { ok: true };
  await espera(250);
  // El texto ya está en la caja: no se reintenta (se escribiría dos veces).
  if (dir(w.GetForegroundWindow()) !== dir(h)) return { ok: false, escrito: true, error: 'Quedó escrito en VS Code pero sin enviar: pulsa Enter allí' };
  enviarTeclas([tecla(VK_RETURN), tecla(VK_RETURN, KEYUP)]);
  await espera(400);
  if (previa && dir(previa) !== dir(h) && w.IsWindow(previa)) alFrente(previa);
  return { ok: true };
}

// Ventana de VS Code que tiene abierta esa carpeta (o una carpeta padre). Sin adivinar.
function ventanaDeCarpeta(cwd) {
  const todas = ventanasVSCode();
  for (let d = cwd; d && path.dirname(d) !== d; d = path.dirname(d)) {
    const n = path.basename(d).toLowerCase();
    const c = todas.filter((v) => partes(v.t).carpeta.toLowerCase() === n);
    if (c.length === 1) return c[0];
    if (c.length > 1) return null;
  }
  return null;
}

function rutaCode() {
  const fs = require('fs');
  const posibles = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft VS Code', 'Code.exe'),
  ].filter(Boolean);
  return posibles.find((p) => fs.existsSync(p)) || null;
}

/**
 * Abre en VS Code un proyecto (si no está abierto) y en él una conversación anterior o una nueva.
 * @param {{ cwd: string, sesion?: string, titulo?: string, prompt?: string, abrirUrl?: (u:string)=>any }} o
 */
async function abrirEnPc(o) {
  if (!w) return { ok: false, error: 'No disponible en este PC' };
  if (o.sesion && !/^[0-9a-f-]{36}$/i.test(o.sesion)) return { ok: false, error: 'Conversación no válida' };
  const abrir = o.abrirUrl || abrirUrlPorDefecto;
  let v = ventanaDeCarpeta(o.cwd);
  if (!v) {
    const code = rutaCode();
    if (!code) return { ok: false, error: 'No encontré VS Code instalado' };
    spawn(code, [o.cwd], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    for (let i = 0; i < 80 && !v; i++) { await espera(250); v = ventanaDeCarpeta(o.cwd); }
    if (!v) return { ok: false, error: 'VS Code no abrió la ventana del proyecto a tiempo' };
    await espera(2500); // que cargue la extensión de Claude
  }
  const h = v.h;
  alFrente(h);
  await espera(300);
  if (o.sesion) {
    abrir('vscode://anthropic.claude-code/open?session=' + o.sesion);
    for (let i = 0; i < 40; i++) {
      await espera(200);
      if (o.titulo && esLaPestana(titulo(h), o.titulo)) return { ok: true };
    }
    // Sin título conocido no se puede comprobar; el enlace ya se abrió.
    return { ok: true, nota: 'Abierta en VS Code (no pude comprobar el título de la pestaña)' };
  }
  const texto = String(o.prompt || '').trim();
  abrir('vscode://anthropic.claude-code/open' + (texto ? '?prompt=' + encodeURIComponent(texto) : ''));
  if (!texto) return { ok: true };
  // Pestaña nueva = título "Claude Code" en esa ventana, con la ventana al frente. Solo entonces se pulsa Enter.
  let listo = false;
  for (let i = 0; i < 40 && !listo; i++) {
    await espera(200);
    const fg = w.GetForegroundWindow();
    if (dir(fg) !== dir(h)) { if (i % 5 === 4) alFrente(h); continue; }
    listo = esLaPestana(titulo(h), 'Claude Code');
  }
  if (!listo) return { ok: false, escrito: true, error: 'La pestaña nueva se abrió con tu mensaje, pero no pude confirmarla: pulsa Enter en VS Code' };
  await espera(900); // que la caja de texto tenga el mensaje y el foco
  if (dir(w.GetForegroundWindow()) !== dir(h)) return { ok: false, escrito: true, error: 'Quedó escrito en VS Code pero sin enviar: pulsa Enter allí' };
  enviarTeclas([tecla(VK_RETURN), tecla(VK_RETURN, KEYUP)]);
  return { ok: true };
}

module.exports = { despertar, abrirEnPc, disponible: () => !!w, _prueba: { partes, esLaPestana, ventanasVSCode, buscarVentana, ventanaDeCarpeta } };
