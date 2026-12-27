import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowDown, SendHorizontal, Mic, Type, Eye, EyeOff, Clock, X, Loader2, Keyboard, MonitorUp, Gauge, Slash } from 'lucide-react';
import { useEstado, abrirConv, cerrarConv, cargarAnteriores, enviarMensaje, quitarDeCola, escribirYa, toast, claveConv, continuarEnPc, pedirComandos } from '../conexion';
import { PieSesion, HojaAgentes, HojaModelo, HojaEstado, nombreModelo } from '../hojas';
import { Markdown, MensajeYo, GrupoHerramientas, TarjetaPermiso, TarjetaPregunta, Estado, hora } from '../componentes';
import { toque, dictar, nativo, borrarAviso } from '../nativo';
import { getLectura, setLectura, TAMANOS } from '../preferencias';

// Junta las herramientas seguidas en un solo bloque.
function agrupar(items, conAcciones) {
  const out = [];
  let grupo = null;
  for (const it of items) {
    if (it.k === 'tool') {
      if (!conAcciones) continue;
      if (!grupo) { grupo = { k: 'grupo', id: 'g-' + it.id, items: [] }; out.push(grupo); }
      grupo.items.push(it);
    } else { grupo = null; out.push(it); }
  }
  return out;
}

export default function Conversacion({ id, agente, volver, abrirAgente }) {
  const { convs, sesiones, pendientes, status } = useEstado();
  const clave = claveConv(id, agente?.id);
  const conv = convs[clave];
  const ses = sesiones.find((s) => s.id === id);
  const misPend = agente ? [] : pendientes.filter((p) => p.sesion === id);
  const [hoja, setHoja] = useState(null); // agentes | modelo
  const [acciones, setAcciones] = useState(() => localStorage.getItem('puente.acciones') !== '0');
  const [lectura, setLect] = useState(getLectura());
  const [abajo, setAbajo] = useState(true);
  const [nuevos, setNuevos] = useState(0);
  const scroller = useRef(null);
  const altoAntes = useRef(0);
  const contenido = useRef(null);
  const abajoRef = useRef(true);
  const listo = useRef(false);
  abajoRef.current = abajo;

  // Si estás al final, se queda pegado abajo aunque el contenido cambie de alto (fuentes, código, tarjetas).
  useEffect(() => {
    const el = scroller.current, c = contenido.current;
    if (!el || !c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (abajoRef.current && !altoAntes.current) el.scrollTop = el.scrollHeight; });
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => { abrirConv(id, agente?.id); if (!agente) borrarAviso('fin-' + id); return () => cerrarConv(); }, [id, agente?.id]); // eslint-disable-line
  useEffect(() => { if (status === 'online') abrirConv(id, agente?.id); }, [status, id]); // eslint-disable-line

  const items = conv?.items || [];
  const bloques = useMemo(() => agrupar(items, acciones), [items, acciones]);

  // Pegado abajo cuando llegan mensajes; si estás leyendo más arriba, se avisa.
  const ultimo = items.length ? items[items.length - 1].id + (items[items.length - 1].estado || '') : '';
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (abajo) el.scrollTop = el.scrollHeight;
    else setNuevos((n) => n + 1);
  }, [ultimo, misPend.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && conv && !conv.cargando) { el.scrollTop = el.scrollHeight; setAbajo(true); setTimeout(() => { listo.current = true; }, 400); }
  }, [conv?.cargando]); // eslint-disable-line
  // Al cargar mensajes anteriores, mantener la posición de lectura.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && altoAntes.current) { el.scrollTop += el.scrollHeight - altoAntes.current; altoAntes.current = 0; }
  }, [conv?.desde]);

  function onScroll() {
    const el = scroller.current;
    const enFondo = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (enFondo !== abajo) setAbajo(enFondo);
    if (enFondo && nuevos) setNuevos(0);
    if (listo.current && el.scrollTop < 300 && conv?.desde > 0 && !conv.cargandoAnt) { altoAntes.current = el.scrollHeight; cargarAnteriores(clave); }
  }
  function irAbajo() { const el = scroller.current; el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); setNuevos(0); }

  function cambiarLetra() {
    toque();
    const i = (TAMANOS.indexOf(lectura) + 1) % TAMANOS.length;
    setLectura(TAMANOS[i]); setLect(TAMANOS[i]);
  }
  function cambiarAcciones() {
    toque();
    const v = !acciones; setAcciones(v); localStorage.setItem('puente.acciones', v ? '1' : '0');
  }

  const titulo = agente ? agente.descripcion : (ses?.titulo || conv?.titulo || 'Conversación');
  const viva = !!ses && !agente;

  return (
    <div className="pantalla conv">
      <header className="cab conv-cab">
        <button className="icono" aria-label="Volver" onClick={volver}><ArrowLeft size={22} /></button>
        <div className="grow min0">
          <div className="conv-tit">{titulo}</div>
          <div className="conv-sub">{agente
            ? <span>Agente · {[agente.tipo, nombreModelo(agente.modelo), agente.activo ? 'trabajando' : 'terminado'].filter(Boolean).join(' · ')}</span>
            : ses ? <><span>{ses.proyecto}</span><Estado estado={ses.estado} /></> : <span>{conv?.cwd ? conv.cwd.split(/[\\/]/).filter(Boolean).pop() + ' · solo lectura' : 'Solo lectura'}</span>}</div>
        </div>
        <button className="icono" aria-label={acciones ? 'Ocultar acciones' : 'Mostrar acciones'} onClick={cambiarAcciones}>{acciones ? <Eye size={20} /> : <EyeOff size={20} />}</button>
        <button className="icono" aria-label="Tamaño de letra" onClick={cambiarLetra}><Type size={20} /></button>
      </header>

      <div className="scroll mensajes" ref={scroller} onScroll={onScroll}>
        <div ref={contenido}>
        {conv?.desde > 0 && <div className="cargando-ant">{conv.cargandoAnt ? <Loader2 size={16} className="gira" /> : 'Sube para ver mensajes anteriores'}</div>}
        {(!conv || conv.cargando) && <div className="vacio"><Loader2 size={22} className="gira" /><p>Abriendo conversación…</p></div>}
        {conv?.error && <div className="vacio"><p>No se encontró esta conversación en el PC.</p></div>}
        {bloques.map((b, i) => (
          <Fragment key={b.id}>
            {b.k === 'yo' && <MensajeYo it={b} />}
            {b.k === 'claude' && <div className="claude"><Markdown texto={b.texto} /></div>}
            {b.k === 'grupo' && <GrupoHerramientas items={b.items} abiertoInicial={i === bloques.length - 1 && b.items.some((x) => x.estado === 'pend')} />}
            {b.k === 'aviso' && <div className="separador"><span>{b.texto}</span></div>}
          </Fragment>
        ))}
        {!agente && ses?.estado === 'trabajando' && <div className="indicador-trabajo"><span className="puntos"><i /><i /><i /></span>Claude está trabajando</div>}
        {misPend.map((p) => p.tipo === 'pregunta' ? <TarjetaPregunta key={p.id} p={p} /> : <TarjetaPermiso key={p.id} p={p} />)}
        <div className="fin-espacio" />
        </div>
      </div>

      {!abajo && <button className="ir-abajo" onClick={irAbajo}><ArrowDown size={18} />{nuevos ? 'Nuevos mensajes' : ''}</button>}

      {viva ? <Redactar ses={ses} abrirEstado={() => setHoja('estado')} pie={<PieSesion ses={ses} abrirAgentes={() => setHoja('agentes')} abrirModelo={() => setHoja('modelo')} abrirEstado={() => setHoja('estado')} />} /> : null}
      {agente && <div className="solo-lectura">Conversación del agente · solo lectura</div>}
      {!viva && !agente && conv && !conv.cargando && !conv.error && (
        <div className="solo-lectura con-acciones">
          <span>La pestaña está cerrada en VS Code</span>
          <div className="botones">
            <button className="boton" onClick={() => { toque(); setHoja('estado'); }}><Gauge size={17} />Estado</button>
            {conv.cwd && <button className="boton primario" disabled={status !== 'online'} onClick={() => { toque(true); continuarEnPc({ sesion: id }); }}><MonitorUp size={17} />Continuar en la PC</button>}
          </div>
        </div>
      )}
      {hoja === 'estado' && !agente && <HojaEstado ses={ses} sesionId={id} cerrar={() => setHoja(null)} />}
      {hoja === 'agentes' && ses && <HojaAgentes ses={ses} cerrar={() => setHoja(null)} abrirAgente={(a) => { setHoja(null); abrirAgente(a); }} />}
      {hoja === 'modelo' && ses && <HojaModelo ses={ses} cerrar={() => setHoja(null)} />}
    </div>
  );
}

