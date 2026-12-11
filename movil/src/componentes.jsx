import { memo, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  Terminal, FileText, FilePen, Search, Globe, Bot, ListChecks, Wrench, ChevronRight, Check, X, ShieldQuestion,
  MessageCircleQuestion, CircleDot, AlertTriangle, Ban, Smartphone, Paperclip,
} from 'lucide-react';
import { decidir, responder } from './conexion';
import { toque } from './nativo';

marked.setOptions({ gfm: true, breaks: true });

// ---------- Markdown ----------
export const Markdown = memo(function Markdown({ texto }) {
  const html = useMemo(() => {
    let h = DOMPurify.sanitize(marked.parse(String(texto || '')), { ADD_ATTR: ['target'] });
    h = h.replace(/<table/g, '<div class="tabla"><table').replace(/<\/table>/g, '</table></div>');
    return h;
  }, [texto]);
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} onClick={abrirEnlace} />;
});

function abrirEnlace(e) {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href') || '';
  if (/^https?:\/\//.test(href)) window.open(href, '_blank');
}

// ---------- Tiempo ----------
export function hace(ts) {
  if (!ts) return '';
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'ahora';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short' });
}
export function hora(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
}

// ---------- Estado de una pestaña ----------
export const ESTADOS = {
  permiso: { txt: 'Pide permiso', cls: 'warn' },
  pregunta: { txt: 'Te pregunta', cls: 'warn' },
  escuchando: { txt: 'Te escucha', cls: 'ok' },
  trabajando: { txt: 'Trabajando', cls: 'trabaja' },
  quieta: { txt: 'Quieta', cls: 'quieta' },
};
export function Estado({ estado }) {
  const e = ESTADOS[estado] || ESTADOS.quieta;
  return <span className={'estado ' + e.cls}><i />{e.txt}</span>;
}

// ---------- Herramientas ----------
function IconoHerramienta({ nombre, size = 15 }) {
  const n = String(nombre || '');
  if (n === 'Bash' || n === 'PowerShell') return <Terminal size={size} />;
  if (n === 'Read') return <FileText size={size} />;
  if (n === 'Edit' || n === 'Write' || n === 'MultiEdit' || n === 'NotebookEdit') return <FilePen size={size} />;
  if (n === 'Grep' || n === 'Glob') return <Search size={size} />;
  if (n === 'WebFetch' || n === 'WebSearch') return <Globe size={size} />;
  if (n === 'Agent' || n === 'Task') return <Bot size={size} />;
  if (n === 'TodoWrite') return <ListChecks size={size} />;
  if (n === 'AskUserQuestion') return <MessageCircleQuestion size={size} />;
  return <Wrench size={size} />;
}

function EstadoHerramienta({ estado }) {
  if (estado === 'error') return <AlertTriangle size={14} className="t-err" />;
  if (estado === 'rechazada') return <Ban size={14} className="t-err" />;
  if (estado === 'pend') return <CircleDot size={14} className="t-pend" />;
  return null;
}

export function Detalle({ d, plan = true }) {
  if (!d) return null;
  return (
    <div className="detalle">
      {d.archivo && <div className="ruta">{d.archivo}</div>}
      {d.comando && <pre className="codigo">{d.comando}</pre>}
      {d.url && <div className="ruta">{d.url}</div>}
      {(d.antes !== undefined || d.despues !== undefined) && <Diff antes={d.antes} despues={d.despues} />}
      {d.cambios && d.cambios.map((c, i) => <Diff key={i} antes={c.antes} despues={c.despues} />)}
      {d.contenido !== undefined && <pre className="codigo">{d.contenido}</pre>}
      {d.tareas && (
        <ul className="tareas">
          {d.tareas.map((t, i) => <li key={i} className={t.estado}><span className="caja">{t.estado === 'completed' ? <Check size={12} /> : null}</span>{t.texto}</li>)}
        </ul>
      )}
      {plan && d.plan && <div className="plan"><Markdown texto={d.plan} /></div>}
      {d.json && <pre className="codigo">{d.json}</pre>}
    </div>
  );
}

function Diff({ antes, despues }) {
  return (
    <div className="diff">
      {antes ? <pre className="menos">{antes}</pre> : null}
      {despues ? <pre className="mas">{despues}</pre> : null}
    </div>
  );
}

export const FilaHerramienta = memo(function FilaHerramienta({ it }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <div className={'herr' + (abierta ? ' abierta' : '')}>
      <button className="herr-fila" onClick={() => setAbierta((v) => !v)}>
        <span className="herr-ico"><IconoHerramienta nombre={it.nombre} /></span>
        <span className="herr-txt">{it.etiqueta}</span>
        <EstadoHerramienta estado={it.estado} />
        <ChevronRight size={15} className="flecha" />
      </button>
      {abierta && (
        <div className="herr-cuerpo">
          <Detalle d={it.detalle} />
          {it.salida ? <pre className={'codigo salida' + (it.estado === 'error' ? ' err' : '')}>{it.salida}</pre> : null}
        </div>
      )}
    </div>
  );
});

