// Preferencias de lectura guardadas en el teléfono.
export const TAMANOS = ['s', 'm', 'l', 'xl'];
const PX = { s: 15, m: 16.5, l: 18.5, xl: 21 };

export function getLectura() { const v = localStorage.getItem('puente.lectura'); return TAMANOS.includes(v) ? v : 'm'; }
export function setLectura(v) { localStorage.setItem('puente.lectura', v); aplicar(); }
export function getTema() { return localStorage.getItem('puente.tema') === 'claro' ? 'claro' : 'oscuro'; }
export function setTema(v) { localStorage.setItem('puente.tema', v); aplicar(); }
export function getNotificaciones() { return localStorage.getItem('puente.notif') !== '0'; }
export function setNotificaciones(v) { localStorage.setItem('puente.notif', v ? '1' : '0'); }

export function aplicar() {
  const r = document.documentElement;
  r.style.setProperty('--lectura', PX[getLectura()] + 'px');
  r.dataset.tema = getTema();
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = getTema() === 'claro' ? '#f6f5f1' : '#0d0e12';
}
