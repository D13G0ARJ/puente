'use strict';
// Servidor local de Puente:
//  - HTTP: emparejar el teléfono, acciones desde las notificaciones y los hooks de Claude Code (solo desde este PC).
//  - WebSocket: la app del teléfono y su servicio de notificaciones.
//  - UDP: el teléfono encuentra el PC en la red WiFi.

const http = require('http');
const dgram = require('dgram');
const os = require('os');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { WebSocketServer } = require('ws');
const { etiquetaHerramienta, detalleHerramienta, sinMarkdown } = require('./sesiones');
const { inactivoMs } = require('./presencia');
const hooks = require('./hooks');
const { despertar, abrirEnPc, disponible: despertarDisponible } = require('./despertar');
const cifra = require('./cifra');
const MODELOS = ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

const PORT = Number(process.env.PUENTE_PORT) || 8795;
const DISCOVERY_PORT = Number(process.env.PUENTE_DISCOVERY) || 8796;
const PROTOCOLO = 2;                  // 2 = conexión cifrada (cifra.js)
const VIRTUAL = /vEthernet|VirtualBox|VMware|WSL|Loopback|ZeroTier|Hamachi|Radmin/i;
const POR_PAGINA = 250;
const DE_NUEVO_EN_PC_MS = 15e3;       // uso del teclado/ratón hace menos de esto = estás en el PC
const SIN_TELEFONO_MS = 60e3;         // sin ningún teléfono conectado este tiempo, los permisos vuelven a VS Code

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}
const esLocal = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
const corta = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };

class PuenteServer extends EventEmitter {
  constructor(store, sesiones, opts = {}) {
    super();
    this.store = store;
    this.sesiones = sesiones;
    this.name = opts.name || os.hostname();
    this.secreto = opts.secreto;
    this.version = opts.version || '0.0.0';
    this.phones = new Set();
    this.pending = new Map();     // emparejamientos
    this.permisos = new Map();    // id -> { id, sesion, ..., res }
    this.preguntas = new Map();   // id -> { id, sesion, preguntas, res }
    this.cola = new Map();        // sesion -> [ { id, texto, ts } ]
    this.intentos = new Map();    // sesion -> { n, t }: intentos de despertar una pestaña quieta
    this.despertando = null;
    this.dialogoPc = new Map();   // sesion -> desde: VS Code muestra un permiso/pregunta (no se teclea encima)
    this.abrirUrl = opts.abrirUrl;
    this.telefonoActivo = 0;      // última vez que la app del teléfono dijo estar en pantalla
    this.presente = true;

    sesiones.on('items', (id, items) => {
      this.aSuscritos(id, { t: 'items', sesion: id, items });
      if (this.dialogoPc.has(id) && items.some((it) => it.k !== 'tool' || it.estado !== 'pend')) { this.dialogoPc.delete(id); setTimeout(() => this.revisarCola(), 500); }
    });
    sesiones.on('cambio', () => { this.enviarLista(); this.revisarContexto(); });
    this.avisadoContexto = new Set(); // pestañas a las que ya se avisó de que el contexto está casi lleno
    sesiones.on('cerrada', (id) => { this.cola.delete(id); this.intentos.delete(id); this.dialogoPc.delete(id); });
  }

  // ---------- Ajustes ----------
  get modo() { return this.store.setting('modo') || 'auto'; }   // auto | siempre | nunca
  get umbralMin() { return Number(this.store.setting('umbralMin')) || 2; }
  setModo(m) {
    if (!['auto', 'siempre', 'nunca'].includes(m)) return;
    this.store.setting('modo', m);
    this.revisarPresencia(true);
    this.broadcast({ t: 'modo', ...this.estadoModo() });
    this.changed();
  }
  setUmbral(min) {
    min = Math.max(1, Math.min(60, Math.round(Number(min) || 2)));
    this.store.setting('umbralMin', min);
    this.revisarPresencia(true);
    this.broadcast({ t: 'modo', ...this.estadoModo() });
  }

