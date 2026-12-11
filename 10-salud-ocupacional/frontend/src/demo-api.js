// Simula en el navegador la API de Laravel (SaludController.php y Vigencia.php) para
// publicar la demo sin servidor. Usa los mismos datos de ejemplo que el seeder y guarda
// los cambios en localStorage.
import semilla from '../../backend/database/seeders/semilla.json';

const CLAVE = 'demo-salud-ocupacional-v1';
const DIAS_AVISO = 30;
const RESULTADOS = ['apto', 'apto_con_observaciones', 'no_apto'];

/** Fecha local en formato AAAA-MM-DD. */
const iso = (fecha) => [fecha.getFullYear(), String(fecha.getMonth() + 1).padStart(2, '0'),
  String(fecha.getDate()).padStart(2, '0')].join('-');
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const leerFecha = (texto) => { const [a, m, d] = texto.split('-').map(Number); return new Date(a, m - 1, d); };

/** Igual que Carbon::addMonthsNoOverflow: el 31 de enero + 1 mes es el 28 de febrero. */
function sumarMeses(fecha, meses) {
  const destino = new Date(fecha.getFullYear(), fecha.getMonth() + meses, 1);
  const ultimoDia = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate();
  destino.setDate(Math.min(fecha.getDate(), ultimoDia));
  return destino;
}

/** Réplica de Vigencia::evaluar. */
function evaluar(examen, meses) {
  if (!examen) return { estado: 'sin_examen', vence: null, dias: null };
  const vence = sumarMeses(leerFecha(examen.fecha), meses);
  const dias = Math.round((vence - hoy()) / 864e5);
  let estado = 'vigente';
  if (examen.resultado === 'no_apto') estado = 'no_apto';
  else if (dias < 0) estado = 'vencido';
  else if (dias <= DIAS_AVISO) estado = 'por_vencer';
  return { estado, vence: iso(vence), dias };
}

function crearBase() {
  const base = { empresas: [], protocolos: [], trabajadores: [], exposiciones: [], examenes: [] };
  semilla.empresas.forEach((e, i) => base.empresas.push({ id: i + 1, ...e }));
  semilla.protocolos.forEach((p, i) => base.protocolos.push({ id: i + 1, ...p }));
  const idProtocolo = (codigo) => base.protocolos.find(p => p.codigo === codigo).id;
  semilla.trabajadores.forEach((t, i) => {
    const id = i + 1;
    base.trabajadores.push({ id, rut: t.rut, nombre: t.nombre, cargo: t.cargo, empresa_id: t.empresa + 1 });
    t.exposiciones.forEach(codigo => base.exposiciones.push({ trabajador_id: id, protocolo_id: idProtocolo(codigo) }));
    t.examenes.forEach(x => {
      const fecha = hoy();
      fecha.setDate(fecha.getDate() - x.dias_atras);
      base.examenes.push({ id: base.examenes.length + 1, trabajador_id: id, protocolo_id: idProtocolo(x.protocolo),
        fecha: iso(fecha), resultado: x.resultado });
    });
  });
  return base;
}

function leer() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (guardado?.trabajadores && guardado?.examenes) return guardado;
  } catch { /* datos dañados: se vuelve a la semilla */ }
  return crearBase();
}

function guardar(bd) {
  try { localStorage.setItem(CLAVE, JSON.stringify(bd)); } catch { /* modo privado */ }
}

const json = (datos, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json' } });
const invalido = (errores) => json({ message: Object.values(errores)[0][0], errors: errores }, 422);

/** Réplica de SaludController::conEstado. */
function conEstado(bd, trabajador) {
  const empresa = bd.empresas.find(e => e.id === trabajador.empresa_id).nombre;
  const requisitos = bd.exposiciones.filter(x => x.trabajador_id === trabajador.id)
    .map(x => bd.protocolos.find(p => p.id === x.protocolo_id))
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
    .map(p => {
      const ultimo = bd.examenes.filter(e => e.trabajador_id === trabajador.id && e.protocolo_id === p.id)
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id)[0];
      return { protocolo_id: p.id, codigo: p.codigo, nombre: p.nombre,
        ultimo_examen: ultimo ? { fecha: ultimo.fecha, resultado: ultimo.resultado } : null,
        ...evaluar(ultimo, p.vigencia_meses) };
    });
  const habilitado = requisitos.every(r => r.estado === 'vigente' || r.estado === 'por_vencer');
  return { ...trabajador, empresa, habilitado, requisitos };
}

