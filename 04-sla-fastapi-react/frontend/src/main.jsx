import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const estados = {
  en_plazo: 'En plazo', vencido: 'Vencida',
  cerrado_a_tiempo: 'Cerrada a tiempo', cerrado_tarde: 'Cerrada fuera de plazo',
};
const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short' });

/**
 * Llama a la API de solicitudes y devuelve el JSON.
 * @param {string} ruta Sufijo de /api/solicitudes (filtro o acción).
 * @param {RequestInit} [opciones]
 * @throws {Error} Con un mensaje en español si la respuesta no es exitosa.
 */
async function api(ruta, opciones) {
  const respuesta = await fetch('/api/solicitudes' + ruta, opciones);
  if (!respuesta.ok) throw new Error(respuesta.status === 422
    ? 'Revisa el título y la prioridad.' : 'No se pudo procesar la solicitud.');
  return respuesta.json();
}

/** Panel de seguimiento: indicadores, formulario de alta y lista filtrable de solicitudes. */
function App() {
  const [filtro, setFiltro] = useState('');
  const [version, setVersion] = useState(0);
  const [panel, setPanel] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [errorLectura, setErrorLectura] = useState('');
  const [errorAccion, setErrorAccion] = useState('');
  const [titulo, setTitulo] = useState('');
  const [prioridad, setPrioridad] = useState('media');

  useEffect(() => {
    const controller = new AbortController();
    setCargando(true);
    setErrorLectura('');
    api(filtro ? '?estado=' + filtro : '', { signal: controller.signal })
      .then(setPanel)
      .catch(error => { if (error.name !== 'AbortError') setErrorLectura(error.message); })
      .finally(() => { if (!controller.signal.aborted) setCargando(false); });
    return () => controller.abort();
  }, [filtro, version]);

  /** Ejecuta una acción de escritura, muestra su error si falla y recarga la lista. */
  async function guardar(ruta, opciones, alGuardar) {
    setOcupado(true);
    setErrorAccion('');
    try {
      await api(ruta, opciones);
      alGuardar?.();
      setVersion(actual => actual + 1);
    } catch (error) {
      setErrorAccion(error.message);
    } finally {
      setOcupado(false);
    }
  }

  function crear(evento) {
    evento.preventDefault();
    guardar('', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titulo, prioridad }),
    }, () => setTitulo(''));
  }

  return <main>
    <header><p>Control de gestión</p><h1>Seguimiento de solicitudes</h1></header>
    {panel && <section className="indicadores" aria-label="Indicadores de todas las solicitudes">
      <div><span>Solicitudes</span><strong>{panel.indicadores.total}</strong></div>
      <div><span>Abiertas y vencidas</span><strong>{panel.indicadores.vencidas}</strong></div>
      <div><span>Cerradas a tiempo</span><strong>{panel.indicadores.cerradas_a_tiempo}</strong></div>
    </section>}
    <form className="card fila" onSubmit={crear}>
      <label>Solicitud<input value={titulo} onChange={e => setTitulo(e.target.value)} required minLength={3} maxLength={100}/></label>
      <label>Prioridad<select value={prioridad} onChange={e => setPrioridad(e.target.value)}>
        <option value="alta">Alta · 8 h</option><option value="media">Media · 24 h</option><option value="baja">Baja · 48 h</option>
      </select></label>
      <button disabled={ocupado}>Crear solicitud</button>
    </form>
    {errorAccion && <p role="alert">{errorAccion}</p>}
    <section className="card">
      <div className="fila">
        <h2>Solicitudes</h2>
        <label>Estado<select value={filtro} onChange={e => setFiltro(e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(estados).map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}
        </select></label>
        <button className="secundario" disabled={cargando} onClick={() => setVersion(actual => actual + 1)}>Actualizar</button>
      </div>
      {cargando ? <p role="status">Cargando solicitudes…</p> : errorLectura ? <p role="alert">{errorLectura}</p> :
        !panel?.datos.length ? <p>No hay solicitudes en esta vista.</p> : <ul>
          {panel.datos.map(item => <li key={item.id}>
            <div><strong>{item.titulo}</strong><span>{estados[item.estado]} · vence {fecha.format(new Date(item.vence_en))}</span></div>
            {!item.cerrado_en && <button disabled={ocupado} onClick={() => guardar('/' + item.id + '/cerrar', { method: 'PATCH' })}>Cerrar</button>}
          </li>)}
        </ul>}
    </section>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
