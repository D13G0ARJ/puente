// Conexión con la app del PC: emparejar, WebSocket con reconexión y estado compartido.
import { useSyncExternalStore } from 'react';
import { descubrir, nombreDispositivo, servicio } from './nativo';
import * as cripto from './cripto';

const KEY = 'puente.pc';
const PORT = 8795;

// Un PC emparejado antes del cifrado (con token, sin clave) cuenta como no emparejado: hay que volver a emparejar.
function cargarPc() {
  try {
    const pc = JSON.parse(localStorage.getItem(KEY));
    if (pc && !pc.clave) { localStorage.removeItem(KEY); localStorage.setItem('puente.reemparejar', '1'); return null; }
    return pc;
  } catch { return null; }
}
export function avisoReemparejar() { const v = localStorage.getItem('puente.reemparejar') === '1'; localStorage.removeItem('puente.reemparejar'); return v; }
function guardarPc(pc) { if (pc) localStorage.setItem(KEY, JSON.stringify(pc)); else localStorage.removeItem(KEY); }

function deviceId() {
  let id = localStorage.getItem('puente.deviceId');
  if (!id) { id = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); localStorage.setItem('puente.deviceId', id); }
  return id;
}

// ---------- Estado ----------
let state = {
  pc: cargarPc(),        // { name, id, host, port, dev, clave }  (clave: base64url de 32 bytes, ver cripto.js)
  status: 'idle',        // idle | connecting | online | offline
  sesiones: [],          // pestañas abiertas
  pendientes: [],        // permisos y preguntas esperando respuesta
  modo: null,            // { modo, presente, umbralMin }
  convs: {},             // sesion -> { items, desde, total, titulo, cwd, viva, cargando }
  recientes: null,
  agentes: {},           // sesion -> lista de agentes
  modeloNuevas: null,    // { modelo, opciones }
  estados: {},           // sesion -> datos del panel Estado
  comandos: {},          // sesion -> comandos de barra disponibles
  proyectos: null,       // carpetas recientes para abrir en VS Code
};
const subs = new Set();
function set(patch) { state = { ...state, ...patch }; subs.forEach((f) => f()); }
export function useEstado() { return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state); }
export const getState = () => state;

function setConv(id, patch) {
  const prev = state.convs[id] || { items: [], desde: 0, total: 0 };
  set({ convs: { ...state.convs, [id]: { ...prev, ...patch } } });
}

// Mezcla items nuevos o actualizados (mismo id) manteniendo el orden.
function mezclar(lista, nuevos) {
  const out = lista.slice();
  const pos = new Map(out.map((it, i) => [it.id, i]));
  for (const it of nuevos) {
    if (pos.has(it.id)) out[pos.get(it.id)] = it;
    else { pos.set(it.id, out.length); out.push(it); }
  }
  return out;
}

// ---------- Mensajes ----------
const handlers = new Map();
export function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
  return () => handlers.get(type).delete(fn);
}

let ws = null;
let retry = 0;
let retryTimer = null;
let manualClose = false;
let abierta = null; // conversación que se está mirando
let abiertaAgente = null;

function url(pc, cn) { return `ws://${pc.host}:${pc.port || PORT}/ws/phone?dev=${encodeURIComponent(pc.dev)}&cn=${cripto.b64(cn)}`; }

// Lo cifrado se procesa en orden (WebCrypto es asíncrono).
let claves = null;      // claves de la conexión actual
let colaEntrada = Promise.resolve();
let colaSalida = Promise.resolve();

