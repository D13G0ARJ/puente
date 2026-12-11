'use strict';
// Instala / quita los hooks de Puente en la configuración de Claude Code (~/.claude/settings.json).
// Solo toca las entradas de Puente; el resto del archivo queda igual. Guarda una copia antes del primer cambio.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { CLAUDE } = require('./sesiones');

const AJUSTES = path.join(CLAUDE, 'settings.json');
const MARCA = 'puente-hook.cjs';
const ESPERA = 86400;  // permisos y preguntas: esperan tu respuesta en el teléfono (Puente los suelta antes si no hay teléfono)
const RAPIDO = 10;     // fin y avisos: Puente responde al instante; esto es solo un tope por si algo se cuelga
const CAP_VIEJO = 'CLAUDE_CODE_STOP_HOOK_BLOCK_CAP'; // lo ponían versiones anteriores de Puente; ya no hace falta

// Copia el hook a una ruta fija (no cambia aunque se reinstale la app) junto con su secreto.
function prepararHook(dirDatos, origen) {
  fs.mkdirSync(dirDatos, { recursive: true });
  const destino = path.join(dirDatos, MARCA);
  const nuevo = fs.readFileSync(origen);
  let actual = null;
  try { actual = fs.readFileSync(destino); } catch {}
  if (!actual || !actual.equals(nuevo)) fs.writeFileSync(destino, nuevo);
  const archSecreto = path.join(dirDatos, 'secreto');
  let secreto = '';
  try { secreto = fs.readFileSync(archSecreto, 'utf8').trim(); } catch {}
  if (!secreto) { secreto = crypto.randomBytes(24).toString('base64url'); fs.writeFileSync(archSecreto, secreto); }
  return { ruta: destino, secreto };
}

function comando(ruta, evento) {
  return `node "${ruta.replace(/\\/g, '/')}" ${evento}`;
}

function leer(archivo) {
  if (!fs.existsSync(archivo)) return {};
  const txt = fs.readFileSync(archivo, 'utf8');
  if (!txt.trim()) return {};
  return JSON.parse(txt); // si no es JSON válido, lanza: no tocamos un archivo que no entendemos
}

function esNuestro(grupo) {
  return Array.isArray(grupo?.hooks) && grupo.hooks.some((h) => String(h.command || '').includes(MARCA));
}

function quitarNuestros(cfg) {
  if (!cfg.hooks) return;
  for (const ev of Object.keys(cfg.hooks)) {
    if (!Array.isArray(cfg.hooks[ev])) continue;
    cfg.hooks[ev] = cfg.hooks[ev].filter((g) => !esNuestro(g));
    if (!cfg.hooks[ev].length) delete cfg.hooks[ev];
  }
  if (!Object.keys(cfg.hooks).length) delete cfg.hooks;
}

function escribir(archivo, cfg) {
  const tmp = archivo + '.puente.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2) + '\n');
  fs.renameSync(tmp, archivo);
}

function instalar(rutaHook, archivo = AJUSTES) {
  const cfg = leer(archivo);
  const copia = archivo + '.antes-de-puente';
  if (fs.existsSync(archivo) && !fs.existsSync(copia)) fs.copyFileSync(archivo, copia);
  quitarNuestros(cfg);
  cfg.hooks = cfg.hooks || {};
  const add = (ev, grupo) => { (cfg.hooks[ev] = cfg.hooks[ev] || []).push(grupo); };
  const h = (evento, timeout = ESPERA) => [{ type: 'command', command: comando(rutaHook, evento), timeout }];
  add('PermissionRequest', { matcher: '*', hooks: h('permiso') });
  add('PreToolUse', { matcher: 'AskUserQuestion', hooks: h('pregunta') });
  add('Stop', { hooks: h('fin', RAPIDO) });
  add('Notification', { matcher: 'permission_prompt', hooks: h('aviso', RAPIDO) });
  quitarCapViejo(cfg);
  escribir(archivo, cfg);
  return estado(archivo);
}

function desinstalar(archivo = AJUSTES) {
  const cfg = leer(archivo);
  quitarNuestros(cfg);
  quitarCapViejo(cfg);
  escribir(archivo, cfg);
  return estado(archivo);
}

// Versiones anteriores dejaban que un hook Stop bloqueara el final hasta 1000 veces seguidas.
function quitarCapViejo(cfg) {
  if (cfg.env && cfg.env[CAP_VIEJO] === '1000') {
    delete cfg.env[CAP_VIEJO];
    if (!Object.keys(cfg.env).length) delete cfg.env;
  }
}

// ¿Los hooks instalados son de una versión anterior de Puente (otra ruta, otros tiempos)?
function anticuados(rutaHook, archivo = AJUSTES) {
  try {
    const cfg = leer(archivo);
    if (!estado(archivo).instalado) return false;
    if (cfg.env && cfg.env[CAP_VIEJO] === '1000') return true;
    const nuestros = Object.values(cfg.hooks || {}).flat().filter(esNuestro).flatMap((g) => g.hooks);
    return nuestros.some((h) => !String(h.command).includes(rutaHook.replace(/\\/g, '/')) ||
      (/ (fin|aviso)$/.test(h.command) && h.timeout !== RAPIDO));
  } catch { return false; }
}

function estado(archivo = AJUSTES) {
  try {
    const cfg = leer(archivo);
    const evs = Object.entries(cfg.hooks || {}).filter(([, gs]) => Array.isArray(gs) && gs.some(esNuestro)).map(([ev]) => ev);
    return { instalado: evs.includes('Stop') && evs.includes('PermissionRequest'), eventos: evs, archivo };
  } catch (e) {
    return { instalado: false, eventos: [], archivo, error: 'No se pudo leer ' + archivo + ': ' + e.message };
  }
}

// Modelo con el que arrancan las pestañas nuevas (clave "model" de settings.json).
function modeloNuevas(valor, archivo = AJUSTES) {
  const cfg = leer(archivo);
  if (valor === undefined) return cfg.model || null;
  if (valor) cfg.model = String(valor); else delete cfg.model;
  escribir(archivo, cfg);
  return cfg.model || null;
}

module.exports = { prepararHook, instalar, desinstalar, estado, anticuados, modeloNuevas, AJUSTES };
