import { useEffect, useState } from 'react';
import { ArrowLeft, Monitor, Bell, BatteryCharging, Type, Moon, Sun, Vibrate, Unlink, Minus, Plus } from 'lucide-react';
import { useEstado, setModo, olvidarPc } from '../conexion';
import { toque, servicio, ajustesBateria, bateriaLibre, getVibrar, setVibrar, nativo } from '../nativo';
import { getLectura, setLectura, TAMANOS, getTema, setTema, getNotificaciones, setNotificaciones } from '../preferencias';

const MODOS = [
  { k: 'auto', t: 'Si no estoy en el PC', d: 'Cuando no tocas el teclado ni el ratón (o usas esta app), los permisos y avisos llegan aquí. Al volver al PC salen en VS Code.' },
  { k: 'siempre', t: 'Siempre', d: 'Los permisos y avisos llegan siempre aquí, también si estás en el PC.' },
  { k: 'nunca', t: 'Nunca', d: 'Los permisos salen en VS Code. Puedes leer y escribir desde aquí igual.' },
];
const NOMBRE_TAM = { s: 'Pequeña', m: 'Normal', l: 'Grande', xl: 'Muy grande' };

export default function Ajustes({ volver }) {
  const { pc, modo, status } = useEstado();
  const [lectura, setLect] = useState(getLectura());
  const [tema, setT] = useState(getTema());
  const [notif, setNotif] = useState(getNotificaciones());
  const [vibrar, setVib] = useState(getVibrar());
  const [bateria, setBateria] = useState(true);
  useEffect(() => { bateriaLibre().then(setBateria); const f = () => bateriaLibre().then(setBateria); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  const umbral = modo?.umbralMin || 2;

  return (
    <div className="pantalla">
      <header className="cab">
        <button className="icono" aria-label="Volver" onClick={volver}><ArrowLeft size={22} /></button>
        <h1 className="grow">Ajustes</h1>
      </header>
      <div className="scroll ajustes">
        <section>
          <h2 className="seccion">Permisos al teléfono</h2>
          <div className="opciones-modo">
            {MODOS.map((m) => (
              <button key={m.k} className={'modo-op' + (modo?.modo === m.k ? ' on' : '')} disabled={status !== 'online'} onClick={() => { toque(); setModo(m.k); }}>
                <span className="marca">{modo?.modo === m.k && <i />}</span>
                <span className="grow"><b>{m.t}</b><small>{m.d}</small></span>
              </button>
            ))}
          </div>
          {modo?.modo === 'auto' && (
            <div className="ajuste">
              <Monitor size={19} />
              <span className="grow"><b>Fuera del PC tras</b><small>minutos sin usar el teclado ni el ratón</small></span>
              <span className="contador">
                <button aria-label="Menos" onClick={() => setModo(modo.modo, Math.max(1, umbral - 1))}><Minus size={16} /></button>
                <b>{umbral}</b>
                <button aria-label="Más" onClick={() => setModo(modo.modo, Math.min(60, umbral + 1))}><Plus size={16} /></button>
              </span>
            </div>
          )}
        </section>

        <section>
          <h2 className="seccion">Avisos</h2>
          <label className="ajuste">
            <Bell size={19} />
            <span className="grow"><b>Notificaciones</b><small>Permisos, preguntas y cuando Claude termina, aunque la app esté cerrada</small></span>
            <Interruptor on={notif} cambiar={(v) => { setNotif(v); setNotificaciones(v); servicio(v ? pc : null); }} />
          </label>
          {nativo && notif && !bateria && (
            <button className="ajuste aviso-bat" onClick={() => { toque(); ajustesBateria(); }}>
              <BatteryCharging size={19} />
              <span className="grow"><b>Permitir en segundo plano</b><small>Sin esto el teléfono puede cerrar Puente y no te llegarán los avisos. Toca y elige "Sin restricciones".</small></span>
            </button>
          )}
          <label className="ajuste">
            <Vibrate size={19} />
            <span className="grow"><b>Vibrar al tocar</b></span>
            <Interruptor on={vibrar} cambiar={(v) => { setVib(v); setVibrar(v); }} />
          </label>
        </section>

        <section>
          <h2 className="seccion">Lectura</h2>
          <div className="ajuste">
            <Type size={19} />
            <span className="grow"><b>Tamaño de letra</b><small>{NOMBRE_TAM[lectura]}</small></span>
            <span className="tamanos">
              {TAMANOS.map((t) => <button key={t} className={lectura === t ? 'on' : ''} onClick={() => { toque(); setLectura(t); setLect(t); }} style={{ fontSize: { s: 13, m: 15, l: 17, xl: 19 }[t] }}>A</button>)}
            </span>
          </div>
          <label className="ajuste">
            {tema === 'claro' ? <Sun size={19} /> : <Moon size={19} />}
            <span className="grow"><b>Tema claro</b><small>Más cómodo de día</small></span>
            <Interruptor on={tema === 'claro'} cambiar={(v) => { const n = v ? 'claro' : 'oscuro'; setT(n); setTema(n); }} />
          </label>
        </section>

        <section>
          <h2 className="seccion">PC</h2>
          <div className="ajuste">
            <Monitor size={19} />
            <span className="grow"><b>{pc?.name}</b><small>{pc?.host}:{pc?.port}</small></span>
          </div>
          <button className="ajuste peligro" onClick={() => { if (confirm('¿Desconectar este teléfono del PC? Tendrás que emparejarlo de nuevo.')) olvidarPc(); }}>
            <Unlink size={19} /><span className="grow"><b>Desconectar del PC</b></span>
          </button>
        </section>
        <p className="version">Puente {__APP_VERSION__}</p>
      </div>
    </div>
  );
}

function Interruptor({ on, cambiar }) {
  return (
    <span className={'switch' + (on ? ' on' : '')}>
      <input type="checkbox" checked={on} onChange={(e) => { toque(); cambiar(e.target.checked); }} />
      <i />
    </span>
  );
}
