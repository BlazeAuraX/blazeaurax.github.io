// Simula en el navegador la API de Laravel (MedicamentosController.php) para publicar la
// demo sin servidor. Usa los mismos datos de ejemplo que el seeder y guarda los cambios
// en localStorage.
import semilla from '../../backend/database/seeders/semilla.json';

const CLAVE = 'demo-medicamentos-v2';
const DIAS_AVISO = 60;

const iso = (fecha) => [fecha.getFullYear(), String(fecha.getMonth() + 1).padStart(2, '0'),
  String(fecha.getDate()).padStart(2, '0')].join('-');
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const enDias = (dias) => { const d = hoy(); d.setDate(d.getDate() + dias); return iso(d); };
const ahora = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

function crearBase() {
  const base = { medicamentos: [], lotes: [], dispensaciones: [], detalle: [], bajas: [] };
  semilla.medicamentos.forEach((m, i) => {
    const id = i + 1;
    base.medicamentos.push({ id, codigo: m.codigo, nombre: m.nombre, presentacion: m.presentacion, stock_minimo: m.stock_minimo });
    m.lotes.forEach(l => base.lotes.push({ id: base.lotes.length + 1, medicamento_id: id, numero: l.numero,
      vence: enDias(l.vence_en_dias), recibido: l.cantidad, disponible: l.cantidad,
      recibido_en: enDias(-30) + ' 12:00:00' }));
  });
  return base;
}

function leer() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (guardado?.medicamentos && guardado?.lotes) return guardado;
  } catch { /* datos dañados: se vuelve a la semilla */ }
  return crearBase();
}

function guardar(bd) {
  try { localStorage.setItem(CLAVE, JSON.stringify(bd)); } catch { /* modo privado */ }
}

