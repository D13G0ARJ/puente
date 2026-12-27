// Ventanas inferiores: agentes de una pestaña y modelo (como en el pie de Claude Code en VS Code).
import { useEffect, useState } from 'react';
import { X, Bot, CheckCircle2, ChevronRight, Loader2, Cpu, Check, Info, Gauge, FolderOpen, MonitorUp } from 'lucide-react';
import { useEstado, pedirAgentes, pedirModeloNuevas, setModeloNuevas, pedirEstado, pedirProyectos, continuarEnPc, enviarMensaje, toast } from './conexion';
import { hace } from './componentes';
import { toque } from './nativo';

// "claude-opus-5-5" -> "Opus 5.5"
export function nombreModelo(id) {
  if (!id) return '';
  const m = /claude-([a-z]+)-(\d+)(?:-(\d+))?/i.exec(id);
  if (!m) return id.charAt(0).toUpperCase() + id.slice(1);
  return m[1].charAt(0).toUpperCase() + m[1].slice(1) + ' ' + m[2] + (m[3] ? '.' + m[3] : '');
}
const ESFUERZO = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'XHigh', max: 'Max' };
export const nombreEsfuerzo = (e) => ESFUERZO[e] || (e ? e.charAt(0).toUpperCase() + e.slice(1) : '');

export function Hoja({ titulo, cerrar, children }) {
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [cerrar]);
  return (
    <div className="velo" onClick={cerrar}>
      <div className="hoja" role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="hoja-asa" />
        <div className="hoja-cab"><b>{titulo}</b><button className="icono" aria-label="Cerrar" onClick={cerrar}><X size={20} /></button></div>
        <div className="hoja-cuerpo">{children}</div>
      </div>
    </div>
  );
}

// Chips del pie: agentes y modelo.
export function PieSesion({ ses, abrirAgentes, abrirModelo, abrirEstado }) {
  if (!ses) return null;
  const activos = ses.agentesActivos || 0;
  const pct = ses.contexto?.pct;
  return (
    <div className="pie-sesion">
      <button className={'chip-pie' + (pct >= 85 ? ' alto' : pct >= 70 ? ' medio' : '')} onClick={() => { toque(); abrirEstado(); }}>
        <Gauge size={14} />Estado{pct >= 50 ? <small> · {pct} %</small> : null}
      </button>
      <button className={'chip-pie' + (activos ? ' activo' : '')} onClick={() => { toque(); abrirAgentes(); }}>
        <i />{activos} agente{activos === 1 ? '' : 's'}{ses.agentes > activos ? <small> · {ses.agentes} en total</small> : null}
      </button>
      {ses.modelo && (
        <button className="chip-pie" onClick={() => { toque(); abrirModelo(); }}>
          {nombreModelo(ses.modelo)} {ses.esfuerzo && <small>{nombreEsfuerzo(ses.esfuerzo)}</small>}
        </button>
      )}
    </div>
  );
}

export function HojaAgentes({ ses, cerrar, abrirAgente }) {
  const { agentes } = useEstado();
  const lista = agentes[ses.id];
  useEffect(() => { pedirAgentes(ses.id); const t = setInterval(() => pedirAgentes(ses.id), 3000); return () => clearInterval(t); }, [ses.id]);
  const activos = (lista || []).filter((a) => a.activo);
  const terminados = (lista || []).filter((a) => !a.activo);
  return (
    <Hoja titulo="Agentes" cerrar={cerrar}>
      {!lista && <div className="hoja-vacio"><Loader2 size={20} className="gira" /></div>}
      {lista && lista.length === 0 && <div className="hoja-vacio"><Bot size={24} /><p>Esta pestaña no ha lanzado agentes.</p></div>}
      {activos.length > 0 && <h3 className="hoja-sec">Trabajando ahora</h3>}
      {activos.map((a) => <FilaAgente key={a.id} a={a} abrir={() => abrirAgente(a)} />)}
      {terminados.length > 0 && <h3 className="hoja-sec">Terminados</h3>}
      {terminados.map((a) => <FilaAgente key={a.id} a={a} abrir={() => abrirAgente(a)} />)}
    </Hoja>
  );
}

