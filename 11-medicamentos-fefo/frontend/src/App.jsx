import { useCallback, useEffect, useMemo, useState } from 'react';

const ALERTAS = {
  vencido: { texto: 'Lotes vencidos', icono: '✕', tono: 'malo' },
  bajo_minimo: { texto: 'Bajo el mínimo', icono: '↓', tono: 'alerta' },
  por_vencer: { texto: 'Por vencer', icono: '!', tono: 'alerta' },
};
const ESTADO_LOTE = {
  vigente: { texto: 'Vigente', tono: 'bueno' },
  por_vencer: { texto: 'Por vencer', tono: 'alerta' },
  vencido: { texto: 'Vencido', tono: 'malo' },
  agotado: { texto: 'Agotado', tono: 'neutro' },
  dado_de_baja: { texto: 'Dado de baja', tono: 'neutro' },
};
const fecha = (texto) => (texto ? new Date(texto.slice(0, 10) + 'T00:00:00').toLocaleDateString('es-CL') : '—');
const manana = () => {
  const d = new Date(); d.setDate(d.getDate() + 1);
  return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
const TIPOS = {
  entrada: { texto: 'Entrada', plural: 'Entradas', tono: 'bueno' },
  salida: { texto: 'Salida', plural: 'Salidas', tono: 'salida' },
  baja: { texto: 'Baja', plural: 'Bajas', tono: 'malo' },
};
const esDemo = typeof window.reiniciarDemo === 'function';

/**
 * Llama a la API. Con `datos` hace POST; sin ellos, GET.
 * Traduce los errores de validación de Laravel (422) a un solo mensaje.
 */
async function api(ruta, datos) {
  const opciones = { headers: { Accept: 'application/json' } };
  if (datos !== undefined) {
    opciones.method = 'POST';
    opciones.body = JSON.stringify(datos);
    opciones.headers['Content-Type'] = 'application/json';
  }
  const respuesta = await fetch('/api' + ruta, opciones);
  const resultado = await respuesta.json().catch(() => null);
  if (!respuesta.ok || resultado === null) {
    const validacion = resultado?.errors;
    throw new Error((validacion && Object.values(validacion).flat().join(' ')) ||
      resultado?.message || 'No se pudo comunicar con la API.');
  }
  return resultado;
}

/** Calcula de qué lotes saldría una entrega (misma regla FEFO que la API), para mostrarlo antes de confirmar. */
function planFefo(lotes, cantidad) {
  let pendiente = cantidad;
  const plan = [];
  for (const lote of lotes.filter(l => l.estado !== 'vencido' && l.disponible > 0)) {
    if (pendiente <= 0) break;
    const sale = Math.min(pendiente, lote.disponible);
    plan.push({ numero: lote.numero, cantidad: sale });
    pendiente -= sale;
  }
  return { plan, falta: Math.max(0, pendiente) };
}

export default function App() {
  const [medicamentos, setMedicamentos] = useState([]);
  const [filtro, setFiltro] = useState('todos');
  const [seleccionado, setSeleccionado] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [entrega, setEntrega] = useState({ cantidad: 1, motivo: '' });
  const [lote, setLote] = useState({ numero: '', vence: '', cantidad: 1 });
  const [mensajes, setMensajes] = useState({});
  const [ocupado, setOcupado] = useState(false);
  const [tiposVisibles, setTiposVisibles] = useState(['entrada', 'salida', 'baja']);

  const cargarLista = useCallback(async () => setMedicamentos(await api('/medicamentos')), []);
  const cargarDetalle = useCallback(async (id) => setDetalle(await api('/medicamentos/' + id)), []);

  /** Ejecuta una acción evitando dobles envíos; guarda el error o el éxito en la zona indicada. */
  const ejecutar = useCallback(async (zona, accion, exito) => {
    if (ocupado) return;
    setOcupado(true);
    setMensajes({});
    try {
      await accion();
      if (exito) setMensajes({ [zona]: { tipo: 'exito', texto: exito } });
    } catch (problema) {
      setMensajes({ [zona]: { tipo: 'error', texto: problema.message } });
    } finally {
      setOcupado(false);
    }
  }, [ocupado]);

  // Carga inicial: solo al montar el componente.
  useEffect(() => { ejecutar('general', cargarLista); }, []);

  const abrir = (id) => {
    setSeleccionado(id);
    setEntrega({ cantidad: 1, motivo: '' });
    setLote({ numero: '', vence: '', cantidad: 1 });
    ejecutar('general', () => cargarDetalle(id));
  };

  const refrescar = async () => { await Promise.all([cargarLista(), cargarDetalle(seleccionado)]); };

  const dispensar = (e) => {
    e.preventDefault();
    ejecutar('entrega', async () => {
      const r = await api(`/medicamentos/${seleccionado}/dispensaciones`, { cantidad: Number(entrega.cantidad), motivo: entrega.motivo });
      setEntrega({ cantidad: 1, motivo: '' });
      await refrescar();
      setMensajes({ entrega: { tipo: 'exito', texto: '✓ Entregado desde ' + r.lotes.map(l => `${l.numero} (${l.cantidad})`).join(' y ') } });
    });
  };

  const recibir = (e) => {
    e.preventDefault();
    ejecutar('lote', async () => {
      await api(`/medicamentos/${seleccionado}/lotes`, { ...lote, cantidad: Number(lote.cantidad) });
      setLote({ numero: '', vence: '', cantidad: 1 });
      await refrescar();
    }, '✓ Lote recibido.');
  };

  const darDeBaja = (id) => ejecutar('lotes', async () => {
    await api(`/lotes/${id}/baja`, {});
    await refrescar();
  }, '✓ Lote dado de baja.');

  const reiniciar = () => {
    window.reiniciarDemo();
    setSeleccionado(null);
    setDetalle(null);
    ejecutar('general', cargarLista);
  };

  const resumen = useMemo(() => ({
    conAlertas: medicamentos.filter(m => m.alertas.length).length,
    vencidas: medicamentos.reduce((s, m) => s + m.unidades_vencidas, 0),
    porVencer: medicamentos.reduce((s, m) => s + m.unidades_por_vencer, 0),
    bajoMinimo: medicamentos.filter(m => m.alertas.includes('bajo_minimo')).length,
  }), [medicamentos]);

  const visibles = medicamentos.filter(m => filtro === 'todos' || m.alertas.includes(filtro));
  const cantidad = Number(entrega.cantidad) || 0;
  const fefo = detalle ? planFefo(detalle.lotes, cantidad) : { plan: [], falta: 0 };
  const Mensaje = ({ zona }) => mensajes[zona]
    ? <p className={mensajes[zona].tipo} role={mensajes[zona].tipo === 'error' ? 'alert' : 'status'}>
        {mensajes[zona].tipo === 'error' ? '⚠ ' : ''}{mensajes[zona].texto}</p>
    : null;

  /** Entradas (lotes recibidos), salidas (entregas) y bajas en una sola lista, de la más reciente a la más antigua. */
  const movimientos = useMemo(() => !detalle ? [] : [
    ...detalle.lotes.filter(l => l.recibido_en).map(l => ({ clave: 'e' + l.id, tipo: 'entrada', creado_en: l.recibido_en,
      texto: 'Lote recibido', cantidad: l.recibido, detalle: `lote ${l.numero} · vence ${fecha(l.vence)}` })),
    ...detalle.dispensaciones.map(d => ({ clave: 's' + d.id, tipo: 'salida', creado_en: d.creado_en, texto: d.motivo,
      cantidad: d.cantidad, detalle: d.lotes.map(l => `${l.numero} (${l.cantidad})`).join(', ') })),
    ...(detalle.bajas ?? []).map(b => ({ clave: 'b' + b.id, tipo: 'baja', creado_en: b.creado_en,
      texto: 'Lote vencido eliminado', cantidad: b.cantidad, detalle: 'lote ' + b.numero })),
  ].sort((x, y) => y.creado_en.localeCompare(x.creado_en) || y.clave.localeCompare(x.clave)), [detalle]);
  const historial = movimientos.filter(m => tiposVisibles.includes(m.tipo)).slice(0, 15);
  const alternarTipo = (tipo) => setTiposVisibles(v => v.includes(tipo) ? v.filter(t => t !== tipo) : [...v, tipo]);

  return (
    <main>
      <header>
        <div>
          <h1>Botiquín por lotes</h1>
          <p>Stock de medicamentos de un policlínico: se entrega primero lo que vence antes y nunca un lote vencido.</p>
        </div>
        {esDemo && <button type="button" className="secundario" onClick={reiniciar}>Reiniciar datos</button>}
      </header>

      <section className="kpis" aria-label="Resumen">
        <div className="kpi"><span>Medicamentos con alertas</span><strong>{resumen.conAlertas} <small>de {medicamentos.length}</small></strong></div>
        <div className="kpi malo"><span>Unidades vencidas por dar de baja</span><strong>{resumen.vencidas}</strong></div>
        <div className="kpi alerta"><span>Unidades que vencen en 60 días</span><strong>{resumen.porVencer}</strong></div>
        <div className="kpi alerta"><span>Bajo el stock mínimo</span><strong>{resumen.bajoMinimo}</strong></div>
      </section>
      <Mensaje zona="general" />

      <div className="layout">
        <section className="tarjeta">
          <div className="cabecera">
            <h2>Medicamentos</h2>
            <label>Mostrar
              <select value={filtro} onChange={e => setFiltro(e.target.value)}>
                <option value="todos">Todos</option>
                <option value="vencido">Con lotes vencidos</option>
                <option value="por_vencer">Con lotes por vencer</option>
                <option value="bajo_minimo">Bajo el mínimo</option>
              </select>
            </label>
          </div>
          <ul className="lista">
            {visibles.map(m => {
              const porcentaje = Math.min(100, Math.round(m.stock_vigente / Math.max(1, m.stock_minimo * 2) * 100));
              return (
                <li key={m.id}>
                  <button type="button" className="medicamento" aria-pressed={m.id === seleccionado} onClick={() => abrir(m.id)}>
                    <span className="nombre"><strong>{m.nombre}</strong><small>{m.presentacion} · {m.codigo}</small></span>
                    <span className="stock"><strong>{m.stock_vigente}</strong> <small>vigentes</small></span>
                    <span className="barra" title={`Mínimo: ${m.stock_minimo}`}>
                      <span className={m.alertas.includes('bajo_minimo') ? 'relleno bajo' : 'relleno'} style={{ width: porcentaje + '%' }} />
                      <span className="minimo" />
                    </span>
                    <span className="alertas">
                      {m.alertas.length ? m.alertas.map(a => <span key={a} className={'badge ' + ALERTAS[a].tono}>{ALERTAS[a].icono} {ALERTAS[a].texto}</span>)
                        : <span className="badge bueno">✓ Sin alertas</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {!visibles.length && <p className="vacio">{ocupado ? 'Cargando…' : 'Ningún medicamento coincide con el filtro.'}</p>}
        </section>

        {detalle ? (
          <section className="tarjeta ficha" aria-live="polite">
            <div className="cabeza-ficha">
              <div>
                <h2>{detalle.nombre}</h2>
                <p className="sub">{detalle.presentacion} · mínimo {detalle.stock_minimo} unidades · próximo vencimiento {fecha(detalle.proximo_vencimiento)}</p>
              </div>
              <div className={'total' + (detalle.stock_vigente < detalle.stock_minimo ? ' bajo' : '')} aria-label="Unidades disponibles">
                <small>Disponible para entregar</small>
                <strong>{detalle.stock_vigente} <span>un.</span></strong>
                <small>
                  {detalle.unidades_por_vencer > 0 && <>{detalle.unidades_por_vencer} por vencer · </>}
                  {detalle.unidades_vencidas > 0 ? <>{detalle.unidades_vencidas} vencidas sin dar de baja</> : <>mínimo {detalle.stock_minimo}</>}
                </small>
              </div>
            </div>

            <h3>Lotes <small>en orden de salida (FEFO); los agotados van al final</small></h3>
            <table>
              <thead><tr><th>Lote</th><th>Vence</th><th>Estado</th><th className="num">Disponible</th><th /></tr></thead>
              <tbody>
                {detalle.lotes.map(l => {
                  const primero = fefo.plan[0]?.numero === l.numero && cantidad > 0;
                  return (
                    <tr key={l.id} className={l.disponible === 0 ? 'agotado' : ''}>
                      <td>{l.numero}{primero && <span className="sale"> ← sale primero</span>}</td>
                      <td>{fecha(l.vence)}</td>
                      <td><span className={'badge ' + ESTADO_LOTE[l.estado].tono}>{ESTADO_LOTE[l.estado].texto}</span></td>
                      <td className="num">{l.disponible} <small>/ {l.recibido}</small></td>
                      <td>{l.estado === 'vencido' && l.disponible > 0 &&
                        <button type="button" className="peligro" disabled={ocupado} onClick={() => darDeBaja(l.id)}>Dar de baja</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Mensaje zona="lotes" />

            <div className="formularios">
              <form onSubmit={dispensar}>
                <h3>Entregar</h3>
                <div className="campos">
                  <label>Cantidad<input type="number" min="1" max="1000" required value={entrega.cantidad}
                    onChange={e => setEntrega({ ...entrega, cantidad: e.target.value })} /></label>
                  <label className="crece">Motivo<input required minLength="3" maxLength="80" placeholder="Atención N° 1042" value={entrega.motivo}
                    onChange={e => setEntrega({ ...entrega, motivo: e.target.value })} /></label>
                </div>
                <p className={fefo.falta ? 'plan aviso' : 'plan'}>
                  {cantidad > 0 && (fefo.falta
                    ? `⚠ Solo hay ${detalle.stock_vigente} unidades vigentes.`
                    : 'Saldrá de: ' + fefo.plan.map(p => `${p.numero} (${p.cantidad})`).join(' + '))}
                </p>
                <button disabled={ocupado || fefo.falta > 0 || cantidad < 1}>Entregar</button>
                <Mensaje zona="entrega" />
              </form>

              <form onSubmit={recibir}>
                <h3>Recibir lote</h3>
                <div className="campos">
                  <label>N° de lote<input required maxLength="30" placeholder="PA2601" value={lote.numero}
                    onChange={e => setLote({ ...lote, numero: e.target.value })} /></label>
                  <label>Vence<input type="date" required min={manana()} value={lote.vence}
                    onChange={e => setLote({ ...lote, vence: e.target.value })} /></label>
                  <label>Cantidad<input type="number" min="1" max="10000" required value={lote.cantidad}
                    onChange={e => setLote({ ...lote, cantidad: e.target.value })} /></label>
                </div>
                <button className="secundario" disabled={ocupado}>Recibir</button>
                <Mensaje zona="lote" />
              </form>
            </div>

            <div className="cabeza-historial">
              <h3>Historial <small>de lo más reciente a lo más antiguo</small></h3>
              <div className="filtro-tipos" role="group" aria-label="Mostrar en el historial">
                {Object.entries(TIPOS).map(([tipo, t]) => (
                  <button key={tipo} type="button" className={'chip ' + t.tono} aria-pressed={tiposVisibles.includes(tipo)}
                    onClick={() => alternarTipo(tipo)}>
                    {tiposVisibles.includes(tipo) ? '✓ ' : ''}{t.plural} ({movimientos.filter(m => m.tipo === tipo).length})
                  </button>
                ))}
              </div>
            </div>
            {historial.length ? (
              <ul className="historial">
                {historial.map(m => (
                  <li key={m.clave}>
                    <span><span className={'badge ' + TIPOS[m.tipo].tono}>{TIPOS[m.tipo].texto}</span> {m.texto}</span>
                    <span className="num">{m.tipo === 'entrada' ? '+' : '−'}{m.cantidad} un. · {m.detalle}</span>
                    <small>{new Date(m.creado_en.replace(' ', 'T') + 'Z').toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}</small></li>
                ))}
              </ul>
            ) : <p className="vacio">{tiposVisibles.length ? 'No hay movimientos de ese tipo.' : 'Elige al menos un tipo de movimiento.'}</p>}
          </section>
        ) : (
          <section className="tarjeta ficha vacia"><p>Elige un medicamento para ver sus lotes, entregar o recibir stock.</p></section>
        )}
      </div>
    </main>
  );
}
