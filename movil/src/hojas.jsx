// Ventanas inferiores: agentes de una pestaña y modelo (como en el pie de Claude Code en VS Code).
import { useEffect } from 'react';
import { X, Bot, CheckCircle2, ChevronRight, Loader2, Cpu, Check, Info } from 'lucide-react';
import { useEstado, pedirAgentes, pedirModeloNuevas, setModeloNuevas } from './conexion';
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
export function PieSesion({ ses, abrirAgentes, abrirModelo }) {
  if (!ses) return null;
  const activos = ses.agentesActivos || 0;
  return (
    <div className="pie-sesion">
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
      <p className="hoja-nota"><Info size={15} /><span>Claude Code no deja cambiar desde fuera el modelo de una pestaña que ya está abierta. En esa pestaña se cambia con <code>/model</code> en VS Code.</span></p>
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
