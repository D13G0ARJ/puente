'use strict';
const $ = (id) => document.getElementById(id);
const P = window.puente;

const ICO = {
  ok: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  warn: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
};
const NOTAS = {
  auto: 'Si no tocas el teclado ni el ratón durante un rato (o estás usando la app del teléfono), los permisos y avisos llegan al teléfono. Al volver al PC salen en VS Code.',
  siempre: 'Los permisos y avisos llegan siempre al teléfono, también si estás en el PC.',
  nunca: 'Los permisos salen en VS Code. Desde el teléfono puedes leer y escribir igual.',
};

let s = null;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hace = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };

function pintar(st) {
  s = st;
  $('version').textContent = 'v' + st.version;
  $('fatal').hidden = !st.fatal; $('fatal').textContent = st.fatal || '';

  const h = st.hooks || {};
  const conTel = st.devices.length > 0;
  let ico = 'ok', tit, sub;
  if (h.error) { ico = 'warn'; tit = 'No se pudo leer la configuración de Claude Code'; sub = h.error; }
  else if (!h.instalado) { ico = 'warn'; tit = 'Falta conectar Puente con Claude Code'; sub = 'Instala los hooks para recibir permisos y mandar mensajes desde el teléfono.'; }
  else if (!conTel) { ico = 'warn'; tit = 'Falta emparejar el teléfono'; sub = 'Abre la app Puente en el teléfono (misma red WiFi).'; }
  else { tit = st.phones.length ? `Conectado con ${st.phones.join(', ')}` : 'Listo'; sub = `${st.sesiones} pestaña${st.sesiones === 1 ? '' : 's'} de Claude abiertas${st.permisos ? ` · ${st.permisos} esperando tu respuesta` : ''}`; }
  $('heroIco').className = 'estado ' + ico; $('heroIco').innerHTML = ICO[ico];
  $('heroTit').textContent = tit; $('heroSub').textContent = sub;
  $('btnHooks').hidden = !!h.instalado || !!h.error;
  $('btnHooks').textContent = 'Instalar hooks';

  $('hooksEstado').innerHTML = h.instalado ? '<span class="pill ok">Instalados</span>' : '<span class="pill warn">Sin instalar</span>';
  $('btnQuitarHooks').hidden = !h.instalado;
  $('hooksNota').textContent = h.instalado
    ? 'Las pestañas que ya estaban abiertas antes de instalar necesitan recargarse: en VS Code, Ctrl+Shift+P → "Developer: Reload Window".'
    : 'Se añaden 4 hooks a ' + (h.archivo || 'settings.json') + ' (se guarda una copia antes). Si Puente está cerrado, Claude Code funciona igual que siempre.';
  $('nSesiones').textContent = st.sesiones;
  $('nPermisos').textContent = st.permisos;

  document.querySelectorAll('#modo button').forEach((b) => b.classList.toggle('on', b.dataset.m === st.modo));
  $('modoNota').textContent = NOTAS[st.modo] || '';
  $('presencia').innerHTML = st.presente ? '<span class="pill">Estás en el PC</span>' : '<span class="pill ok">Fuera del PC</span>';
  if (document.activeElement !== $('umbral')) $('umbral').value = st.umbralMin;

  $('direccion').textContent = (st.addresses || []).map((a) => `${a}`).join('  ·  ') || 'Sin red';
  $('conectado').textContent = st.phones.length ? st.phones.join(', ') : (st.servicio ? 'En segundo plano' : 'Nadie');
  $('dispositivos').innerHTML = st.devices.length
    ? st.devices.map((d) => `<div class="disp"><div class="grow"><b>${esc(d.name)}</b><small>Emparejado ${new Date(d.paired).toLocaleDateString()} · visto ${hace(d.lastSeen)}</small></div><button class="btn mini peligro" data-rev="${esc(d.id)}">Quitar</button></div>`).join('')
    : '<div class="vacio">Ningún teléfono emparejado todavía.</div>';
  $('nombre').textContent = st.name;
  $('autostart').checked = !!st.autostart;
}

$('btnHooks').onclick = async () => { const r = await P.instalarHooks(); if (r && r.error) alert(r.error); pintar(await P.status()); };
$('btnQuitarHooks').onclick = async () => { if (!confirm('¿Quitar los hooks de Puente de la configuración de Claude Code?')) return; const r = await P.quitarHooks(); if (r && r.error) alert(r.error); pintar(await P.status()); };
$('btnVerAjustes').onclick = () => P.abrirAjustes();
document.querySelectorAll('#modo button').forEach((b) => { b.onclick = () => P.setModo(b.dataset.m); });
$('umbral').onchange = () => P.setUmbral(Number($('umbral').value));
$('dispositivos').onclick = (e) => { const id = e.target.dataset?.rev; if (id && confirm('¿Quitar este teléfono? Tendrá que emparejarse de nuevo.')) P.revoke(id); };
$('autostart').onchange = (e) => P.setAutostart(e.target.checked);
$('btnNombre').onclick = async () => {
  const n = prompt('Nombre de este PC', s?.name || '');
  if (n !== null) { await P.setName(n); pintar(await P.status()); }
};

P.onStatus(pintar);
P.status().then(pintar);
setInterval(() => { if (s) P.status().then(pintar); }, 15000);
