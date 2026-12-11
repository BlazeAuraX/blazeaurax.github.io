// Simula en el navegador la API de Laravel (TorneosController.php y Llaves.php) para publicar
// la demo sin servidor. Usa los mismos datos de ejemplo que el seeder y guarda los cambios en
// localStorage.
import semilla from '../../backend/database/seeders/semilla.json';

interface Torneo { id: number; nombre: string; disciplina: string; cupos: number; }
interface Participante { id: number; torneo_id: number; nombre: string; }
interface Partido {
  id: number; torneo_id: number; ronda: number; posicion: number;
  local_id: number | null; visita_id: number | null;
  puntos_local: number | null; puntos_visita: number | null;
}
interface Base { torneos: Torneo[]; participantes: Participante[]; partidos: Partido[]; }

/** Error con código HTTP, como HttpException o ValidationException en Laravel. */
class ErrorApi extends Error {
  constructor(readonly status: number, mensaje: string, readonly errores?: Record<string, string[]>) {
    super(mensaje);
  }
}
const invalido = (campo: string, mensaje: string) => new ErrorApi(422, mensaje, { [campo]: [mensaje] });

const CLAVE = 'demo-torneos-v1';
const siguienteId = (filas: { id: number }[]) => Math.max(0, ...filas.map(f => f.id)) + 1;

// ---- Réplica de Llaves.php ----
function tamano(inscritos: number): number {
  let t = 2;
  while (t < inscritos) t *= 2;
  return t;
}

function ordenSiembra(t: number): number[] {
  let orden = [1, 2];
  while (orden.length < t) {
    const suma = orden.length * 2 + 1;
    orden = orden.flatMap(s => [s, suma - s]);
  }
  return orden;
}

function nombreRonda(partidos: number): string {
  return ({ 1: 'Final', 2: 'Semifinal', 4: 'Cuartos de final', 8: 'Octavos de final' } as Record<number, string>)[partidos]
    ?? `Ronda de ${partidos}`;
}

function ganador(p: Partido): number | null {
  if (p.ronda === 1 && p.local_id !== null && p.visita_id === null) return p.local_id;
  if (p.puntos_local === null || p.puntos_visita === null) return null;
  return p.puntos_local > p.puntos_visita ? p.local_id : p.visita_id;
}

const siguiente = (bd: Base, p: Partido) => bd.partidos.find(x =>
  x.torneo_id === p.torneo_id && x.ronda === p.ronda + 1 && x.posicion === Math.floor(p.posicion / 2));

function avanzar(bd: Base, p: Partido, id: number): void {
  const s = siguiente(bd, p);
  if (s) s[p.posicion % 2 === 0 ? 'local_id' : 'visita_id'] = id;
}

function iniciar(bd: Base, torneoId: number): void {
  if (bd.partidos.some(p => p.torneo_id === torneoId)) throw new ErrorApi(409, 'El torneo ya comenzó.');
  const ids = bd.participantes.filter(p => p.torneo_id === torneoId).sort((a, b) => a.id - b.id).map(p => p.id);
  if (ids.length < 2) throw new ErrorApi(409, 'Se necesitan al menos 2 participantes para comenzar.');
  const t = tamano(ids.length);
  const orden = ordenSiembra(t);
  for (let ronda = 1; ronda <= Math.log2(t); ronda++) {
    for (let posicion = 0; posicion < t >> ronda; posicion++) {
      bd.partidos.push({
        id: siguienteId(bd.partidos), torneo_id: torneoId, ronda, posicion,
        local_id: ronda === 1 ? ids[orden[2 * posicion] - 1] ?? null : null,
        visita_id: ronda === 1 ? ids[orden[2 * posicion + 1] - 1] ?? null : null,
        puntos_local: null, puntos_visita: null,
      });
    }
  }
  bd.partidos.filter(p => p.torneo_id === torneoId && p.ronda === 1 && p.visita_id === null)
    .forEach(p => avanzar(bd, p, p.local_id!));
}