  // ¿Estás sentado en el PC? Teclado/ratón recientes, salvo que estés usando la app del teléfono.
  calcularPresente() {
    const inactivo = inactivoMs();
    if (inactivo < DE_NUEVO_EN_PC_MS) return true;
    if (Date.now() - this.telefonoActivo < 45e3) return false;
    return inactivo < this.umbralMin * 60e3;
  }
  // ¿Los permisos se mandan al teléfono (en vez de salir en VS Code)?
  permisosAlTelefono() {
    if (!this.store.devices.length || this.modo === 'nunca' || !this.telefonoAlAlcance()) return false;
    return this.modo === 'siempre' || !this.presente;
  }
  // Un permiso solo espera en el teléfono si hay un teléfono conectado (o se cayó hace menos de un minuto):
  // si no, Claude se quedaría parado esperando una respuesta que nunca llega.
  telefonoAlAlcance() {
    if ([...this.phones].some((w) => w.readyState === 1)) return true;
    return Date.now() - (this.sinTelefonoDesde || 0) < SIN_TELEFONO_MS;
  }
  avisarAlTelefono() { return this.permisosAlTelefono(); }
  estadoModo() { return { modo: this.modo, presente: this.presente, umbralMin: this.umbralMin }; }

  revisarPresencia(forzar = false) {
    const antes = this.presente;
    this.presente = this.calcularPresente();
    if ((this.permisos.size || this.preguntas.size) && !this.permisosAlTelefono()) {
      // Volviste al PC, modo Nunca o el teléfono ya no está: los permisos pendientes pasan a VS Code.
      for (const [id, p] of [...this.permisos]) { this.dialogoPc.set(p.sesion, Date.now()); this.responderPermiso(id, null); }
      for (const [id, p] of [...this.preguntas]) { this.dialogoPc.set(p.sesion, Date.now()); this.responderPregunta(id, null); }
    }
    if (antes === this.presente && !forzar) return;
    this.broadcast({ t: 'modo', ...this.estadoModo() });
    this.changed();
  }