const json = (datos, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json' } });
const invalido = (errores) => json({ message: Object.values(errores)[0][0], errors: errores }, 422);
const siguiente = (filas) => Math.max(0, ...filas.map(f => f.id)) + 1;

/** Réplica de estadoLote. */
function estadoLote(vence) {
  const [a, m, d] = vence.split('-').map(Number);
  const dias = Math.round((new Date(a, m - 1, d) - hoy()) / 864e5);
  if (dias < 0) return 'vencido';
  return dias <= DIAS_AVISO ? 'por_vencer' : 'vigente';
}

/** Réplica de resumen(). */
function resumen(medicamento, lotes) {
  let vigente = 0, vencido = 0, porVencer = 0, proximo = null;
  for (const lote of lotes.filter(l => l.disponible > 0)) {
    const estado = estadoLote(lote.vence);
    if (estado === 'vencido') { vencido += lote.disponible; continue; }
    vigente += lote.disponible;
    if (estado === 'por_vencer') porVencer += lote.disponible;
    if (proximo === null || lote.vence < proximo) proximo = lote.vence;
  }
  const alertas = [];
  if (vencido > 0) alertas.push('vencido');
  if (vigente < medicamento.stock_minimo) alertas.push('bajo_minimo');
  if (porVencer > 0) alertas.push('por_vencer');
  return { ...medicamento, stock_vigente: vigente, unidades_vencidas: vencido, unidades_por_vencer: porVencer,
    proximo_vencimiento: proximo, alertas };
}

const ordenarLotes = (a, b) => a.vence.localeCompare(b.vence) || a.id - b.id;

function atender(metodo, ruta, cuerpo) {
  const bd = leer();
  const lotesDe = (id) => bd.lotes.filter(l => l.medicamento_id === id);

  if (metodo === 'GET' && ruta === '/api/medicamentos') {
    return json([...bd.medicamentos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .map(m => resumen(m, lotesDe(m.id))));
  }

  const med = /^\/api\/medicamentos\/(\d+)(\/lotes|\/dispensaciones)?$/.exec(ruta);
  if (med) {
    const id = Number(med[1]);
    const medicamento = bd.medicamentos.find(m => m.id === id);
    if (!medicamento) return json({ message: 'Medicamento no encontrado.' }, 404);

    if (metodo === 'GET' && !med[2]) {
      const entregas = bd.dispensaciones.filter(d => d.medicamento_id === id).sort((a, b) => b.id - a.id).slice(0, 20);
      return json({
        ...resumen(medicamento, lotesDe(id)),
        lotes: lotesDe(id).sort((a, b) => (a.disponible === 0) - (b.disponible === 0) || ordenarLotes(a, b))
          .map(l => ({ ...l, estado: l.disponible > 0 ? estadoLote(l.vence)
            : bd.bajas.some(b => b.lote_id === l.id) ? 'dado_de_baja' : 'agotado' })),
        bajas: bd.bajas.filter(b => lotesDe(id).some(l => l.id === b.lote_id)).sort((a, b) => b.id - a.id).slice(0, 20)
          .map(b => ({ ...b, numero: bd.lotes.find(l => l.id === b.lote_id).numero })),
        dispensaciones: entregas.map(e => ({ ...e, lotes: bd.detalle.filter(x => x.dispensacion_id === e.id)
          .map(x => ({ numero: bd.lotes.find(l => l.id === x.lote_id).numero, cantidad: x.cantidad })) })),
      });
    }

    if (metodo === 'POST' && med[2] === '/lotes') {
      const numero = typeof cuerpo?.numero === 'string' ? cuerpo.numero.trim().toUpperCase() : '';
      const errores = {};
      if (!numero || numero.length > 30 || !/^[A-Z0-9][A-Z0-9-]*$/.test(numero)) {
        errores.numero = ['El número de lote solo admite letras, números y guion (máx. 30).'];
      }
      if (typeof cuerpo?.vence !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(cuerpo.vence)) errores.vence = ['La fecha no es válida.'];
      else if (cuerpo.vence <= iso(hoy())) errores.vence = ['No se puede recibir un lote vencido o que vence hoy.'];
      if (!Number.isInteger(cuerpo?.cantidad) || cuerpo.cantidad < 1 || cuerpo.cantidad > 10000) {
        errores.cantidad = ['La cantidad debe ser un entero entre 1 y 10.000.'];
      }
      if (Object.keys(errores).length) return invalido(errores);
      if (lotesDe(id).some(l => l.numero === numero)) {
        return invalido({ numero: ['Ese número de lote ya existe para este medicamento.'] });
      }
      const lote = { id: siguiente(bd.lotes), medicamento_id: id, numero, vence: cuerpo.vence,
        recibido: cuerpo.cantidad, disponible: cuerpo.cantidad, recibido_en: ahora() };
      bd.lotes.push(lote);
      guardar(bd);
      return json(lote, 201);
    }

    if (metodo === 'POST' && med[2] === '/dispensaciones') {
      const errores = {};
      if (!Number.isInteger(cuerpo?.cantidad) || cuerpo.cantidad < 1 || cuerpo.cantidad > 1000) {
        errores.cantidad = ['La cantidad debe ser un entero entre 1 y 1.000.'];
      }
      const motivo = typeof cuerpo?.motivo === 'string' ? cuerpo.motivo.trim() : '';
      if (motivo.length < 3 || motivo.length > 80) errores.motivo = ['El motivo debe tener entre 3 y 80 caracteres.'];
      if (Object.keys(errores).length) return invalido(errores);
      // FEFO: lotes no vencidos, del que vence antes al último.
      const lotes = lotesDe(id).filter(l => l.vence >= iso(hoy()) && l.disponible > 0).sort(ordenarLotes);
      const vigente = lotes.reduce((s, l) => s + l.disponible, 0);
      if (vigente < cuerpo.cantidad) return json({ message: `Stock vigente insuficiente: hay ${vigente} unidades.` }, 409);
      const entrega = { id: siguiente(bd.dispensaciones), medicamento_id: id, cantidad: cuerpo.cantidad, motivo, creado_en: ahora() };
      bd.dispensaciones.push(entrega);
      let pendiente = cuerpo.cantidad;
      const detalle = [];
      for (const lote of lotes) {
        if (pendiente === 0) break;
        const sale = Math.min(pendiente, lote.disponible);
        lote.disponible -= sale;
        bd.detalle.push({ dispensacion_id: entrega.id, lote_id: lote.id, cantidad: sale });
        detalle.push({ numero: lote.numero, cantidad: sale });
        pendiente -= sale;
      }
      guardar(bd);
      return json({ id: entrega.id, cantidad: entrega.cantidad, lotes: detalle }, 201);
    }
  }

  const baja = /^\/api\/lotes\/(\d+)\/baja$/.exec(ruta);
  if (metodo === 'POST' && baja) {
    const lote = bd.lotes.find(l => l.id === Number(baja[1]));
    if (!lote) return json({ message: 'Lote no encontrado.' }, 404);
    if (lote.vence >= iso(hoy())) return json({ message: 'Solo se pueden dar de baja lotes vencidos.' }, 409);
    if (lote.disponible === 0) return json({ message: 'El lote ya no tiene unidades.' }, 409);
    bd.bajas.push({ id: siguiente(bd.bajas), lote_id: lote.id, cantidad: lote.disponible, creado_en: ahora() });
    lote.disponible = 0;
    guardar(bd);
    return json(lote, 201);
  }
  return json({ message: 'Ruta no encontrada.' }, 404);
}

/** Restablece los datos de ejemplo (botón "Reiniciar datos"). */
window.reiniciarDemo = () => { localStorage.removeItem(CLAVE); };

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (recurso, opciones = {}) => {
  if (typeof recurso !== 'string' || !recurso.startsWith('/api/')) return fetchOriginal(recurso, opciones);
  await new Promise(listo => setTimeout(listo, 150));
  const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
  return atender((opciones.method || 'GET').toUpperCase(), new URL(recurso, location.origin).pathname, cuerpo);
};