function registrar(bd: Base, partidoId: number, local: number, visita: number): Partido {
  if (local === visita) throw invalido('puntos_visita', 'No puede haber empate: alguien debe avanzar.');
  const p = bd.partidos.find(x => x.id === partidoId);
  if (!p) throw new ErrorApi(404, 'Partido no encontrado.');
  if (p.local_id === null || p.visita_id === null) throw new ErrorApi(409, 'El partido aún no tiene a sus dos participantes.');
  const s = siguiente(bd, p);
  if (s && s.puntos_local !== null) throw new ErrorApi(409, 'No se puede cambiar: la ronda siguiente ya se jugó.');
  p.puntos_local = local;
  p.puntos_visita = visita;
  avanzar(bd, p, ganador(p)!);
  return p;
}

// ---- Réplica de TorneosController.php ----
function resumen(bd: Base, t: Torneo) {
  const partidos = bd.partidos.filter(p => p.torneo_id === t.id);
  const final = partidos.sort((a, b) => b.ronda - a.ronda)[0];
  const g = final ? ganador(final) : null;
  return {
    ...t,
    estado: !final ? 'inscripcion' : g !== null ? 'finalizado' : 'en_curso',
    inscritos: bd.participantes.filter(p => p.torneo_id === t.id).length,
    campeon: g !== null ? bd.participantes.find(p => p.id === g)!.nombre : null,
  };
}

function crearBase(): Base {
  const bd: Base = { torneos: [], participantes: [], partidos: [] };
  for (const datos of semilla.torneos) {
    const id = siguienteId(bd.torneos);
    bd.torneos.push({ id, nombre: datos.nombre, disciplina: datos.disciplina, cupos: datos.cupos });
    datos.participantes.forEach(nombre => bd.participantes.push({ id: siguienteId(bd.participantes), torneo_id: id, nombre }));
    if (datos.iniciar) iniciar(bd, id);
    for (const [ronda, posicion, local, visita] of datos.resultados) {
      const p = bd.partidos.find(x => x.torneo_id === id && x.ronda === ronda && x.posicion === posicion)!;
      registrar(bd, p.id, local, visita);
    }
  }
  return bd;
}

function leer(): Base {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
    if (guardado?.torneos && guardado?.partidos) return guardado;
  } catch { /* datos dañados: se vuelve a la semilla */ }
  return crearBase();
}

function guardar(bd: Base): void {
  try { localStorage.setItem(CLAVE, JSON.stringify(bd)); } catch { /* modo privado */ }
}

const texto = (valor: unknown) => (typeof valor === 'string' ? valor.trim() : '');
const entero = (valor: unknown, min: number, max: number) => Number.isInteger(valor) && (valor as number) >= min && (valor as number) <= max;