// Varias herramientas seguidas se agrupan para que la lectura no se llene de ruido.
export const GrupoHerramientas = memo(function GrupoHerramientas({ items, abiertoInicial }) {
  const [abierto, setAbierto] = useState(!!abiertoInicial);
  if (items.length === 1) return <FilaHerramienta it={items[0]} />;
  const errores = items.filter((i) => i.estado === 'error' || i.estado === 'rechazada').length;
  const enCurso = items.some((i) => i.estado === 'pend');
  const resumen = [...new Set(items.map((i) => i.etiqueta))].slice(0, 3).join(' · ');
  return (
    <div className={'grupo' + (abierto ? ' abierto' : '')}>
      <button className="grupo-cab" onClick={() => setAbierto((v) => !v)}>
        <span className="grupo-n">{items.length}</span>
        <span className="grupo-txt"><b>acciones</b><small>{resumen}</small></span>
        {errores ? <span className="grupo-err">{errores} con error</span> : null}
        {enCurso ? <CircleDot size={14} className="t-pend" /> : null}
        <ChevronRight size={15} className="flecha" />
      </button>
      {abierto && <div className="grupo-lista">{items.map((it) => <FilaHerramienta key={it.id} it={it} />)}</div>}
    </div>
  );
});

export function MensajeYo({ it }) {
  return (
    <div className="yo">
      <div className="burbuja">
        {it.texto ? <div className="yo-txt">{it.texto}</div> : null}
        {it.notas?.length ? <div className="notas">{it.notas.map((n, i) => <span key={i}><Paperclip size={11} />{n}</span>)}</div> : null}
      </div>
      <div className="meta">{it.tlf ? <><Smartphone size={11} /> Desde el teléfono · </> : null}{hora(it.ts)}</div>
    </div>
  );
}

// ---------- Tarjeta de permiso ----------
export function TarjetaPermiso({ p, compacta }) {
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [verMas, setVerMas] = useState(!compacta);
  const esPlan = p.herramienta === 'ExitPlanMode';
  return (
    <div className="tarjeta permiso">
      <div className="tarjeta-cab">
        <ShieldQuestion size={18} />
        <div className="grow">
          <b>{esPlan ? 'Claude tiene un plan listo' : 'Claude pide permiso'}</b>
          <small>{p.proyecto ? p.proyecto + ' · ' : ''}{hora(p.ts)}</small>
        </div>
      </div>
      <div className="tarjeta-tit"><IconoHerramienta nombre={p.herramienta} size={16} /> {p.etiqueta}</div>
      {verMas ? <Detalle d={p.detalle} /> : <button className="enlace" onClick={() => setVerMas(true)}>Ver detalle</button>}
      {rechazando ? (
        <div className="rechazo">
          <textarea className="campo" rows={2} placeholder="Motivo o qué debe hacer en su lugar (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
          <div className="botones">
            <button className="boton" onClick={() => setRechazando(false)}>Volver</button>
            <button className="boton peligro" onClick={() => { toque(true); decidir(p.id, 'deny', motivo); }}><X size={17} />Rechazar</button>
          </div>
        </div>
      ) : (
        <div className="botones">
          <button className="boton" onClick={() => { toque(); setRechazando(true); }}><X size={17} />Rechazar</button>
          {p.siempre && !esPlan && <button className="boton" onClick={() => { toque(true); decidir(p.id, 'always'); }}>Siempre</button>}
          <button className="boton primario" onClick={() => { toque(true); decidir(p.id, 'allow'); }}><Check size={17} />{esPlan ? 'Aprobar plan' : 'Aprobar'}</button>
        </div>
      )}
    </div>
  );
}

// ---------- Tarjeta de pregunta (AskUserQuestion) ----------
export function TarjetaPregunta({ p }) {
  const [resp, setResp] = useState(() => p.preguntas.map(() => ({ sel: [], otra: '' })));
  const listo = resp.every((r) => r.sel.length || r.otra.trim());
  function elegir(qi, label, multi) {
    toque();
    setResp((rs) => rs.map((r, i) => {
      if (i !== qi) return r;
      const tiene = r.sel.includes(label);
      return { ...r, sel: multi ? (tiene ? r.sel.filter((x) => x !== label) : [...r.sel, label]) : (tiene ? [] : [label]) };
    }));
  }
  function enviar() {
    toque(true);
    responder(p.id, resp.map((r) => [...r.sel, r.otra.trim()].filter(Boolean).join(', ')));
  }
  return (
    <div className="tarjeta pregunta">
      <div className="tarjeta-cab">
        <MessageCircleQuestion size={18} />
        <div className="grow"><b>Claude te pregunta</b><small>{p.proyecto ? p.proyecto + ' · ' : ''}{hora(p.ts)}</small></div>
      </div>
      {p.preguntas.map((q, qi) => (
        <div className="preg" key={qi}>
          {q.header && <span className="chip">{q.header}</span>}
          <p>{q.question}</p>
          <div className="opciones">
            {(q.options || []).map((o, oi) => (
              <button key={oi} className={'opcion' + (resp[qi].sel.includes(o.label) ? ' on' : '')} onClick={() => elegir(qi, o.label, q.multiSelect)}>
                <span className={'marca' + (q.multiSelect ? ' cuadro' : '')}>{resp[qi].sel.includes(o.label) && <Check size={13} />}</span>
                <span><b>{o.label}</b>{o.description && <small>{o.description}</small>}</span>
              </button>
            ))}
          </div>
          <input className="campo" placeholder="Otra respuesta…" value={resp[qi].otra} onChange={(e) => { const v = e.target.value; setResp((rs) => rs.map((r, i) => i === qi ? { ...r, otra: v } : r)); }} />
        </div>
      ))}
      <div className="botones"><button className="boton primario" disabled={!listo} onClick={enviar}><Check size={17} />Responder</button></div>
    </div>
  );
}