function FilaAgente({ a, abrir }) {
  return (
    <button className="agente" onClick={() => { toque(); abrir(); }}>
      <span className={'ag-ico' + (a.activo ? ' activo' : '')}>{a.activo ? <Loader2 size={17} className="gira" /> : <CheckCircle2 size={17} />}</span>
      <span className="grow">
        <b>{a.descripcion}</b>
        <small>{[a.tipo, nombreModelo(a.modelo), a.fondo ? 'en segundo plano' : '', hace(a.mtime)].filter(Boolean).join(' · ')}</small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

const OPCIONES_NOMBRE = { '': 'Predeterminado de tu cuenta' };

export function HojaModelo({ ses, cerrar }) {
  const { modeloNuevas, status } = useEstado();
  useEffect(() => { pedirModeloNuevas(); }, []);
  const actual = modeloNuevas?.modelo || '';
  const base = modeloNuevas?.opciones || [];
  const opciones = ['', ...(actual && !base.includes(actual) ? [actual] : []), ...base];
  return (
    <Hoja titulo="Modelo" cerrar={cerrar}>
      <div className="modelo-actual">
        <Cpu size={20} />
        <span className="grow"><small>Esta pestaña usa</small><b>{nombreModelo(ses.modelo) || '—'}{ses.esfuerzo ? ' · ' + nombreEsfuerzo(ses.esfuerzo) : ''}</b></span>
      </div>
      <h3 className="hoja-sec">Cambiar en esta pestaña</h3>
      <div className="modelos-ya">
        {base.map((o) => (
          <button key={o} className={'chip' + (ses.modelo === o ? ' on' : '')} disabled={status !== 'online' || ses.modelo === o} onClick={async () => {
            toque(true);
            const r = await enviarMensaje(ses.id, '/model ' + o);
            toast(r.ok ? `Pedido: /model ${o}. Se escribe en VS Code en cuanto la pestaña esté libre.` : 'No se pudo enviar: ' + (r.error || ''));
            if (r.ok) cerrar();
          }}>{nombreModelo(o)}</button>
        ))}
      </div>
      <p className="hoja-nota"><Info size={15} /><span>Se manda <code>/model</code> a esa pestaña, como si lo escribieras en VS Code. No gasta tokens.</span></p>
      <h3 className="hoja-sec">Modelo para pestañas nuevas</h3>
      {modeloNuevas?.error && <p className="hoja-nota error">{modeloNuevas.error}</p>}
      {opciones.map((o) => (
        <button key={o || 'def'} className={'opcion-modelo' + (actual === o ? ' on' : '')} disabled={status !== 'online'} onClick={() => { toque(true); setModeloNuevas(o); }}>
          <span className="marca">{actual === o && <Check size={13} />}</span>
          <span className="grow"><b>{OPCIONES_NOMBRE[o] || nombreModelo(o)}</b>{o && <small>{o}</small>}</span>
        </button>
      ))}
      <p className="hoja-nota">Se guarda en tu configuración de Claude Code y se aplica al abrir una pestaña nueva.</p>
    </Hoja>
  );
}

const MODOS_PERMISO = { normal: 'Normal (pide permiso)', default: 'Normal (pide permiso)', acceptEdits: 'Acepta ediciones solo', plan: 'Modo plan', auto: 'Automático', bypassPermissions: 'Sin pedir permisos' };
const dinero = (n) => '$' + (n >= 100 ? n.toFixed(0) : n.toFixed(2));
const miles = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n || 0));
function duracion(ms) {
  if (!ms) return '—';
  const min = Math.round(ms / 60000);
  if (min < 60) return min + ' min';
  return Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
}