export function connect() {
  const pc = state.pc;
  if (!pc || !pc.clave) return;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  clearTimeout(retryTimer);
  manualClose = false;
  if (state.status !== 'offline') set({ status: 'connecting' });
  let sock;
  const cn = cripto.azar(16);
  try { sock = new WebSocket(url(pc, cn)); } catch { return scheduleRetry(); }
  ws = sock;
  claves = null;
  const openTimeout = setTimeout(() => { if (sock.readyState === 0) sock.close(); }, 4000);
  sock.onopen = () => { clearTimeout(openTimeout); };
  // Saludo: el PC manda su número al azar; con él se sacan las claves de esta conexión y se responde cifrado.
  async function saludo(m) {
    const k = cripto.de64(pc.clave);
    const c = await cripto.clavesSesion(k, cn, cripto.de64(m.sn));
    if (ws !== sock) return;
    claves = c;
    sock.send(await cripto.cifrar(c.aPc, JSON.stringify({ t: 'hola' })));
    retry = 0; set({ status: 'online' });
    if (abierta) send({ t: 'abrir', sesion: abierta, agente: abiertaAgente || undefined });
    send({ t: 'presencia', activa: document.visibilityState === 'visible' });
  }
  sock.onmessage = (e) => {
    colaEntrada = colaEntrada.then(async () => {
      if (ws !== sock) return;
      if (!claves) {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'reto') await saludo(m);
        return;
      }
      const txt = await cripto.descifrar(claves.dePc, e.data);
      if (txt === null) { sock.close(); return; }
      let m; try { m = JSON.parse(txt); } catch { return; }
      recibir(m);
    }).catch(() => {});
  };
  sock.onclose = (e) => {
    clearTimeout(openTimeout);
    if (ws === sock) { ws = null; claves = null; }
    if (e.code === 4001) { olvidarPc(); return; }
    if (e.code === 4002) { olvidarPc(); toast('Vuelve a emparejar el teléfono: ahora la conexión va cifrada'); return; }
    if (manualClose) return;
    set({ status: 'offline' });
    scheduleRetry();
  };
  sock.onerror = () => {};
}

function recibir(m) {
    switch (m.t) {
      case 'hello': {
        const upd = { ...state.pc, name: m.name };
        guardarPc(upd);
        set({ pc: upd, modo: { modo: m.modo, presente: m.presente, umbralMin: m.umbralMin } });
        break;
      }
      case 'modo': set({ modo: { modo: m.modo, presente: m.presente, umbralMin: m.umbralMin } }); break;
      case 'sesiones': set({ sesiones: m.lista || [], pendientes: m.pendientes || [] }); break;
      case 'conv': setConv(m.sesion, { items: m.items || [], desde: m.desde || 0, total: m.total || 0, titulo: m.titulo, cwd: m.cwd, viva: m.viva, cargando: false, error: m.error }); break;
      case 'items': {
        const c = state.convs[m.sesion];
        if (c) setConv(m.sesion, { items: mezclar(c.items, m.items) });
        break;
      }
      case 'anteriores': {
        const c = state.convs[m.sesion];
        if (c) setConv(m.sesion, { items: [...m.items, ...c.items], desde: m.desde, cargandoAnt: false });
        break;
      }
      case 'recientes': set({ recientes: m.lista || [] }); break;
      case 'agentes': set({ agentes: { ...state.agentes, [m.sesion]: m.lista || [] } }); break;
      case 'modeloNuevas': set({ modeloNuevas: { modelo: m.modelo, opciones: m.opciones || [], error: m.error } }); break;
      case 'estado': set({ estados: { ...state.estados, [m.sesion]: m.datos || { error: true } } }); break;
      case 'comandos': set({ comandos: { ...state.comandos, [m.sesion]: m.lista || [] } }); break;
      case 'proyectos': set({ proyectos: m.lista || [] }); break;
      case 'resuelto': set({ pendientes: state.pendientes.filter((p) => p.id !== m.id) }); break;
      case 'despertar': {
        const nom = state.sesiones.find((s) => s.id === m.sesion)?.titulo || 'la pestaña';
        toast(m.ok ? (m.trabajando ? `Escrito en VS Code: «${nom}» lo leerá al terminar lo que está haciendo` : `Escrito en VS Code: «${nom}» ya lo está leyendo`) : `No pude escribirlo en VS Code${m.ultimo ? '' : ' (lo reintento)'}: ${m.error}`);
        break;
      }
    }
    handlers.get(m.t)?.forEach((f) => f(m));
}

