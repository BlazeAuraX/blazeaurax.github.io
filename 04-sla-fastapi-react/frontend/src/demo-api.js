// Simula en el navegador la API de FastAPI (backend/main.py y backend/dominio.py)
// para publicar la demo sin servidor. Los datos se guardan en localStorage.
const CLAVE = 'demo-sla-v1';
const HORAS = { alta: 8, media: 24, baja: 48 };
const HORA = 3600e3;

function semilla() {
  const ahora = Date.now();
  const crear = (id, titulo, prioridad, haceHoras, cerradaHaceHoras = null) => {
    const creado = ahora - haceHoras * HORA;
    return {
      id, titulo, prioridad,
      creado_en: new Date(creado).toISOString(),
      vence_en: new Date(creado + HORAS[prioridad] * HORA).toISOString(),
      cerrado_en: cerradaHaceHoras === null ? null : new Date(ahora - cerradaHaceHoras * HORA).toISOString(),
    };
  };
  return [
    crear(1, 'Acceso a VPN para contratista', 'alta', 30, 25),
    crear(2, 'Reporte mensual de licencias', 'baja', 70, 10),
    crear(3, 'Error en planilla de remuneraciones', 'alta', 12),
    crear(4, 'Alta de usuario en ERP', 'media', 5),
    crear(5, 'Cambio de tóner en piso 3', 'baja', 20),
    crear(6, 'Revisión de respaldo semanal', 'media', 40),
  ];
}

function leer() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (Array.isArray(guardado)) return guardado;
  } catch { /* datos dañados: se vuelve a la semilla */ }
  return semilla();
}

function guardar(filas) {
  try { localStorage.setItem(CLAVE, JSON.stringify(filas)); } catch { /* modo privado */ }
}

// Igual que dominio.clasificar: compara el cierre (o el momento actual) con el vencimiento.
function clasificar(fila, ahora) {
  const fin = fila.cerrado_en ? Date.parse(fila.cerrado_en) : ahora;
  const vencido = fin > Date.parse(fila.vence_en);
  const estado = fila.cerrado_en
    ? (vencido ? 'cerrado_tarde' : 'cerrado_a_tiempo')
    : (vencido ? 'vencido' : 'en_plazo');
  return { ...fila, estado };
}

const json = (datos, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json' } });

function atender(metodo, url, cuerpo) {
  const ahora = Date.now();
  const filas = leer();
  if (url.pathname === '/api/solicitudes' && metodo === 'GET') {
    const estado = url.searchParams.get('estado');
    const datos = filas.map(fila => clasificar(fila, ahora)).sort((a, b) => b.id - a.id);
    return json({
      indicadores: {
        total: datos.length,
        vencidas: datos.filter(fila => fila.estado === 'vencido').length,
        cerradas_a_tiempo: datos.filter(fila => fila.estado === 'cerrado_a_tiempo').length,
      },
      datos: datos.filter(fila => !estado || fila.estado === estado),
    });
  }
  if (url.pathname === '/api/solicitudes' && metodo === 'POST') {
    const titulo = typeof cuerpo?.titulo === 'string' ? cuerpo.titulo.trim() : '';
    if (titulo.length < 3 || titulo.length > 100 || !(cuerpo?.prioridad in HORAS)) {
      return json({ detail: 'Datos no válidos' }, 422);
    }
    const nueva = {
      id: Math.max(0, ...filas.map(fila => fila.id)) + 1,
      titulo, prioridad: cuerpo.prioridad,
      creado_en: new Date(ahora).toISOString(),
      vence_en: new Date(ahora + HORAS[cuerpo.prioridad] * HORA).toISOString(),
      cerrado_en: null,
    };
    guardar([...filas, nueva]);
    return json(clasificar(nueva, ahora), 201);
  }
  const cierre = /^\/api\/solicitudes\/(\d+)\/cerrar$/.exec(url.pathname);
  if (cierre && metodo === 'PATCH') {
    const fila = filas.find(item => item.id === Number(cierre[1]));
    if (!fila) return json({ detail: 'Solicitud no encontrada' }, 404);
    fila.cerrado_en ??= new Date(ahora).toISOString();
    guardar(filas);
    return json(clasificar(fila, ahora));
  }
  return json({ detail: 'Not Found' }, 404);
}

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (recurso, opciones = {}) => {
  if (typeof recurso !== 'string' || !recurso.startsWith('/api/')) return fetchOriginal(recurso, opciones);
  const abortar = () => { if (opciones.signal?.aborted) throw new DOMException('Aborted', 'AbortError'); };
  abortar();
  await new Promise(listo => setTimeout(listo, 180));
  abortar();
  const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
  return atender((opciones.method || 'GET').toUpperCase(), new URL(recurso, location.origin), cuerpo);
};