// Panel «Estado», como /status en VS Code. Sale de los archivos de Claude en el PC: no gasta tokens.
export function HojaEstado({ ses, sesionId, cerrar }) {
  const id = ses?.id || sesionId;
  const { estados } = useEstado();
  const d = estados[id];
  useEffect(() => { pedirEstado(id); const t = setInterval(() => pedirEstado(id), 5000); return () => clearInterval(t); }, [id]);
  const ctx = d?.contexto;
  return (
    <Hoja titulo="Estado" cerrar={cerrar}>
      {!d && <div className="hoja-vacio"><Loader2 size={20} className="gira" /></div>}
      {d?.error && <div className="hoja-vacio"><p>No encontré esa conversación.</p></div>}
      {d && !d.error && (
        <>
          <div className="estado-filas">
            <Fila k="Modelo" v={(nombreModelo(d.modelo) || '—') + (d.esfuerzo ? ' · ' + nombreEsfuerzo(d.esfuerzo) : '')} />
            {d.modo && <Fila k="Permisos" v={MODOS_PERMISO[d.modo] || d.modo} />}
            <div className="estado-fila col">
              <span>Contexto</span>
              {ctx ? (
                <>
                  <div className={'barra grande' + (ctx.pct >= 85 ? ' alto' : ctx.pct >= 70 ? ' medio' : '')}><i style={{ width: ctx.pct + '%' }} /></div>
                  <small>{ctx.tokens > ctx.limite
                    ? `${miles(ctx.tokens)} tokens · ya pasó el punto habitual (~${miles(ctx.limite)}): se resumirá sola en cualquier momento`
                    : `${miles(ctx.tokens)} de ~${miles(ctx.limite)} tokens · ${ctx.pct} % · al llenarse se resume sola`}</small>
                </>
              ) : <small>Sin datos todavía (o se acaba de resumir)</small>}
            </div>
            {d.tareas && <Fila k="Tareas" v={`${d.tareas.hechas} de ${d.tareas.total}` + (d.tareas.actual ? ' · ' + d.tareas.actual : '')} />}
            {d.costo !== null && d.costo !== undefined && <Fila k="Costo estimado" v={dinero(d.costo)} />}
            {d.duracion && <Fila k="Tiempo" v={duracion(d.duracion) + (d.duracionApi ? ` · ${duracion(d.duracionApi)} pensando` : '')} />}
            {d.lineas && <Fila k="Líneas" v={<><span className="mas">+{d.lineas.mas}</span> <span className="menos">−{d.lineas.menos}</span></>} />}
            <Fila k="Actividad" v={`${d.mensajes} ${d.mensajes === 1 ? 'mensaje tuyo' : 'mensajes tuyos'} · ${d.herramientas} ${d.herramientas === 1 ? 'acción' : 'acciones'}` + (d.compactaciones ? ` · resumida ${d.compactaciones} ${d.compactaciones === 1 ? 'vez' : 'veces'}` : '')} />
            {d.inicio && <Fila k="Empezó" v={/^\d/.test(hace(d.inicio)) && /(min|h)$/.test(hace(d.inicio)) ? 'hace ' + hace(d.inicio) : hace(d.inicio) === 'ahora' ? 'ahora' : 'el ' + hace(d.inicio)} />}
            {d.version && <Fila k="Claude Code" v={d.version} />}
          </div>
          {d.porModelo?.length > 0 && (
            <>
              <h3 className="hoja-sec">Por modelo</h3>
              <div className="estado-filas">
                {d.porModelo.map((m) => <Fila key={m.modelo} k={nombreModelo(m.modelo)} v={`${miles(m.entrada)} leídos · ${miles(m.salida)} escritos · ${dinero(m.costo)}`} />)}
              </div>
            </>
          )}
          <p className="hoja-nota"><Info size={15} /><span>Leído de los archivos de Claude en la PC: ver este panel no gasta tokens. El costo es el estimado que calcula Claude Code.</span></p>
        </>
      )}
    </Hoja>
  );
}
function Fila({ k, v }) { return <div className="estado-fila"><span>{k}</span><b>{v}</b></div>; }

// Abrir VS Code en un proyecto reciente con una conversación nueva.
export function HojaNueva({ cerrar }) {
  const { proyectos, status } = useEstado();
  const [elegido, setElegido] = useState(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { pedirProyectos(); }, []);
  const ir = async () => {
    if (!elegido) return;
    toque(true);
    setEnviando(true);
    const r = await continuarEnPc({ cwd: elegido, prompt: texto.trim() });
    setEnviando(false);
    if (r.ok || r.escrito) cerrar();
  };
  return (
    <Hoja titulo="Nueva conversación en la PC" cerrar={cerrar}>
      <h3 className="hoja-sec">Proyecto</h3>
      {!proyectos && <div className="hoja-vacio"><Loader2 size={20} className="gira" /></div>}
      {proyectos && proyectos.length === 0 && <div className="hoja-vacio"><FolderOpen size={24} /><p>No hay proyectos recientes.</p></div>}
      {(proyectos || []).map((p) => (
        <button key={p.cwd} className={'opcion-modelo' + (elegido === p.cwd ? ' on' : '')} onClick={() => { toque(); setElegido(p.cwd); }}>
          <span className="marca">{elegido === p.cwd && <Check size={13} />}</span>
          <span className="grow"><b>{p.nombre}</b><small>{hace(p.mtime)}</small></span>
        </button>
      ))}
      <h3 className="hoja-sec">Primer mensaje (opcional)</h3>
      <textarea className="caja-nueva" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Qué quieres que haga Claude…" />
      <button className="boton primario ancho" disabled={!elegido || enviando || status !== 'online'} onClick={ir}>
        {enviando ? <Loader2 size={18} className="gira" /> : <MonitorUp size={18} />}{texto.trim() ? 'Abrir y enviar' : 'Abrir en VS Code'}
      </button>
      <p className="hoja-nota"><Info size={15} /><span>Si el proyecto no está abierto, se abre una ventana de VS Code en la PC y en ella una pestaña nueva de Claude.</span></p>
    </Hoja>
  );
}