async function scheduleRetry() {
  clearTimeout(retryTimer);
  retry++;
  if (retry % 3 === 0 && state.pc) {
    const pcs = await descubrir(1200);
    const mismo = pcs.find((p) => p.id === state.pc.id);
    if (mismo && mismo.host !== state.pc.host) {
      const upd = { ...state.pc, host: mismo.host, port: mismo.port };
      guardarPc(upd); set({ pc: upd });
    }
  }
  retryTimer = setTimeout(connect, Math.min(800 * retry, 5000));
}

export function reconnectNow() {
  retry = 0;
  if (ws && ws.readyState === 1) return;
  if (ws) { try { ws.close(); } catch {} ws = null; }
  connect();
}

export function send(obj) {
  const sock = ws, c = claves;
  if (!sock || sock.readyState !== 1 || !c) return false;
  const txt = JSON.stringify(obj);
  colaSalida = colaSalida.then(async () => { const s = await cripto.cifrar(c.aPc, txt); if (sock.readyState === 1) sock.send(s); }).catch(() => {});
  return true;
}

// ---------- Acciones ----------
// Clave de una conversación: la pestaña, o "pestaña:agente" para la de un agente.
export const claveConv = (id, agente) => (agente ? id + ':' + agente : id);
export function abrirConv(id, agente) {
  abierta = id; abiertaAgente = agente || null;
  const k = claveConv(id, agente);
  if (!state.convs[k]) setConv(k, { cargando: true });
  send({ t: 'abrir', sesion: id, agente: agente || undefined });
}
export function pedirAgentes(id) { send({ t: 'agentes', sesion: id }); }
export function pedirModeloNuevas() { send({ t: 'modeloNuevas' }); }
export function setModeloNuevas(valor) { send({ t: 'modeloNuevas', valor: valor || '' }); }
export function cerrarConv() { abierta = null; abiertaAgente = null; send({ t: 'cerrar' }); }
export function cargarAnteriores(id) {
  const c = state.convs[id];
  if (!c || c.desde <= 0 || c.cargandoAnt) return;
  setConv(id, { cargandoAnt: true });
  send({ t: 'anteriores', sesion: id, antes: c.desde });
}
export function pedirRecientes() { send({ t: 'recientes' }); }
export function decidir(id, decision, motivo) {
  set({ pendientes: state.pendientes.filter((p) => p.id !== id) });
  return send({ t: 'decidir', id, decision, motivo });
}
export function responder(id, respuestas) {
  set({ pendientes: state.pendientes.filter((p) => p.id !== id) });
  return send({ t: 'responder', id, respuestas });
}
let rid = 0;
export function enviarMensaje(sesion, texto) {
  return new Promise((resolve) => {
    const id = ++rid;
    const off = on('enviado', (m) => { if (m.rid === id) { off(); clearTimeout(t); resolve(m); } });
    const t = setTimeout(() => { off(); resolve({ ok: false, error: 'tiempo' }); }, 8000);
    if (!send({ t: 'enviar', sesion, texto, rid: id })) { off(); clearTimeout(t); resolve({ ok: false, error: 'offline' }); }
  });
}
// Abrir en VS Code una conversación anterior ({ sesion }) o una nueva en un proyecto ({ cwd, prompt }).
export function abrirEnPc(datos) {
  return new Promise((resolve) => {
    const id = ++rid;
    const off = on('abiertoEnPc', (m) => { if (m.rid === id) { off(); clearTimeout(t); resolve(m); } });
    const t = setTimeout(() => { off(); resolve({ ok: false, error: 'La PC no respondió a tiempo' }); }, 45000);
    if (!send({ t: 'abrirEnPc', rid: id, ...datos })) { off(); clearTimeout(t); resolve({ ok: false, error: 'Sin conexión con la PC' }); }
  });
}
export async function continuarEnPc(datos) {
  toast(datos.sesion ? 'Abriendo la conversación en VS Code…' : 'Abriendo VS Code…');
  const r = await abrirEnPc(datos);
  toast(r.ok ? (r.nota || (datos.prompt ? 'Listo: pestaña nueva creada y mensaje enviado' : 'Listo: abierta en VS Code')) : 'No pude: ' + r.error);
  return r;
}
export function pedirEstado(sesion) { send({ t: 'estado', sesion }); }
export function pedirComandos(sesion) { send({ t: 'comandos', sesion }); }
export function pedirProyectos() { send({ t: 'proyectos' }); }
export function quitarDeCola(sesion, id) { send({ t: 'quitarCola', sesion, id }); }
export function escribirYa(sesion) { send({ t: 'escribirYa', sesion }); }
export function setModo(modo, umbralMin) { send({ t: 'modo', modo, umbralMin }); }
export function presencia(activa) { send({ t: 'presencia', activa }); }