function Redactar({ ses, pie, abrirEstado }) {
  const { comandos } = useEstado();
  const [forzando, setForzando] = useState(false);
  useEffect(() => { if (!ses.cola?.length) setForzando(false); }, [ses.cola?.length]);
  function ya() { toque(true); setForzando(true); escribirYa(ses.id); setTimeout(() => setForzando(false), 8000); }
  const [texto, setTexto] = useState(() => sessionStorage.getItem('puente.borrador.' + ses.id) || '');
  const [enviando, setEnviando] = useState(false);
  const area = useRef(null);
  useEffect(() => { sessionStorage.setItem('puente.borrador.' + ses.id, texto); }, [texto, ses.id]);
  useLayoutEffect(() => {
    const el = area.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 180) + 'px';
  }, [texto]);

  // Menú de comandos al escribir "/" al principio.
  const enComando = /^\/[^\s]*$/.test(texto);
  useEffect(() => { if (enComando && !comandos[ses.id]) pedirComandos(ses.id); }, [enComando, ses.id]); // eslint-disable-line
  const filtro = enComando ? texto.slice(1).toLowerCase() : '';
  const lista = enComando ? (comandos[ses.id] || []).filter((c) => c.nombre.toLowerCase().includes(filtro)).slice(0, 30) : [];
  function elegir(c) {
    toque();
    if (c.local) { setTexto(''); abrirEstado(); return; }
    setTexto('/' + c.nombre + (c.arg || c.tipo ? ' ' : ''));
    setTimeout(() => area.current?.focus(), 0);
  }

  async function enviar() {
    const t = texto.trim();
    if (!t || enviando) return;
    if (t === '/status') { setTexto(''); abrirEstado(); return; }
    toque(true);
    setEnviando(true);
    const r = await enviarMensaje(ses.id, t);
    setEnviando(false);
    if (r.ok) {
      setTexto('');
    } else toast(r.error === 'offline' ? 'Sin conexión con el PC' : r.error === 'cerrada' ? 'La pestaña se cerró' : 'No se pudo enviar');
  }
  async function voz() {
    toque();
    const t = await dictar();
    if (t) setTexto((x) => (x ? x.trimEnd() + ' ' : '') + t);
  }

  const pista = {
    trabajando: { cls: '', txt: 'Lo escribo en VS Code; Claude lo leerá al terminar lo que está haciendo' },
    permiso: { cls: 'warn', txt: 'Responde el permiso de arriba; después escribo tu mensaje' },
    pregunta: { cls: 'warn', txt: 'Contesta la pregunta de arriba' },
    quieta: { cls: '', txt: 'Lo que envíes se escribe en VS Code, como si lo tecleases allí' },
  }[ses.estado] || { cls: '', txt: '' };

  return (
    <div className="redactar">
      {ses.cola?.length > 0 && (
        <div className="cola">
          {ses.cola.map((m) => (
            <div key={m.id} className="cola-item"><Clock size={13} /><span className="grow">{m.texto}</span><button aria-label="Quitar" onClick={() => quitarDeCola(ses.id, m.id)}><X size={15} /></button></div>
          ))}
          {(
            <button className="escribir-ya" disabled={forzando} onClick={ya}>
              {forzando ? <Loader2 size={15} className="gira" /> : <Keyboard size={15} />}
              {forzando ? 'Escribiendo en VS Code…' : 'Reintentar en VS Code'}
            </button>
          )}
        </div>
      )}
      {enComando && (
        <div className="menu-comandos">
          {!comandos[ses.id] && <div className="mc-vacio"><Loader2 size={16} className="gira" /></div>}
          {comandos[ses.id] && lista.length === 0 && <div className="mc-vacio">Ningún comando con «{filtro}»</div>}
          {lista.map((c) => (
            <button key={c.nombre} className="mc-item" onClick={() => elegir(c)}>
              <Slash size={14} />
              <span className="grow"><b>{c.nombre}</b>{c.descripcion && <small>{c.descripcion}</small>}</span>
              {c.local ? <em>sin tokens</em> : c.nombre === 'compact' ? <em className="gasta">gasta tokens</em> : c.tipo ? <em>{c.tipo}</em> : null}
            </button>
          ))}
        </div>
      )}
      <div className="fila-pista"><div className={'pista ' + pista.cls}>{pista.txt}</div></div>
      <div className="caja-msg">
        {nativo && <button className="icono" aria-label="Dictar" onClick={voz}><Mic size={21} /></button>}
        <textarea ref={area} rows={1} value={texto} placeholder="Escríbele a Claude…" onChange={(e) => setTexto(e.target.value)} />
        <button className="enviar" aria-label="Enviar" disabled={!texto.trim() || enviando} onClick={enviar}>
          {enviando ? <Loader2 size={20} className="gira" /> : <SendHorizontal size={20} />}
        </button>
      </div>
      {pie}
    </div>
  );
}

export { hora };
