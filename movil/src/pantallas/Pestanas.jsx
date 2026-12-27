import { useEffect, useState } from 'react';
import { Settings2, ChevronRight, History, ShieldQuestion, MessageCircleQuestion, Radio, Monitor, WifiOff, FolderClosed, MonitorUp, Plus } from 'lucide-react';
import { useEstado, pedirRecientes, reconnectNow, continuarEnPc } from '../conexion';
import { Estado, hace } from '../componentes';
import { toque } from '../nativo';
import { nombreModelo, HojaNueva } from '../hojas';

// Progreso de lo que está haciendo: la lista de tareas de Claude, o tiempo y acciones desde tu último mensaje.
function Progreso({ s }) {
  const t = s.tareas;
  if (t && t.total && (t.hechas < t.total || s.estado === 'trabajando')) {
    return (
      <div className="progreso">
        <div className="barra"><i style={{ width: Math.round((t.hechas / t.total) * 100) + '%' }} /></div>
        <span><b>{t.hechas}/{t.total} tareas</b>{t.actual ? ' · ' + t.actual : ''}</span>
      </div>
    );
  }
  if (s.estado === 'trabajando' && s.turno?.desde) {
    const min = Math.max(0, Math.floor((Date.now() - Date.parse(s.turno.desde)) / 60000));
    return <div className="progreso solo-texto"><span>Trabajando {min < 1 ? 'desde hace menos de 1 min' : `desde hace ${min} min`} · {s.turno.acciones} {s.turno.acciones === 1 ? 'acción' : 'acciones'}</span></div>;
  }
  return null;
}

// Cuánto contexto lleva usado, contado hasta el punto en que Claude Code resume solo la conversación.
export function ChipContexto({ contexto }) {
  if (!contexto || contexto.pct < 50) return null;
  const nivel = contexto.pct >= 85 ? 'alto' : contexto.pct >= 70 ? 'medio' : '';
  return <span className={'ctx ' + nivel} title="Contexto usado antes de que se resuma sola">Contexto {contexto.pct} %</span>;
}

const ORDEN = { permiso: 0, pregunta: 1, escuchando: 2, trabajando: 3, quieta: 4 };
const MODOS = { auto: 'Si no estoy en el PC', siempre: 'Siempre', nunca: 'Nunca' };

export default function Pestanas({ abrir, ajustes }) {
  const { pc, status, sesiones, pendientes, modo, recientes } = useEstado();
  const [verRecientes, setVerRecientes] = useState(false);
  const [nueva, setNueva] = useState(false);
  useEffect(() => { if (verRecientes) pedirRecientes(); }, [verRecientes]);

  const lista = [...sesiones].sort((a, b) => (ORDEN[a.estado] - ORDEN[b.estado]) || ((b.mtime || 0) - (a.mtime || 0)));
  const vivas = new Set(sesiones.map((s) => s.id));

  return (
    <div className="pantalla">
      <header className="cab">
        <div className="grow">
          <h1>Pestañas</h1>
          <div className={'pc-estado ' + status}>
            <i />{status === 'online' ? pc?.name : status === 'offline' ? 'Sin conexión con ' + (pc?.name || 'el PC') : 'Conectando…'}
          </div>
        </div>
        <button className="icono" aria-label="Ajustes" onClick={() => { toque(); ajustes(); }}><Settings2 size={22} /></button>
      </header>

      <div className="scroll">
        {status === 'offline' && (
          <button className="banner error" onClick={reconnectNow}>
            <WifiOff size={18} /><span className="grow"><b>No se encuentra el PC</b><small>¿Está encendido, con Puente abierto y en la misma red? Toca para reintentar.</small></span>
          </button>
        )}

        {modo && (
          <button className="banner modo" onClick={ajustes}>
            {modo.presente ? <Monitor size={18} /> : <Radio size={18} />}
            <span className="grow">
              <b>{modo.presente ? 'Estás en el PC' : 'Fuera del PC'}</b>
              <small>Permisos al teléfono: {MODOS[modo.modo] || modo.modo}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        )}

        {pendientes.length > 0 && (
          <section>
            <h2 className="seccion">Esperan tu respuesta</h2>
            {pendientes.map((p) => (
              <button key={p.id} className="pendiente" onClick={() => { toque(); abrir(p.sesion); }}>
                <span className="p-ico">{p.tipo === 'pregunta' ? <MessageCircleQuestion size={19} /> : <ShieldQuestion size={19} />}</span>
                <span className="grow">
                  <b>{p.tipo === 'pregunta' ? p.preguntas?.[0]?.question : p.etiqueta}</b>
                  <small>{p.titulo || p.proyecto}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </section>
        )}

        <section>
          <h2 className="seccion">Abiertas en VS Code</h2>
          {status === 'online' && lista.length === 0 && (
            <div className="vacio"><FolderClosed size={26} /><p>No hay pestañas de Claude abiertas en el PC.</p></div>
          )}
          {lista.map((s) => (
            <button key={s.id} className={'sesion ' + s.estado} onClick={() => { toque(); abrir(s.id); }}>
              <div className="s-top">
                <span className="proyecto">{s.proyecto}</span>
                <span className="cuando">{hace(s.vista?.ts || s.mtime)}</span>
              </div>
              <div className="s-tit">{s.titulo || 'Conversación nueva'}</div>
              {s.vista && <div className="s-vista">{s.vista.k === 'yo' ? 'Tú: ' : ''}{s.vista.texto}</div>}
              <Progreso s={s} />
              <div className="s-pie">
                <Estado estado={s.estado} />
                <ChipContexto contexto={s.contexto} />
                {s.agentesActivos ? <span className="mini activo"><i />{s.agentesActivos} agente{s.agentesActivos > 1 ? 's' : ''}</span> : null}
                {s.modelo ? <span className="mini">{nombreModelo(s.modelo)}</span> : null}
                {s.cola?.length ? <span className="cola-n">{s.cola.length} mensaje{s.cola.length > 1 ? 's' : ''} en espera</span> : null}
              </div>
            </button>
          ))}
        </section>

        <section>
          {status === 'online' && (
            <button className="fila-sutil" onClick={() => { toque(); setNueva(true); }}>
              <Plus size={18} /><span className="grow">Nueva conversación en la PC</span><ChevronRight size={16} />
            </button>
          )}
          <button className="fila-sutil" onClick={() => setVerRecientes((v) => !v)}>
            <History size={18} /><span className="grow">Conversaciones recientes</span><ChevronRight size={16} className={verRecientes ? 'rot' : ''} />
          </button>
          {verRecientes && (
            <div className="recientes">
              {!recientes && <p className="tenue">Cargando…</p>}
              {recientes && recientes.filter((r) => !vivas.has(r.id)).map((r) => (
                <div key={r.id} className="reciente-fila">
                  <button className="reciente" onClick={() => { toque(); abrir(r.id); }}>
                    <span className="grow"><b>{r.titulo}</b><small>{r.proyecto} · {hace(r.mtime)}</small></span>
                    <ChevronRight size={15} />
                  </button>
                  {r.cwd && (
                    <button className="reciente-pc" aria-label="Continuar en la PC" title="Continuar en la PC" onClick={() => { toque(); continuarEnPc({ sesion: r.id }); }}>
                      <MonitorUp size={18} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {nueva && <HojaNueva cerrar={() => setNueva(false)} />}
    </div>
  );
}