// ---------- Emparejar ----------
async function http(host, port, path, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`http://${host}:${port}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    return await res.json();
  } finally { clearTimeout(t); }
}

export async function probarHost(host) {
  const [h, p] = host.trim().split(':');
  const port = Number(p) || PORT;
  const r = await http(h, port, '/api/hello');
  if (!r || !r.puente) throw new Error('No es un PC con Puente');
  return { name: r.name, id: r.id, host: h, port };
}

let parPendiente = null; // { privada, pubPc } mientras se escribe el código

export async function pedirCodigo(pc) {
  if (!cripto.disponible()) throw new Error('Este teléfono no tiene cifrado disponible');
  const par = await cripto.nuevoPar();
  const r = await http(pc.host, pc.port, '/api/pair', { device: await nombreDispositivo(), deviceId: deviceId(), pub: par.pub });
  if (r.error === 'version') { const e = new Error('version'); e.version = true; throw e; }
  parPendiente = { privada: par.privada, pubPc: r.pub };
  if (r.error === 'bloqueado') { const e = new Error('bloqueado'); e.bloqueado = true; throw e; }
  return r.requestId;
}

// El código no se manda: se usa para llegar a la clave y solo se manda la prueba de tenerla.
export async function confirmarCodigo(pc, requestId, code) {
  if (!parPendiente) return { ok: false, error: 'expired' };
  const k = await cripto.clavePareo(parPendiente.privada, parPendiente.pubPc, code);
  const r = await http(pc.host, pc.port, '/api/pair/confirm', { requestId, prueba: await cripto.prueba(k, 'telefono') });
  if (r.dev) {
    // El PC también demuestra tener la misma clave: si no, no es el PC que muestra el código.
    if (r.prueba !== await cripto.prueba(k, 'pc')) return { ok: false, error: 'falso' };
    parPendiente = null;
    const nuevo = { name: r.name, id: r.id, host: pc.host, port: pc.port, dev: r.dev, clave: cripto.b64(k) };
    guardarPc(nuevo);
    set({ pc: nuevo, status: 'connecting' });
    connect();
    return { ok: true };
  }
  return { ok: false, error: r.error, left: r.left };
}

export function olvidarPc() {
  manualClose = true;
  clearTimeout(retryTimer);
  if (ws) { try { ws.close(); } catch {} ws = null; }
  servicio(null);
  guardarPc(null);
  set({ pc: null, status: 'idle', sesiones: [], pendientes: [], convs: {}, modo: null, recientes: null });
}

export { descubrir };

// Avisos breves.
const toastSubs = new Set();
export function onToast(fn) { toastSubs.add(fn); return () => toastSubs.delete(fn); }
export function toast(text) { toastSubs.forEach((f) => f(text)); }
