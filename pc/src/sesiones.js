'use strict';
// Lee las pestañas abiertas de Claude Code (~/.claude/sessions/*.json) y sus conversaciones
// (~/.claude/projects/<proyecto>/<sesion>.jsonl), y las convierte en mensajes legibles.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { EventEmitter } = require('events');
const { StringDecoder } = require('string_decoder');

const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const DIR_SESIONES = path.join(CLAUDE, 'sessions');
const DIR_PROYECTOS = path.join(CLAUDE, 'projects');

const MAX_SALIDA = 6000;   // caracteres de la salida de una herramienta que se mandan al teléfono
const MAX_TEXTO = 200000;  // texto de un mensaje
const MAX_CONSULTADAS = 6; // conversaciones cerradas o de agentes que se quedan en memoria

function vivo(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const corta = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
// Texto plano para las vistas previas: sin negritas, títulos, viñetas ni comillas de código.
const sinMarkdown = (s) => String(s || '')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s?)/gm, '')
  .replace(/\*\*|__|`/g, '')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
const base = (p) =>String(p || '').split(/[\\/]/).filter(Boolean).pop() || String(p || '');

// Quita las etiquetas internas que Claude Code mete en los mensajes del usuario.
function limpiarUsuario(t) {
  let s = String(t || '');
  const notas = [];
  s = s.replace(/<ide_opened_file>([\s\S]*?)<\/ide_opened_file>/g, (_, x) => {
    const m = /file ([^\s]+?)(?: in the IDE|$)/.exec(x) || /opened the file ([^\s]+)/.exec(x);
    notas.push('Archivo abierto: ' + base(m ? m[1] : 'archivo'));
    return '';
  });
  s = s.replace(/<ide_selection>([\s\S]*?)<\/ide_selection>/g, () => { notas.push('Selección del editor'); return ''; });
  s = s.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '');
  s = s.replace(/<command-name>([\s\S]*?)<\/command-name>/g, (_, x) => x.trim() + ' ');
  s = s.replace(/<command-message>[\s\S]*?<\/command-message>/g, '');
  s = s.replace(/<command-args>([\s\S]*?)<\/command-args>/g, (_, x) => x.trim());
  s = s.replace(/<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/g, (_, x) => x.trim() ? '\n' + x.trim() : '');
  s = s.replace(/<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g, '');
  s = s.replace(/<pasted_content[^>]*>([\s\S]*?)<\/pasted_content[^>]*>/g, (_, x) => x);
  return { texto: s.trim(), notas };
}

// Texto corto que describe qué hizo una herramienta.
function etiquetaHerramienta(nombre, inp = {}) {
  const n = String(nombre || '');
  const i = inp || {};
  const p = (x) => base(x);
  switch (n) {
    case 'Bash': case 'PowerShell': return i.description || corta(String(i.command || '').split('\n')[0], 120);
    case 'Read': return 'Leer ' + p(i.file_path);
    case 'Edit': case 'MultiEdit': return 'Editar ' + p(i.file_path);
    case 'Write': return 'Escribir ' + p(i.file_path);
    case 'NotebookEdit': return 'Editar ' + p(i.notebook_path);
    case 'Grep': return 'Buscar «' + corta(i.pattern, 60) + '»';
    case 'Glob': return 'Buscar archivos ' + corta(i.pattern, 60);
    case 'WebFetch': return 'Leer ' + corta(i.url, 80);
    case 'WebSearch': return 'Buscar en la web «' + corta(i.query, 60) + '»';
    case 'Agent': case 'Task': return 'Agente: ' + corta(i.description || i.prompt, 80);
    case 'TodoWrite': return 'Lista de tareas';
    case 'AskUserQuestion': return 'Pregunta';
    case 'ExitPlanMode': return 'Plan listo para aprobar';
    case 'Skill': return 'Skill ' + (i.skill || '');
    case 'ToolSearch': return 'Cargar herramientas';
    case 'SubagentHandback': return 'Entregó su informe';
    default:
      if (n.startsWith('mcp__')) return n.split('__').slice(2).join(' ').replace(/_/g, ' ') || n;
      return n;
  }
}

// Detalle de una herramienta para mostrarlo al expandir (o en una tarjeta de permiso).
function detalleHerramienta(nombre, inp = {}) {
  const i = inp || {};
  const d = {};
  if (i.command) d.comando = corta(i.command, 8000);
  if (i.file_path || i.notebook_path) d.archivo = i.file_path || i.notebook_path;
  if (i.old_string !== undefined || i.new_string !== undefined) {
    d.antes = corta(i.old_string, 6000); d.despues = corta(i.new_string, 6000);
  }
  if (Array.isArray(i.edits)) d.cambios = i.edits.slice(0, 20).map((e) => ({ antes: corta(e.old_string, 2000), despues: corta(e.new_string, 2000) }));
  if (nombre === 'Write' && i.content !== undefined) d.contenido = corta(i.content, 8000);
  if (i.url) d.url = i.url;
  if (i.plan) d.plan = corta(i.plan, 40000);
  if (typeof i.report === 'string') d.plan = corta(i.report, 40000);
  if (Array.isArray(i.todos)) d.tareas = i.todos.slice(0, 40).map((t) => ({ texto: t.content || t.activeForm, estado: t.status }));
  if (Array.isArray(i.questions)) d.preguntas = i.questions;
  if (!Object.keys(d).length) {
    const s = JSON.stringify(i, null, 1);
    if (s && s !== '{}') d.json = corta(s, 4000);
  }
  return d;
}

function resumenTareas(todos) {
  const total = todos.length;
  if (!total) return null;
  const hechas = todos.filter((t) => t.status === 'completed').length;
  const enCurso = todos.find((t) => t.status === 'in_progress');
  return { hechas, total, actual: enCurso ? corta(enCurso.activeForm || enCurso.content, 90) : null };
}

// Tokens a los que Claude Code resume la conversación solo (medido en los transcripts de esta PC).
function limiteContexto(modelo) {
  const m = String(modelo || '');
  if (/fable/.test(m)) return 393000;
  if (/opus-5-6/.test(m)) return 390000;
  if (/(opus|sonnet|haiku)-5/.test(m)) return 380000;
  if (/\[1m\]/.test(m)) return 1000000;
  return 190000;
}

function textoDeResultado(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((x) => x.type === 'text' ? x.text : x.type === 'image' ? '[imagen]' : '').join('\n');
  return '';
}

// Una conversación: se lee por partes conforme crece el archivo.
class Conversacion {
  constructor(archivo, opts = {}) {
    this.archivo = archivo;
    this.sidechain = !!opts.sidechain; // conversaciones de agentes
    this.modelo = null;
    this.esfuerzo = null;
    this.offset = 0;
    this.resto = '';
    this.decoder = new StringDecoder('utf8'); // no parte una letra con tilde entre dos lecturas
    this.items = [];
    this.porId = new Map();     // id -> índice en items
    this.herramientas = new Map(); // tool_use_id -> id del item
    this.titulo = null;
    this.ultimoPrompt = null;
    this.encolados = 0;         // mensajes que el usuario dejó en cola (escribió mientras trabajaba)
    this.cwd = null;
    this.mtime = 0;
    // Datos para el progreso y el panel de estado (1.5.0)
    this.tareas = null;         // { hechas, total, actual } de la última lista de tareas
    this.uso = null;            // tokens de contexto del último mensaje de Claude
    this.turnoDesde = null;     // cuándo escribió el usuario por última vez
    this.acciones = 0;          // herramientas usadas desde entonces
    this.compactaciones = 0;
    this.costo = null;          // última línea cost-state
    this.modo = null;           // modo de permisos
    this.version = null;        // versión de Claude Code
    this.inicio = null;         // primer mensaje
  }

  // Lee lo nuevo del archivo. Devuelve los items nuevos o cambiados.
  leer() {
    let st;
    try { st = fs.statSync(this.archivo); } catch { return []; }
    if (st.size < this.offset) { // el archivo se reescribió: empezar de cero
      this.offset = 0; this.resto = ''; this.decoder = new StringDecoder('utf8'); this.items = []; this.porId.clear(); this.herramientas.clear();
      this.tareas = null; this.uso = null; this.turnoDesde = null; this.acciones = 0; this.compactaciones = 0; this.encolados = 0;
    }
    if (st.size === this.offset) return [];
    this.mtime = st.mtimeMs;
    const fd = fs.openSync(this.archivo, 'r');
    const cambiados = new Map();
    try {
      const TROZO = 4 << 20;
      while (this.offset < st.size) {
        const n = Math.min(TROZO, st.size - this.offset);
        const buf = Buffer.alloc(n);
        fs.readSync(fd, buf, 0, n, this.offset);
        this.offset += n;
        const texto = this.resto + this.decoder.write(buf);
        const lineas = texto.split('\n');
        this.resto = lineas.pop();
        for (const l of lineas) {
          if (!l.trim()) continue;
          let o; try { o = JSON.parse(l); } catch { continue; }
          for (const it of this.procesar(o)) cambiados.set(it.id, it);
        }
      }
    } finally { fs.closeSync(fd); }
    return [...cambiados.values()];
  }

  agregar(it) {
    if (this.porId.has(it.id)) { this.items[this.porId.get(it.id)] = it; return it; }
    it.n = this.items.length;
    this.porId.set(it.id, this.items.length);
    this.items.push(it);
    return it;
  }

  procesar(o) {
    const out = [];
    if (o.cwd && !this.cwd) this.cwd = o.cwd;
    if (o.version) this.version = o.version;
    if (o.timestamp && !this.inicio) this.inicio = o.timestamp;
    switch (o.type) {
      case 'cost-state': this.costo = o; return out;
      case 'mode': if (o.mode) this.modo = o.mode; return out;
      case 'custom-title': this.tituloPropio = o.customTitle || null; if (this.tituloPropio) this.titulo = this.tituloPropio; return out;
      case 'ai-title': if (o.aiTitle && !this.tituloPropio) this.titulo = o.aiTitle; return out;
      case 'summary': if (o.summary && !this.titulo) this.titulo = o.summary; return out;
      case 'last-prompt': if (o.lastPrompt) this.ultimoPrompt = o.lastPrompt; return out;
      case 'queue-operation': if (o.operation === 'enqueue') this.encolados++; return out;
      case 'system':
        if (o.subtype === 'compact_boundary') { this.compactaciones++; this.uso = null; }
        if (o.subtype === 'compact_boundary') out.push(this.agregar({ id: o.uuid || 'c' + this.items.length, k: 'aviso', texto: 'La conversación se resumió para seguir trabajando', ts: o.timestamp }));
        return out;
      case 'user': case 'assistant': break;
      default: return out;
    }
    if (o.type === "assistant" && o.message && o.message.model && o.message.model !== "<synthetic>") { this.modelo = o.message.model; if (o.effort) this.esfuerzo = o.effort; }
    if (o.type === 'assistant' && !o.isSidechain && o.message && o.message.usage && o.message.model !== '<synthetic>') {
      const u = o.message.usage;
      const t = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
      if (t > 0) this.uso = t;
    }
    if ((o.isSidechain && !this.sidechain) || o.isMeta || o.isCompactSummary || o.isVisibleInTranscriptOnly) return out;
    const msg = o.message || {};
    const contenido = msg.content;
    const ts = o.timestamp;

    if (o.type === 'user') {
      if (typeof contenido === 'string') {
        const { texto, notas } = limpiarUsuario(contenido);
        if (texto || notas.length) { out.push(this.agregar({ id: o.uuid, k: 'yo', texto: corta(texto, MAX_TEXTO), notas, ts })); this.nuevoTurno(ts); }
        return out;
      }
      if (!Array.isArray(contenido)) return out;
      let texto = ''; let imagenes = 0; const notas = [];
      for (const c of contenido) {
        if (c.type === 'text') { const r = limpiarUsuario(c.text); if (r.texto) texto += (texto ? '\n\n' : '') + r.texto; notas.push(...r.notas); }
        else if (c.type === 'image') imagenes++;
        else if (c.type === 'tool_result') {
          const idItem = this.herramientas.get(c.tool_use_id);
          if (idItem === undefined) continue;
          const prev = this.items[this.porId.get(idItem)];
          if (!prev) continue;
          const salida = textoDeResultado(c.content);
          const it = { ...prev, estado: c.is_error ? 'error' : 'ok', salida: corta(salida, MAX_SALIDA) };
          if (/^The user doesn't want to proceed|Permission .*denied|was denied/i.test(salida)) it.estado = 'rechazada';
          out.push(this.agregar(it));
        }
      }
      if (imagenes) notas.push(imagenes === 1 ? 'Imagen adjunta' : `${imagenes} imágenes adjuntas`);
      if (texto || (notas.length && !contenido.some((c) => c.type === 'tool_result'))) {
        if (/^\[Request interrupted by user/.test(texto)) out.push(this.agregar({ id: o.uuid, k: 'aviso', texto: 'Interrumpido por el usuario', ts }));
        else { out.push(this.agregar({ id: o.uuid, k: 'yo', texto: corta(texto, MAX_TEXTO), notas, ts })); this.nuevoTurno(ts); }
      }
      return out;
    }

    // assistant: cada bloque se guarda como un item propio.
    if (!Array.isArray(contenido)) return out;
    contenido.forEach((c, idx) => {
      const id = (o.uuid || msg.id || 'a' + this.items.length) + ':' + idx;
      if (c.type === 'text' && c.text && c.text.trim()) {
        if (/^No response requested\.?$/.test(c.text.trim())) return;
        out.push(this.agregar({ id, k: 'claude', texto: corta(c.text, MAX_TEXTO), ts }));
      } else if (c.type === 'tool_use') {
        const it = this.agregar({ id, k: 'tool', nombre: c.name, etiqueta: etiquetaHerramienta(c.name, c.input), detalle: detalleHerramienta(c.name, c.input), estado: 'pend', ts });
        this.herramientas.set(c.id, id);
        this.acciones++;
        if (c.name === 'TodoWrite' && c.input && Array.isArray(c.input.todos)) this.tareas = resumenTareas(c.input.todos);
        out.push(it);
      }
    });
    return out;
  }

  nuevoTurno(ts) { this.turnoDesde = ts || new Date().toISOString(); this.acciones = 0; }

  // Porcentaje del contexto usado, contado hasta el punto en que Claude Code resume solo.
  contexto() {
    if (!this.uso) return null;
    const limite = limiteContexto(this.modelo);
    return { tokens: this.uso, limite, pct: Math.min(99, Math.round((this.uso / limite) * 100)) };
  }

  // Todo lo que muestra el panel «Estado» del teléfono. Sale de archivos locales: no gasta tokens.
  estado() {
    const c = this.costo || {};
    const porModelo = Object.entries(c.modelUsage || {}).map(([m, u]) => ({
      modelo: m,
      entrada: (u.inputTokens || 0) + (u.cacheReadInputTokens || 0) + (u.cacheCreationInputTokens || 0),
      salida: u.outputTokens || 0,
      costo: u.costUSD || 0,
    }));
    return {
      modelo: this.modelo, esfuerzo: this.esfuerzo, modo: this.modo, version: this.version,
      cwd: this.cwd, inicio: this.inicio, compactaciones: this.compactaciones,
      contexto: this.contexto(), tareas: this.tareas,
      costo: this.costo ? c.totalCostUSD || 0 : null,
      duracion: c.totalDuration || null, duracionApi: c.totalAPIDuration || null,
      lineas: this.costo ? { mas: c.totalLinesAdded || 0, menos: c.totalLinesRemoved || 0 } : null,
      porModelo,
      mensajes: this.items.filter((i) => i.k === 'yo').length,
      herramientas: this.items.filter((i) => i.k === 'tool').length,
    };
  }

  // Último texto útil para la vista previa en la lista.
  vistaPrevia() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.k === 'claude' || it.k === 'yo') return { k: it.k, texto: corta(sinMarkdown(it.texto).replace(/\s+/g, ' '), 160), ts: it.ts };
      if (it.k === 'tool') return { k: 'tool', texto: it.etiqueta, ts: it.ts };
    }
    return null;
  }
}

// Busca el archivo de una sesión en las carpetas de proyectos.
function rutaTranscript(sessionId, cwd) {
  if (cwd) {
    const nombre = String(cwd).replace(/[^a-zA-Z0-9]/g, '-');
    const p = path.join(DIR_PROYECTOS, nombre, sessionId + '.jsonl');
    if (fs.existsSync(p)) return p;
  }
  try {
    for (const d of fs.readdirSync(DIR_PROYECTOS)) {
      const p = path.join(DIR_PROYECTOS, d, sessionId + '.jsonl');
      if (fs.existsSync(p)) return p;
    }
  } catch {}
  return null;
}

class Sesiones extends EventEmitter {
  constructor() {
    super();
    this.vivas = new Map();      // sessionId -> info
    this.convs = new Map();      // archivo -> Conversacion
    this.firma = '';
  }

  start() {
    this.escanear();
    this.timer = setInterval(() => this.escanear(), 1500);
  }
  stop() { clearInterval(this.timer); }

  conversacion(archivo, opts) {
    let c = this.convs.get(archivo);
    if (c) { this.convs.delete(archivo); this.convs.set(archivo, c); return c; } // la más usada queda al final
    c = new Conversacion(archivo, opts);
    this.convs.set(archivo, c);
    // Además de las pestañas abiertas, solo se guardan en memoria las últimas conversaciones consultadas.
    const vivas = new Set([...this.vivas.values()].map((v) => v.archivo));
    let sobran = this.convs.size - vivas.size - MAX_CONSULTADAS;
    for (const k of this.convs.keys()) {
      if (sobran <= 0) break;
      if (k !== archivo && !vivas.has(k)) { this.convs.delete(k); sobran--; }
    }
    return c;
  }

  // ---------- Agentes (subagentes) de una pestaña ----------
  dirAgentes(sessionId) {
    const archivo = this.vivas.get(sessionId)?.archivo || rutaTranscript(sessionId);
    return archivo ? path.join(archivo.replace(/\.jsonl$/, ""), "subagents") : null;
  }

  agentes(sessionId) {
    const dir = this.dirAgentes(sessionId);
    if (!dir) return [];
    let fsList = [];
    try { fsList = fs.readdirSync(dir).filter((f) => f.endsWith(".meta.json")); } catch { return []; }
    const out = [];
    for (const f of fsList) {
      const id = f.replace(/^agent-/, "").replace(/\.meta\.json$/, "");
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch {}
      let mtime = 0;
      try { mtime = fs.statSync(path.join(dir, "agent-" + id + ".jsonl")).mtimeMs; } catch {}
      // Sin la marca de terminado y con actividad reciente = sigue trabajando.
      const activo = meta.finished !== true && Date.now() - mtime < 30 * 60e3;
      out.push({ id, descripcion: meta.description || "Agente", tipo: meta.agentType || "", modelo: meta.resolvedModel || meta.pickedEffortModel || meta.model || "", fondo: meta.requestShape === "background", activo, mtime });
    }
    out.sort((a, b) => (b.activo - a.activo) || (b.mtime - a.mtime));
    return out.slice(0, 60);
  }

  abrirAgente(sessionId, agentId) {
    const dir = this.dirAgentes(sessionId);
    if (!dir || !/^[A-Za-z0-9_-]+$/.test(agentId)) return null;
    const archivo = path.join(dir, "agent-" + agentId + ".jsonl");
    if (!fs.existsSync(archivo)) return null;
    const c = this.conversacion(archivo, { sidechain: true });
    c.leer();
    return c;
  }

  // Abre (y lee lo nuevo) la conversación de una sesión, viva o reciente.
  abrir(sessionId) {
    const info = this.vivas.get(sessionId);
    const archivo = info?.archivo || rutaTranscript(sessionId);
    if (!archivo) return null;
    const c = this.conversacion(archivo);
    const nuevos = c.leer();
    if (nuevos.length) this.emit('items', sessionId, nuevos);
    return c;
  }

  escanear() {
    let archivos = [];
    try { archivos = fs.readdirSync(DIR_SESIONES).filter((f) => /^\d+\.json$/.test(f)); } catch {}
    const ahora = new Map();
    for (const f of archivos) {
      let s;
      try { s = JSON.parse(fs.readFileSync(path.join(DIR_SESIONES, f), 'utf8')); } catch { continue; }
      if (!s.sessionId || !s.pid || !vivo(s.pid)) continue;
      if (s.kind && s.kind !== 'interactive') continue;
      const previa = this.vivas.get(s.sessionId);
      const archivo = previa?.archivo && fs.existsSync(previa.archivo) ? previa.archivo : rutaTranscript(s.sessionId, s.cwd);
      ahora.set(s.sessionId, {
        id: s.sessionId, pid: s.pid, cwd: s.cwd, proyecto: base(s.cwd) || s.cwd,
        estado: s.status || 'idle', entrada: s.entrypoint || '', inicio: s.startedAt, actualizado: s.statusUpdatedAt || s.updatedAt,
        archivo,
      });
    }
    const cerradas = [...this.vivas].filter(([id]) => !ahora.has(id));
    this.vivas = ahora;
    // Lee lo nuevo de cada conversación abierta.
    for (const [id, info] of ahora) {
      if (!info.archivo) continue;
      const c = this.conversacion(info.archivo);
      const encoladosAntes = c.encolados;
      const nuevos = c.leer();
      if (nuevos.length) this.emit('items', id, nuevos);
      if (c.encolados > encoladosAntes) this.emit('encolado', id);
      info.titulo = c.titulo || corta(c.ultimoPrompt, 80) || null;
      info.vista = c.vistaPrevia();
      info.mtime = c.mtime;
      info.modelo = c.modelo;
      info.esfuerzo = c.esfuerzo;
      info.contexto = c.contexto();
      info.tareas = c.tareas;
      info.turno = c.turnoDesde ? { desde: c.turnoDesde, acciones: c.acciones } : null;
      const ags = this.agentes(id);
      info.agentes = ags.length;
      info.agentesActivos = ags.filter((a) => a.activo).length;
    }
    // Libera las conversaciones de pestañas cerradas (salvo que alguien las esté mirando).
    for (const [id, info] of cerradas) this.emit('cerrada', id, info);
    const firma = JSON.stringify([...ahora.values()].map((s) => [s.id, s.estado, s.titulo, s.vista?.texto, s.mtime, s.modelo, s.esfuerzo, s.agentes, s.agentesActivos, s.contexto?.pct, s.tareas?.hechas, s.tareas?.total, s.tareas?.actual, s.turno?.acciones]));
    if (firma !== this.firma) { this.firma = firma; this.emit('cambio'); }
  }

  lista() { return [...this.vivas.values()].map(({ archivo, pid, ...s }) => s); }
  viva(id) { return this.vivas.get(id) || null; }

  // Datos del panel «Estado» de una conversación (abierta o cerrada).
  estado(sessionId) {
    const c = this.abrir(sessionId);
    if (!c) return null;
    const info = this.vivas.get(sessionId);
    return { ...c.estado(), abierta: !!info, titulo: c.titulo || corta(c.ultimoPrompt, 80) || null };
  }

  // Carpetas de proyecto usadas hace poco que siguen existiendo (para abrirlas en VS Code).
  proyectos(dias = 30, max = 25) {
    const vistos = new Map();
    for (const r of this.recientes(dias, 200)) {
      if (!r.cwd || vistos.has(r.cwd.toLowerCase())) continue;
      if (!existeCarpeta(r.cwd)) continue;
      vistos.set(r.cwd.toLowerCase(), { cwd: r.cwd, nombre: base(r.cwd), mtime: r.mtime });
      if (vistos.size >= max) break;
    }
    return [...vistos.values()];
  }

  // ¿Es una carpeta que aparece en alguna conversación? (para no abrir rutas arbitrarias)
  carpetaConocida(cwd) {
    if (!cwd || !existeCarpeta(cwd)) return false;
    const nombre = String(cwd).replace(/[^a-zA-Z0-9]/g, '-');
    try { return fs.readdirSync(DIR_PROYECTOS).some((d) => d.toLowerCase() === nombre.toLowerCase()); } catch { return false; }
  }

  // Comandos de barra que se pueden mandar a una pestaña: los de Claude Code más los skills y comandos propios.
  comandos(cwd) {
    const out = [
      { nombre: 'status', descripcion: 'Estado de la conversación: modelo, contexto, costo', local: true },
      { nombre: 'compact', descripcion: 'Resumir la conversación para liberar contexto (gasta tokens)', tokens: true },
      { nombre: 'clear', descripcion: 'Empezar de cero en esta pestaña (no gasta tokens)' },
      { nombre: 'model', descripcion: 'Cambiar el modelo de esta pestaña (no gasta tokens)', arg: true },
    ];
    const vistos = new Set(out.map((c) => c.nombre));
    const sumar = (nombre, descripcion, tipo) => {
      if (!nombre || vistos.has(nombre)) return;
      vistos.add(nombre);
      out.push({ nombre, descripcion: corta(descripcion || '', 140), tipo, tokens: true });
    };
    const raices = [CLAUDE];
    if (cwd && existeCarpeta(cwd)) raices.push(path.join(cwd, '.claude'));
    for (const r of raices) {
      for (const d of listar(path.join(r, 'skills'))) {
        const md = path.join(r, 'skills', d, 'SKILL.md');
        const fm = frontmatter(md);
        if (fm) sumar(fm.name || d, fm.description, 'skill');
      }
      for (const f of listar(path.join(r, 'commands'))) {
        if (!f.endsWith('.md')) continue;
        const fm = frontmatter(path.join(r, 'commands', f)) || {};
        sumar(f.replace(/\.md$/, ''), fm.description, 'comando');
      }
    }
    return out.slice(0, 80);
  }

  // Conversaciones de los últimos días (aunque la pestaña esté cerrada), solo para leer.
  recientes(dias = 7, max = 40) {
    const limite = Date.now() - dias * 864e5;
    const out = [];
    let dirs = [];
    try { dirs = fs.readdirSync(DIR_PROYECTOS); } catch {}
    for (const d of dirs) {
      const dir = path.join(DIR_PROYECTOS, d);
      let fsList = [];
      try { fsList = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
      for (const f of fsList) {
        const p = path.join(dir, f);
        let st; try { st = fs.statSync(p); } catch { continue; }
        if (st.mtimeMs < limite || st.size < 2000) continue;
        out.push({ id: f.replace(/\.jsonl$/, ''), archivo: p, mtime: st.mtimeMs, dir: d });
      }
    }
    out.sort((a, b) => b.mtime - a.mtime);
    return out.slice(0, max).map((r) => {
      const meta = leerMeta(r.archivo);
      return { id: r.id, titulo: meta.titulo || 'Sin título', proyecto: base(meta.cwd) || r.dir, cwd: meta.cwd, mtime: r.mtime, viva: this.vivas.has(r.id) };
    });
  }
}

function existeCarpeta(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }
function listar(dir) { try { return fs.readdirSync(dir); } catch { return []; } }

// Lee name y description del encabezado --- de un .md (solo los primeros 4 KB).
function frontmatter(archivo) {
  let txt;
  try {
    const fd = fs.openSync(archivo, 'r');
    try { const b = Buffer.alloc(4096); const n = fs.readSync(fd, b, 0, 4096, 0); txt = b.toString('utf8', 0, n); }
    finally { fs.closeSync(fd); }
  } catch { return null; }
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(txt);
  const out = {};
  if (!m) return out;
  for (const l of m[1].split(/\r?\n/)) {
    const k = /^(name|description):\s*(.*)$/.exec(l);
    if (k) out[k[1]] = k[2].replace(/^["']|["']$/g, '').trim();
  }
  return out;
}

// Título y carpeta leyendo solo el final y el principio del archivo.
function leerMeta(archivo) {
  const out = { titulo: null, cwd: null };
  try {
    const st = fs.statSync(archivo);
    const fd = fs.openSync(archivo, 'r');
    try {
      const n = Math.min(st.size, 512 * 1024);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, st.size - n);
      const lineas = buf.toString('utf8').split('\n');
      let propio = null;
      for (let i = lineas.length - 1; i >= 0 && !propio; i--) {
        const l = lineas[i];
        if (l.includes('"custom-title"')) { try { propio = JSON.parse(l).customTitle || null; } catch {} }
        else if (out.titulo) continue;
        else if (l.includes('"ai-title"')) { try { out.titulo = JSON.parse(l).aiTitle; } catch {} }
        else if (l.includes('"last-prompt"')) { try { out.titulo = corta(JSON.parse(l).lastPrompt, 80); } catch {} }
      }
      if (propio) out.titulo = propio;
      // La carpeta del proyecto es la del principio (después Claude puede hacer cd a otras).
      const m0 = Math.min(st.size, 128 * 1024);
      const cab = Buffer.alloc(m0);
      fs.readSync(fd, cab, 0, m0, 0);
      const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(cab.toString('utf8'));
      if (m) { try { out.cwd = JSON.parse('"' + m[1] + '"'); } catch {} }
    } finally { fs.closeSync(fd); }
  } catch {}
  return out;
}

module.exports = { Sesiones, etiquetaHerramienta, detalleHerramienta, sinMarkdown, CLAUDE };