function atender(metodo: string, ruta: string, cuerpo: Record<string, unknown> | null): unknown {
  const bd = leer();
  if (ruta === '/api/torneos' && metodo === 'GET') {
    return [...bd.torneos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(t => resumen(bd, t));
  }
  if (ruta === '/api/torneos' && metodo === 'POST') {
    const nombre = texto(cuerpo?.['nombre']);
    const disciplina = texto(cuerpo?.['disciplina']);
    if (nombre.length < 3 || nombre.length > 80) throw invalido('nombre', 'El nombre debe tener entre 3 y 80 caracteres.');
    if (disciplina.length < 3 || disciplina.length > 40) throw invalido('disciplina', 'La disciplina debe tener entre 3 y 40 caracteres.');
    if (![4, 8, 16].includes(cuerpo?.['cupos'] as number)) throw invalido('cupos', 'Los cupos deben ser 4, 8 o 16.');
    if (bd.torneos.some(t => t.nombre === nombre)) throw invalido('nombre', 'Ya existe un torneo con ese nombre.');
    const torneo = { id: siguienteId(bd.torneos), nombre, disciplina, cupos: cuerpo!['cupos'] as number };
    bd.torneos.push(torneo);
    guardar(bd);
    return { status: 201, datos: resumen(bd, torneo) };
  }

  const t = /^\/api\/torneos\/(\d+)(\/participantes|\/iniciar)?$/.exec(ruta);
  if (t) {
    const torneo = bd.torneos.find(x => x.id === Number(t[1]));
    if (!torneo) throw new ErrorApi(404, 'Torneo no encontrado.');
    if (metodo === 'GET' && !t[2]) {
      const participantes = bd.participantes.filter(p => p.torneo_id === torneo.id).sort((a, b) => a.id - b.id);
      const nombre = (id: number | null) => participantes.find(p => p.id === id)?.nombre ?? null;
      const partidos = bd.partidos.filter(p => p.torneo_id === torneo.id)
        .sort((a, b) => a.ronda - b.ronda || a.posicion - b.posicion);
      const rondas = [...new Set(partidos.map(p => p.ronda))].map(r => {
        const deRonda = partidos.filter(p => p.ronda === r);
        return {
          nombre: nombreRonda(deRonda.length),
          partidos: deRonda.map(p => ({ ...p, local: nombre(p.local_id), visita: nombre(p.visita_id),
            ganador_id: ganador(p), bye: p.ronda === 1 && p.visita_id === null })),
        };
      });
      return { ...resumen(bd, torneo), participantes, rondas };
    }
    if (metodo === 'POST' && t[2] === '/participantes') {
      const nombre = texto(cuerpo?.['nombre']);
      if (nombre.length < 2 || nombre.length > 60) throw invalido('nombre', 'El nombre debe tener entre 2 y 60 caracteres.');
      if (bd.partidos.some(p => p.torneo_id === torneo.id)) throw new ErrorApi(409, 'La inscripción está cerrada: el torneo ya comenzó.');
      const inscritos = bd.participantes.filter(p => p.torneo_id === torneo.id);
      if (inscritos.length >= torneo.cupos) throw new ErrorApi(409, 'No quedan cupos.');
      if (inscritos.some(p => p.nombre === nombre)) throw invalido('nombre', 'Ese participante ya está inscrito.');
      const participante = { id: siguienteId(bd.participantes), torneo_id: torneo.id, nombre };
      bd.participantes.push(participante);
      guardar(bd);
      return { status: 201, datos: participante };
    }
    if (metodo === 'POST' && t[2] === '/iniciar') {
      iniciar(bd, torneo.id);
      guardar(bd);
      return { status: 201, datos: resumen(bd, torneo) };
    }
  }

  const r = /^\/api\/partidos\/(\d+)\/resultado$/.exec(ruta);
  if (r && metodo === 'POST') {
    if (!entero(cuerpo?.['puntos_local'], 0, 999) || !entero(cuerpo?.['puntos_visita'], 0, 999)) {
      throw invalido('puntos_local', 'Los puntos deben ser enteros entre 0 y 999.');
    }
    const p = registrar(bd, Number(r[1]), cuerpo!['puntos_local'] as number, cuerpo!['puntos_visita'] as number);
    guardar(bd);
    return { ...p, ganador_id: ganador(p) };
  }
  throw new ErrorApi(404, 'Ruta no encontrada.');
}

/** Restablece los datos de ejemplo (botón "Reiniciar datos"). */
(window as unknown as { reiniciarDemo: () => void }).reiniciarDemo = () => localStorage.removeItem(CLAVE);

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (recurso: RequestInfo | URL, opciones: RequestInit = {}) => {
  if (typeof recurso !== 'string' || !recurso.startsWith('/api/')) return fetchOriginal(recurso, opciones);
  await new Promise(listo => setTimeout(listo, 150));
  const json = (datos: unknown, status = 200) =>
    new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json' } });
  try {
    const cuerpo = opciones.body ? JSON.parse(opciones.body as string) : null;
    const resultado = atender((opciones.method ?? 'GET').toUpperCase(), new URL(recurso, location.origin).pathname, cuerpo);
    const conEstado = resultado as { status?: number; datos?: unknown };
    return conEstado?.status ? json(conEstado.datos, conEstado.status) : json(resultado);
  } catch (error) {
    if (error instanceof ErrorApi) {
      return json(error.errores ? { message: error.message, errors: error.errores } : { message: error.message }, error.status);
    }
    throw error;
  }
};