  // ---------- Arranque ----------
  start() {
    this.http = http.createServer((req, res) => this.onHttp(req, res));
    this.http.requestTimeout = 0;
    this.http.headersTimeout = 60e3;
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: { threshold: 1024 }, maxPayload: 1 << 20 });
    this.http.on('upgrade', (req, socket, head) => this.onUpgrade(req, socket, head));
    this.http.on('error', (e) => this.emit('error', e));
    this.http.listen(PORT, '0.0.0.0');

    this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udp.on('message', (msg, rinfo) => {
      if (msg.toString() !== 'PUENTE?') return;
      this.udp.send(Buffer.from(JSON.stringify({ puente: PROTOCOLO, name: this.name, id: this.store.pcId, port: PORT })), rinfo.port, rinfo.address);
    });
    this.udp.on('error', (e) => this.emit('error', e));
    this.udp.bind(DISCOVERY_PORT);

    this.presente = this.calcularPresente();
    this.presTimer = setInterval(() => { this.revisarPresencia(); this.revisarCola(); }, 2000);
    // Conversaciones de agentes que alguien está mirando: se leen en vivo.
    this.agTimer = setInterval(() => {
      const vistos = new Set();
      for (const ws of this.phones) {
        if (ws.kind !== 'app' || !ws.agente || vistos.has(ws.abierta)) continue;
        vistos.add(ws.abierta);
        const [ses, ag] = ws.abierta.split(':');
        const conv = this.sesiones.abrirAgente(ses, ag);
        if (!conv) continue;
        const ant = ws.agN || 0;
        if (conv.items.length !== ant || conv.mtime !== ws.agM) {
          ws.agN = conv.items.length; ws.agM = conv.mtime;
          this.aSuscritos(ws.abierta, { t: 'items', sesion: ws.abierta, items: conv.items.slice(Math.max(0, ant - 3)) });
        }
      }
    }, 1500);
    this.pingTimer = setInterval(() => {
      for (const ws of this.phones) {
        if (ws.isAlive === false) { ws.terminate(); continue; }
        ws.isAlive = false;
        try { ws.ping(); } catch {}
      }
    }, 20000);
  }

  stop() {
    clearInterval(this.presTimer); clearInterval(this.pingTimer); clearInterval(this.agTimer);
    for (const id of [...this.permisos.keys()]) this.responderPermiso(id, null);
    for (const id of [...this.preguntas.keys()]) this.responderPregunta(id, null);
    try { this.http.close(); this.udp.close(); } catch {}
  }

  status() {
    return {
      name: this.name,
      addresses: lanAddresses(),
      port: PORT,
      phones: [...new Set([...this.phones].filter((w) => w.kind === 'app').map((ws) => ws.device.name))],
      servicio: [...this.phones].some((w) => w.kind === 'service'),
      devices: this.store.devices.map(({ clave, ...d }) => d),
      pending: [...this.pending.entries()].map(([id, p]) => ({ id, code: p.code, device: p.device, expires: p.expires })),
      sesiones: this.sesiones.lista().length,
      permisos: this.permisos.size + this.preguntas.size,
      ...this.estadoModo(),
      despertar: this.despertarActivo,
    };
  }
  changed() { this.emit('status', this.status()); }

  // ---------- Lista de pestañas (con lo pendiente de cada una) ----------
  lista() {
    return this.sesiones.lista().map((s) => {
      const permiso = [...this.permisos.values()].find((p) => p.sesion === s.id);
      const pregunta = [...this.preguntas.values()].find((p) => p.sesion === s.id);
      let estado = s.estado === 'busy' ? 'trabajando' : 'quieta';
      if (pregunta) estado = 'pregunta';
      if (permiso) estado = 'permiso';
      return { ...s, estado, cola: (this.cola.get(s.id) || []).map(({ id, texto, ts }) => ({ id, texto, ts })) };
    });
  }
  pendientes() {
    return [
      ...[...this.permisos.values()].map(({ res, ...p }) => ({ ...p, tipo: 'permiso' })),
      ...[...this.preguntas.values()].map(({ res, entrada, ...p }) => ({ ...p, tipo: 'pregunta' })),
    ];
  }
  enviarLista() {
    this.broadcast({ t: 'sesiones', lista: this.lista(), pendientes: this.pendientes() }, 'app');
    this.changed();
  }

  // ---------- HTTP ----------
  onHttp(req, res) {
    // Solo la app del teléfono (WebView de Capacitor, origen http://localhost) puede llamar desde un navegador:
    // así una página web cualquiera abierta en el PC no puede pedir emparejamientos ni probar códigos.
    const origen = req.headers.origin;
    const cors = origen === 'http://localhost' || origen === 'https://localhost' ? { 'access-control-allow-origin': origen, 'access-control-allow-headers': 'content-type, authorization', vary: 'origin' } : {};
    if (origen && !cors['access-control-allow-origin']) { res.writeHead(403); return res.end(); }
    const send = (code, obj) => {
      res.writeHead(code, { 'content-type': 'application/json', ...cors });
      res.end(obj === undefined ? '' : JSON.stringify(obj));
    };
    if (req.method === 'OPTIONS') return send(204);
    const url = new URL(req.url, 'http://x');
    const remoto = req.socket.remoteAddress;

    if (req.method === 'GET' && url.pathname === '/api/hello') return send(200, { puente: PROTOCOLO, name: this.name, id: this.store.pcId, port: PORT });

    if (req.method !== 'POST') return send(404, { error: 'not found' });
    leerCuerpo(req, url.pathname.startsWith('/hook/') ? 4 << 20 : 64 << 10, (err, data) => {
      if (err) return send(400, { error: 'json' });

      if (url.pathname.startsWith('/hook/')) {
        if (!esLocal(remoto) || !this.secreto || req.headers['x-puente'] !== this.secreto) return send(403, { error: 'no' });
        return this.onHook(decodeURIComponent(url.pathname.slice(6)), data, req, res);
      }
      if (url.pathname === '/api/pair') return send(200, this.startPairing(data));
      if (url.pathname === '/api/pair/confirm') { const r = this.confirmPairing(data); return send(r.error ? 403 : 200, r); }

      // Acciones desde las notificaciones del teléfono: el contenido va cifrado con la clave de ese teléfono.
      const dev = this.store.byId(req.headers['x-dev']);
      if (!dev) return send(401, { error: 'emparejar' });
      const accion = this.abrirSobre(dev, data.c);
      if (!accion) return send(401, { error: 'cifrado' });
      if (url.pathname === '/api/decidir') return send(200, { ok: this.decidir(accion) });
      if (url.pathname === '/api/enviar') return send(200, this.enviarMensaje(accion.sesion, accion.texto));
      send(404, { error: 'not found' });
    });
  }

  // ---------- Hooks de Claude Code ----------
  onHook(evento, d, req, res) {
    const responder = (obj) => {
      if (res.writableEnded) return;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(obj ? JSON.stringify(obj) : '');
    };
    const sesion = String(d.session_id || '');
    if (!this.sesiones.viva(sesion)) this.sesiones.escanear();
    const info = this.sesiones.viva(sesion);
    const titulo = info ? (info.titulo || info.proyecto) : 'Claude';

    if (evento === 'fin') {
      // No se retiene la pestaña: tus mensajes se escriben en VS Code (ver despertar.js), que es lo que Claude
      // reconoce como tuyo. Lo que llega por un hook lo trata como texto reenviado, sin tu autoridad.
      responder(null);
      this.dialogoPc.delete(sesion);
      if (info && this.avisarAlTelefono()) {
        this.aviso({ tipo: 'fin', id: 'fin-' + sesion, sesion, titulo, texto: corta(sinMarkdown(d.last_assistant_message || 'Terminó').replace(/\s+/g, ' ').trim(), 300) });
      }
      this.enviarLista();
      setTimeout(() => this.revisarCola(), 300);
      return;
    }

    if (evento === 'permiso') {
      if (!this.permisosAlTelefono()) { this.dialogoPc.set(sesion, Date.now()); return responder(null); }
      const id = crypto.randomUUID();
      const p = {
        id, sesion, titulo, proyecto: info?.proyecto || '', ts: Date.now(),
        herramienta: d.tool_name, etiqueta: etiquetaHerramienta(d.tool_name, d.tool_input), detalle: detalleHerramienta(d.tool_name, d.tool_input),
        siempre: Array.isArray(d.permission_suggestions) && d.permission_suggestions.length > 0,
        sugerencias: d.permission_suggestions || [],
        res: responder,
      };
      this.permisos.set(id, p);
      res.on('close', () => { if (!res.writableEnded && this.permisos.delete(id)) { this.broadcast({ t: 'resuelto', id }); this.enviarLista(); } });
      this.aviso({ tipo: 'permiso', id, sesion, titulo, texto: p.etiqueta + (p.detalle.comando ? '\n' + corta(p.detalle.comando, 200) : ''), siempre: p.siempre });
      this.enviarLista();
      return;
    }

    if (evento === 'pregunta') {
      if (!this.permisosAlTelefono()) { this.dialogoPc.set(sesion, Date.now()); return responder(null); }
      const preguntas = (d.tool_input && Array.isArray(d.tool_input.questions)) ? d.tool_input.questions : [];
      if (!preguntas.length) return responder(null);
      const id = crypto.randomUUID();
      this.preguntas.set(id, { id, sesion, titulo, proyecto: info?.proyecto || '', ts: Date.now(), preguntas, entrada: d.tool_input, res: responder });
      res.on('close', () => { if (!res.writableEnded && this.preguntas.delete(id)) { this.broadcast({ t: 'resuelto', id }); this.enviarLista(); } });
      this.aviso({ tipo: 'pregunta', id, sesion, titulo, texto: corta(preguntas[0].question, 300) });
      this.enviarLista();
      return;
    }

    if (evento === 'aviso') {
      // El permiso salió en VS Code (estabas en el PC) y lleva un rato sin respuesta.
      responder(null);
      if (!this.presente || Date.now() - this.telefonoActivo < 45e3) {
        this.aviso({ tipo: 'info', id: 'info-' + sesion, sesion, titulo, texto: corta(d.message || 'Claude espera tu permiso en el PC', 200) });
      }
      return;
    }
    responder(null);
  }

  // ---------- Acciones del teléfono ----------
  decidir({ id, decision, motivo }) {
    const p = this.permisos.get(id);
    if (!p) return false;
    let salida;
    if (decision === 'allow' || decision === 'always') {
      const dec = { behavior: 'allow' };
      if (decision === 'always' && p.sugerencias.length) dec.updatedPermissions = p.sugerencias;
      salida = { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: dec } };
    } else {
      const m = String(motivo || '').trim();
      salida = { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: m ? 'El usuario lo rechazó desde su teléfono: ' + m : 'El usuario lo rechazó desde su teléfono.' } } };
    }
    return this.responderPermiso(id, salida);
  }
  responderPermiso(id, salida) {
    const p = this.permisos.get(id);
    if (!p) return false;
    this.permisos.delete(id);
    p.res(salida);
    this.broadcast({ t: 'resuelto', id });
    this.enviarLista();
    return true;
  }

  responderPreguntas({ id, respuestas }) {
    const p = this.preguntas.get(id);
    if (!p || !Array.isArray(respuestas)) return false;
    // Forma documentada (hooks, "Tools that require user interaction"): permitir la herramienta con las respuestas
    // ya puestas en updatedInput.answers. AskUserQuestion devuelve entonces tu respuesta como su resultado normal,
    // en vez de un texto reenviado por un hook (que Claude no toma como tuyo).
    const answers = {};
    p.preguntas.forEach((q, i) => {
      const r = String(respuestas[i] ?? '').trim().slice(0, 4000);
      if (r) answers[q.question] = r;
    });
    const salida = {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse', permissionDecision: 'allow',
        updatedInput: { ...p.entrada, questions: p.preguntas, answers },
      },
    };
    return this.responderPregunta(id, salida);
  }
  responderPregunta(id, salida) {
    const p = this.preguntas.get(id);
    if (!p) return false;
    this.preguntas.delete(id);
    p.res(salida);
    this.broadcast({ t: 'resuelto', id });
    this.enviarLista();
    return true;
  }

  enviarMensaje(sesion, texto) {
    texto = String(texto || '').trim().slice(0, 20000);
    if (!texto || !sesion) return { ok: false, error: 'vacio' };
    if (!this.sesiones.viva(sesion)) return { ok: false, error: 'cerrada' };
    const l = this.cola.get(sesion) || [];
    l.push({ id: crypto.randomUUID(), texto, ts: Date.now() });
    this.cola.set(sesion, l);
    this.intentos.delete(sesion);
    this.enviarLista();
    setTimeout(() => this.revisarCola(), 50);
    return { ok: true, entregado: false };
  }

  // Aviso único cuando una pestaña está a punto de resumirse sola (85 % del contexto).
  revisarContexto() {
    for (const s of this.sesiones.lista()) {
      const pct = s.contexto?.pct || 0;
      if (pct < 50) { this.avisadoContexto.delete(s.id); continue; }
      if (pct < 85 || this.avisadoContexto.has(s.id)) continue;
      this.avisadoContexto.add(s.id);
      if (!this.avisarAlTelefono()) continue;
      this.aviso({ tipo: 'contexto', id: 'ctx-' + s.id, sesion: s.id, titulo: s.titulo || s.proyecto, texto: `Contexto al ${pct} %: pronto se resumirá sola. Puedes mandarle /compact cuando acabe lo que está haciendo.` });
    }
  }

  // Abre en VS Code una conversación anterior (o una nueva en un proyecto) desde el teléfono.
  async abrirEnPc(m) {
    let cwd = null, sesion = null, titulo = null;
    if (m.sesion) {
      sesion = String(m.sesion);
      if (!/^[0-9a-f-]{36}$/i.test(sesion)) return { ok: false, error: 'Conversación no válida' };
      const conv = this.sesiones.abrir(sesion);
      if (!conv) return { ok: false, error: 'No encontré esa conversación' };
      cwd = conv.cwd; titulo = conv.titulo || null;
    } else cwd = String(m.cwd || '');
    if (!this.sesiones.carpetaConocida(cwd)) return { ok: false, error: 'Esa carpeta ya no existe o no es de un proyecto de Claude' };
    if (this.despertando) return { ok: false, error: 'Estoy escribiendo en otra pestaña, prueba en unos segundos' };
    this.despertando = 'abrir';
    try {
      return await abrirEnPc({ cwd, sesion, titulo, prompt: sesion ? '' : String(m.prompt || '').slice(0, 20000), abrirUrl: this.abrirUrl });
    } catch (e) { return { ok: false, error: e.message }; }
    finally { this.despertando = null; }
  }

  // ---------- Despertar pestañas quietas ----------
  // Una pestaña que ya terminó no tiene a nadie escuchando: Puente le escribe el mensaje en VS Code.
  get despertarActivo() { return this.store.setting('despertar') !== false; }
  setDespertar(on) { this.store.setting('despertar', !!on); this.intentos.clear(); this.changed(); }

  // forzar = id de sesión: lo pediste desde el teléfono ("Escribir ya"), aunque el PC esté en uso.
  async revisarCola(forzar = null) {
    if (this.despertando || !this.cola.size || !despertarDisponible()) return;
    if (!forzar && !this.despertarActivo) return;
    if (forzar) this.intentos.delete(forzar);
    for (const [sesion, lista] of this.cola) {
      if (forzar && sesion !== forzar) continue;
      const info = this.sesiones.viva(sesion);
      if (!info) continue;
      // Hay un permiso o pregunta delante: lo que se teclee caería en ese diálogo.
      if (this.dialogoPc.has(sesion) || [...this.permisos.values(), ...this.preguntas.values()].some((p) => p.sesion === sesion)) {
        if (forzar) this.broadcast({ t: 'despertar', sesion, ok: false, ultimo: true, error: 'primero responde el permiso o la pregunta que tiene delante' });
        continue;
      }
      const it = this.intentos.get(sesion) || { n: 0, t: 0 };
      if (it.n >= 3 || Date.now() - it.t < 30e3 * it.n) continue;
      this.intentos.set(sesion, { n: it.n + 1, t: Date.now() });
      const mensajes = lista.slice();
      this.despertando = sesion;
      let r;
      try {
        r = await despertar({ sessionId: sesion, cwd: info.cwd, nombre: info.titulo || '', texto: mensajes.map((m) => m.texto).join('\n\n'), abrirUrl: this.abrirUrl });
      } catch (e) { r = { ok: false, error: e.message }; }
      this.despertando = null;
      if (r.ok || r.escrito) {
        const ids = new Set(mensajes.map((m) => m.id));
        const resto = (this.cola.get(sesion) || []).filter((m) => !ids.has(m.id));
        if (resto.length) this.cola.set(sesion, resto); else this.cola.delete(sesion);
        this.intentos.delete(sesion);
      }
      this.broadcast({ t: 'despertar', sesion, ok: r.ok, error: r.error || null, ultimo: !r.ok && (r.escrito || it.n + 1 >= 3), trabajando: info.estado === 'busy' });
      this.enviarLista();
      if (r.ok && this.cola.size) setTimeout(() => this.revisarCola(), 500);
      return; // una pestaña cada vez
    }
  }

  // ---------- Emparejar ----------
  // Un teléfono emparejado puede escribirle a Claude en tu nombre: el código es de 6 cifras, solo hay un
  // emparejamiento en curso a la vez y tras muchos fallos seguidos se bloquea un rato.
  pareoBloqueado() {
    const ahora = Date.now();
    this.fallosPareo = (this.fallosPareo || []).filter((t) => ahora - t < 10 * 60e3);
    this.pedidosPareo = (this.pedidosPareo || []).filter((t) => ahora - t < 60e3);
    return this.fallosPareo.length >= 10 || this.pedidosPareo.length >= 6;
  }
  // Contenido cifrado de una petición HTTP; null si no es válido, es viejo o ya se usó (no se puede repetir).
  abrirSobre(dev, c) {
    const txt = cifra.descifrar(cifra.claveHttp(this.store.clave(dev)), c);
    if (!txt) return null;
    let o; try { o = JSON.parse(txt); } catch { return null; }
    const ahora = Date.now();
    if (!o || typeof o.n !== 'string' || Math.abs(ahora - Number(o.ts)) > 120e3) return null;
    this.usados = this.usados || new Map();
    for (const [n, t] of this.usados) if (ahora - t > 300e3) this.usados.delete(n);
    if (this.usados.has(o.n)) return null;
    this.usados.set(o.n, ahora);
    return o;
  }

  startPairing({ device, deviceId, pub }) {
    if (!pub) return { error: 'version' }; // app del teléfono anterior al cifrado
    if (this.pareoBloqueado()) return { error: 'bloqueado' };
    this.pedidosPareo.push(Date.now());
    this.pending.clear();
    const id = crypto.randomUUID();
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    const par = cifra.nuevoPar();
    const clave = cifra.clavePareo(par.ecdh, pub, code);
    if (!clave) return { error: 'version' };
    const p = { code, clave, device: String(device || 'Teléfono').slice(0, 40), deviceId: String(deviceId || id), tries: 0, expires: Date.now() + 120000 };
    this.pending.set(id, p);
    setTimeout(() => { if (this.pending.delete(id)) this.changed(); }, 120000);
    this.emit('pair-request', { id, code: p.code, device: p.device, expires: p.expires });
    this.changed();
    return { requestId: id, name: this.name, id: this.store.pcId, pub: cifra.b64(par.pub) };
  }
  // El teléfono no manda el código: manda la prueba de que llegó a la misma clave con él.
  confirmPairing({ requestId, prueba }) {
    const p = this.pending.get(requestId);
    if (!p || p.expires < Date.now()) return { error: 'expired' };
    if (!cifra.igual(prueba, cifra.prueba(p.clave, 'telefono'))) {
      p.tries++;
      this.fallosPareo = this.fallosPareo || [];
      this.fallosPareo.push(Date.now());
      if (this.pareoBloqueado()) { this.pending.delete(requestId); this.changed(); return { error: 'bloqueado' }; }
      if (p.tries >= 5) { this.pending.delete(requestId); this.changed(); return { error: 'expired' }; }
      return { error: 'wrong', left: 5 - p.tries };
    }
    this.pending.delete(requestId);
    const dev = this.store.addDevice(p.device, p.deviceId, p.clave);
    this.emit('paired', dev);
    this.changed();
    return { dev: dev.id, name: this.name, id: this.store.pcId, prueba: cifra.prueba(p.clave, 'pc') };
  }
  cancelPairing(id) { if (this.pending.delete(id)) this.changed(); }
  revoke(id) {
    this.store.removeDevice(id);
    for (const ws of this.phones) if (ws.device.id === id) ws.close(4001, 'revoked');
    if (!this.store.devices.length) this.revisarPresencia(true);
    this.changed();
  }

  // ---------- WebSocket ----------
  onUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws/phone') { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); return socket.destroy(); }
    const dev = this.store.byId(url.searchParams.get('dev'));
    const cn = cifra.de64(url.searchParams.get('cn'));
    const kind = url.searchParams.get('kind') === 'service' ? 'service' : 'app';
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => {});
      // Teléfono desconocido o emparejado antes del cifrado: que vuelva a emparejarse.
      if (!dev || cn.length !== 16) return ws.close(4002, 'emparejar');
      // Saludo: el PC manda su número al azar; el teléfono responde ya cifrado con las claves de esta conexión.
      const sn = require('crypto').randomBytes(16);
      const claves = cifra.clavesSesion(this.store.clave(dev), cn, sn);
      ws.send(JSON.stringify({ t: 'reto', sn: cifra.b64(sn), v: PROTOCOLO }));
      const plazo = setTimeout(() => ws.close(4003, 'saludo'), 10e3);
      ws.once('message', (raw) => {
        clearTimeout(plazo);
        const m = cifra.descifrar(claves.deTelefono, String(raw));
        let o = null; try { o = JSON.parse(m); } catch {}
        if (!o || o.t !== 'hola') return ws.close(4003, 'cifrado');
        ws.claves = claves;
        this.onPhone(ws, dev, kind);
      });
    });
  }

  // Todo lo que va al teléfono sale cifrado con la clave de esa conexión.
  enviarA(ws, obj) {
    if (ws.readyState === 1 && ws.claves) ws.send(cifra.cifrar(ws.claves.aTelefono, typeof obj === 'string' ? obj : JSON.stringify(obj)));
  }

  onPhone(ws, dev, kind) {
    ws.device = dev; ws.kind = kind; ws.isAlive = true; ws.abierta = null;
    this.phones.add(ws);
    this.store.touch(dev);
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('close', () => {
      this.phones.delete(ws);
      if (![...this.phones].some((w) => w.readyState === 1)) this.sinTelefonoDesde = Date.now();
      this.changed();
    });
    const enviar = (o) => this.enviarA(ws, o);
    enviar({ t: 'hello', name: this.name, id: this.store.pcId, version: this.version, ...this.estadoModo() });
    if (kind === 'app') enviar({ t: 'sesiones', lista: this.lista(), pendientes: this.pendientes() });
    else for (const a of this.avisosVigentes()) enviar(a); // el servicio recupera lo que sigue pendiente
    this.changed();

    ws.on('message', (raw) => {
      const txt = cifra.descifrar(ws.claves.deTelefono, String(raw));
      if (txt === null) return ws.close(4003, 'cifrado');
      let m; try { m = JSON.parse(txt); } catch { return; }
      ws.isAlive = true;
      switch (m.t) {
        case 'abrir': {
          if (m.agente) {
            const conv = this.sesiones.abrirAgente(String(m.sesion), String(m.agente));
            ws.abierta = String(m.sesion) + ':' + String(m.agente); ws.agente = true;
            if (!conv) return enviar({ t: 'conv', sesion: ws.abierta, items: [], total: 0, error: 'no-encontrada' });
            ws.agN = conv.items.length; ws.agM = conv.mtime;
            const desde = Math.max(0, conv.items.length - POR_PAGINA);
            return enviar({ t: 'conv', sesion: ws.abierta, items: conv.items.slice(desde), total: conv.items.length, desde, titulo: conv.titulo, viva: false });
          }
          ws.agente = false;
          const conv = this.sesiones.abrir(String(m.sesion));
          ws.abierta = String(m.sesion);
          if (!conv) return enviar({ t: 'conv', sesion: ws.abierta, items: [], total: 0, error: 'no-encontrada' });
          const total = conv.items.length;
          const desde = Math.max(0, total - POR_PAGINA);
          enviar({ t: 'conv', sesion: ws.abierta, items: conv.items.slice(desde), total, desde, titulo: conv.titulo, cwd: conv.cwd, viva: !!this.sesiones.viva(ws.abierta) });
          break;
        }
        case 'anteriores': {
          const [sa, aa] = String(m.sesion).split(':');
          const conv = aa ? this.sesiones.abrirAgente(sa, aa) : this.sesiones.abrir(String(m.sesion));
          if (!conv) return;
          const hasta = Math.max(0, Math.min(Number(m.antes) || 0, conv.items.length));
          const desde = Math.max(0, hasta - POR_PAGINA);
          enviar({ t: 'anteriores', sesion: String(m.sesion), items: conv.items.slice(desde, hasta), desde });
          break;
        }
        case 'cerrar': ws.abierta = null; break;
        case 'recientes': enviar({ t: 'recientes', lista: this.sesiones.recientes() }); break;
        case 'agentes': enviar({ t: 'agentes', sesion: String(m.sesion), lista: this.sesiones.agentes(String(m.sesion)) }); break;
        case 'estado': enviar({ t: 'estado', sesion: String(m.sesion), datos: this.sesiones.estado(String(m.sesion)) }); break;
        case 'comandos': {
          const conv = this.sesiones.viva(String(m.sesion));
          enviar({ t: 'comandos', sesion: String(m.sesion), lista: this.sesiones.comandos(conv?.cwd) });
          break;
        }
        case 'proyectos': enviar({ t: 'proyectos', lista: this.sesiones.proyectos() }); break;
        case 'abrirEnPc': this.abrirEnPc(m).then((r) => enviar({ t: 'abiertoEnPc', rid: m.rid, ...r })); break;
        case 'modeloNuevas': {
          try {
            if (m.valor !== undefined && m.valor !== null && m.valor !== '' && !MODELOS.includes(m.valor) && !['opus', 'sonnet', 'haiku'].includes(m.valor)) break;
            const actual = m.valor === undefined ? hooks.modeloNuevas() : hooks.modeloNuevas(m.valor || '');
            enviar({ t: 'modeloNuevas', modelo: actual, opciones: MODELOS });
          } catch (e) { enviar({ t: 'modeloNuevas', error: e.message, opciones: MODELOS }); }
          break;
        }
        case 'decidir': enviar({ t: 'ok', id: m.id, ok: this.decidir(m) }); break;
        case 'responder': enviar({ t: 'ok', id: m.id, ok: this.responderPreguntas(m) }); break;
        case 'enviar': { const r = this.enviarMensaje(m.sesion, m.texto); enviar({ t: 'enviado', rid: m.rid, ...r }); break; }
        case 'escribirYa': {
          const info = this.sesiones.viva(m.sesion);
          if (info) this.revisarCola(String(m.sesion || ''));
          break;
        }
        case 'quitarCola': {
          const l = (this.cola.get(m.sesion) || []).filter((x) => x.id !== m.id);
          if (l.length) this.cola.set(m.sesion, l); else this.cola.delete(m.sesion);
          this.enviarLista();
          break;
        }
        case 'modo': this.setModo(m.modo); if (m.umbralMin) this.setUmbral(m.umbralMin); break;
        case 'presencia':
          this.telefonoActivo = m.activa ? Date.now() : 0;
          this.revisarPresencia();
          break;
      }
    });
  }

  avisosVigentes() {
    const out = [];
    for (const p of this.permisos.values()) out.push({ t: 'aviso', tipo: 'permiso', id: p.id, sesion: p.sesion, titulo: p.titulo, texto: p.etiqueta, siempre: p.siempre });
    for (const p of this.preguntas.values()) out.push({ t: 'aviso', tipo: 'pregunta', id: p.id, sesion: p.sesion, titulo: p.titulo, texto: corta(p.preguntas[0]?.question, 300) });
    return out;
  }

  aviso(a) { this.broadcast({ t: 'aviso', ...a }); }

  aSuscritos(sesion, obj) {
    const s = JSON.stringify(obj);
    for (const ws of this.phones) if (ws.kind === 'app' && ws.abierta === sesion) this.enviarA(ws, s);
  }

  broadcast(obj, solo) {
    const s = JSON.stringify(obj);
    for (const ws of this.phones) if (!solo || ws.kind === solo) this.enviarA(ws, s);
  }
}

function leerCuerpo(req, max, cb) {
  let body = '';
  let listo = false;
  req.setEncoding('utf8');
  req.on('data', (c) => { body += c; if (body.length > max) { listo = true; cb(new Error('grande')); req.destroy(); } });
  req.on('end', () => { if (listo) return; listo = true; try { cb(null, JSON.parse(body || '{}')); } catch (e) { cb(e); } });
}

module.exports = { PuenteServer, PORT };