function atender(metodo, url, cuerpo) {
  const bd = leer();
  const ruta = url.pathname;
  if (metodo === 'GET' && ruta === '/api/empresas') {
    return json([...bd.empresas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
  }
  if (metodo === 'GET' && ruta === '/api/trabajadores') {
    const empresa = Number(url.searchParams.get('empresa_id')) || null;
    return json(bd.trabajadores.filter(t => !empresa || t.empresa_id === empresa)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(t => conEstado(bd, t)));
  }
  const historial = /^\/api\/trabajadores\/(\d+)\/examenes$/.exec(ruta);
  if (metodo === 'GET' && historial) {
    const id = Number(historial[1]);
    if (!bd.trabajadores.some(t => t.id === id)) return json({ message: 'Trabajador no encontrado.' }, 404);
    return json(bd.examenes.filter(e => e.trabajador_id === id)
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id)
      .map(e => {
        const p = bd.protocolos.find(x => x.id === e.protocolo_id);
        return { id: e.id, protocolo_id: p.id, codigo: p.codigo, protocolo: p.nombre, fecha: e.fecha, resultado: e.resultado };
      }));
  }
  if (metodo === 'POST' && ruta === '/api/examenes') {
    const errores = {};
    const trabajador = bd.trabajadores.find(t => t.id === cuerpo?.trabajador_id);
    if (!trabajador) errores.trabajador_id = ['El trabajador no existe.'];
    if (!bd.protocolos.some(p => p.id === cuerpo?.protocolo_id)) errores.protocolo_id = ['El protocolo no existe.'];
    if (typeof cuerpo?.fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(cuerpo.fecha) || iso(leerFecha(cuerpo.fecha)) !== cuerpo.fecha) {
      errores.fecha = ['La fecha no es válida.'];
    } else if (cuerpo.fecha > iso(hoy())) errores.fecha = ['La fecha del examen no puede ser futura.'];
    else if (cuerpo.fecha < '2000-01-01') errores.fecha = ['La fecha debe ser posterior al año 2000.'];
    if (!RESULTADOS.includes(cuerpo?.resultado)) errores.resultado = ['El resultado no es válido.'];
    if (Object.keys(errores).length) return invalido(errores);
    if (!bd.exposiciones.some(x => x.trabajador_id === trabajador.id && x.protocolo_id === cuerpo.protocolo_id)) {
      return invalido({ protocolo_id: ['El trabajador no está expuesto a este protocolo.'] });
    }
    bd.examenes.push({ id: Math.max(0, ...bd.examenes.map(e => e.id)) + 1, trabajador_id: trabajador.id,
      protocolo_id: cuerpo.protocolo_id, fecha: cuerpo.fecha, resultado: cuerpo.resultado });
    guardar(bd);
    return json(conEstado(bd, trabajador), 201);
  }
  return json({ message: 'Ruta no encontrada.' }, 404);
}

/** Restablece los datos de ejemplo (botón "Reiniciar demo"). */
window.reiniciarDemo = () => { localStorage.removeItem(CLAVE); };

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (recurso, opciones = {}) => {
  if (typeof recurso !== 'string' || !recurso.startsWith('/api/')) return fetchOriginal(recurso, opciones);
  await new Promise(listo => setTimeout(listo, 150));
  const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
  return atender((opciones.method || 'GET').toUpperCase(), new URL(recurso, location.origin), cuerpo);
};
