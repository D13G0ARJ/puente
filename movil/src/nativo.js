// Puente con el plugin nativo de Android (PuentePlugin.java). En el navegador usa respaldos inofensivos.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const Nativo = registerPlugin('Puente');
export const nativo = Capacitor.isNativePlatform();

export async function descubrir(ms = 1600) {
  if (!nativo) return [];
  try { return (await Nativo.discover({ timeout: ms })).pcs || []; } catch { return []; }
}

export async function nombreDispositivo() {
  if (!nativo) return 'Navegador';
  try { return (await Nativo.deviceName()).name || 'Teléfono'; } catch { return 'Teléfono'; }
}

let vibrar = localStorage.getItem('puente.vibrar') !== '0';
export function setVibrar(v) { vibrar = v; localStorage.setItem('puente.vibrar', v ? '1' : '0'); }
export function getVibrar() { return vibrar; }
export function toque(fuerte = false) {
  if (!vibrar) return;
  if (nativo) Haptics.impact({ style: fuerte ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
  else if (navigator.vibrate) navigator.vibrate(fuerte ? 18 : 8);
}

// Servicio de notificaciones: mantiene su propia conexión con el PC aunque la app esté cerrada.
export async function servicio(pc) {
  if (!nativo) return;
  try {
    if (pc && pc.clave) await Nativo.startService({ host: pc.host, port: pc.port || 8795, dev: pc.dev, clave: pc.clave, name: pc.name || 'PC' });
    else await Nativo.stopService();
  } catch {}
}
export async function servicioActivo() {
  if (!nativo) return false;
  try { return (await Nativo.serviceState()).active; } catch { return false; }
}

// La app le dice al servicio si está en pantalla (para no duplicar avisos).
export async function enPantalla(si) {
  if (!nativo) return;
  try { await Nativo.setForeground({ on: !!si }); } catch {}
}

// Al tocar una notificación se abre la conversación correspondiente.
export async function sesionPendiente() {
  if (!nativo) return null;
  try { return (await Nativo.getPendingOpen()).sesion || null; } catch { return null; }
}
export function alAbrirSesion(cb) {
  if (!nativo) return () => {};
  const h = Nativo.addListener('abrirSesion', (e) => cb(e.sesion));
  return () => { h.then((x) => x.remove()); };
}

export async function borrarAviso(id) {
  if (!nativo) return;
  try { await Nativo.cancelNotification({ id }); } catch {}
}

export async function pantallaEncendida(on) {
  if (!nativo) return;
  try { await Nativo.keepAwake({ on: !!on }); } catch {}
}

export async function ajustesBateria() {
  if (!nativo) return;
  try { await Nativo.batterySettings(); } catch {}
}
export async function bateriaLibre() {
  if (!nativo) return true;
  try { return (await Nativo.batteryState()).unrestricted; } catch { return true; }
}

export async function dictar() {
  if (!nativo) return null;
  try { return (await Nativo.voice({ prompt: 'Dile algo a Claude' })).text || null; } catch { return null; }
}
