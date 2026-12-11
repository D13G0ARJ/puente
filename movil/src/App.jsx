import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { useEstado, connect, reconnectNow, presencia, onToast, getState } from './conexion';
import { servicio, enPantalla, sesionPendiente, alAbrirSesion } from './nativo';
import { getNotificaciones } from './preferencias';
import Conectar from './pantallas/Conectar';
import Pestanas from './pantallas/Pestanas';
import Conversacion from './pantallas/Conversacion';
import Ajustes from './pantallas/Ajustes';

export default function App() {
  const { pc } = useEstado();
  const [vista, setVista] = useState({ p: 'pestanas' }); // pestanas | conv(id) | ajustes
  const [toastTxt, setToast] = useState('');
  const vistaRef = useRef(vista);
  vistaRef.current = vista;

  // Conexión y servicio de avisos.
  useEffect(() => {
    if (!pc?.clave) return;
    connect();
    if (getNotificaciones()) servicio(pc);
  }, [pc?.clave, pc?.host]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si la app está en pantalla, el PC lo sabe (estás "fuera del PC") y el servicio no duplica avisos.
  useEffect(() => {
    const f = () => {
      const v = document.visibilityState === 'visible';
      presencia(v);
      enPantalla(v);
      if (v) reconnectNow();
    };
    f();
    document.addEventListener('visibilitychange', f);
    const t = setInterval(() => { if (document.visibilityState === 'visible') presencia(true); }, 30000);
    return () => { document.removeEventListener('visibilitychange', f); clearInterval(t); };
  }, []);

  // Tocar una notificación abre su conversación.
  useEffect(() => {
    sesionPendiente().then((s) => { if (s) setVista({ p: 'conv', id: s }); });
    return alAbrirSesion((s) => { if (s) setVista({ p: 'conv', id: s }); });
  }, []);

  // Botón atrás de Android.
  useEffect(() => {
    const h = CapApp.addListener('backButton', () => {
      const v = vistaRef.current;
      if (v.p === 'conv' && v.agente) setVista({ p: 'conv', id: v.id });
      else if (v.p !== 'pestanas') setVista({ p: 'pestanas' });
      else CapApp.minimizeApp();
    });
    return () => { h.then((x) => x.remove()); };
  }, []);

  useEffect(() => onToast((t) => { setToast(t); clearTimeout(window.__toastT); window.__toastT = setTimeout(() => setToast(''), 3200); }), []);

  if (!pc?.clave) return <Conectar />;

  return (
    <>
      {vista.p === 'pestanas' && <Pestanas abrir={(id) => setVista({ p: 'conv', id })} ajustes={() => setVista({ p: 'ajustes' })} />}
      {vista.p === 'conv' && <Conversacion key={vista.id + (vista.agente?.id || '')} id={vista.id} agente={vista.agente} volver={() => setVista(vista.agente ? { p: 'conv', id: vista.id } : { p: 'pestanas' })} abrirAgente={(ag) => setVista({ p: 'conv', id: vista.id, agente: ag })} />}
      {vista.p === 'ajustes' && <Ajustes volver={() => setVista({ p: 'pestanas' })} />}
      {toastTxt && <div className="toast" role="status">{toastTxt}</div>}
    </>
  );
}

export { getState };
