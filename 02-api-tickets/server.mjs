/**
 * API REST de mesa de ayuda: tickets con flujo de estados, filtros, paginación y métricas.
 * Usa solo módulos nativos de Node.js (http y sqlite).
 *
 * Uso: node server.mjs  (puerto en PORT, base en TICKETS_DB)
 * @module server
 */
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const estados = ['abierto', 'en_progreso', 'resuelto'];
const prioridades = ['baja', 'media', 'alta'];
/** Estados a los que puede pasar un ticket desde cada estado. */
const transiciones = {
  abierto: ['en_progreso'],
  en_progreso: ['abierto', 'resuelto'],
  resuelto: ['abierto'],
};

const rutaDb = process.env.TICKETS_DB ?? fileURLToPath(new URL('./tickets.sqlite', import.meta.url));
const db = new DatabaseSync(rutaDb);
db.exec(`
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL CHECK (length(titulo) BETWEEN 3 AND 100),
    prioridad TEXT NOT NULL CHECK (prioridad IN ('baja', 'media', 'alta')),
    estado TEXT NOT NULL DEFAULT 'abierto'
      CHECK (estado IN ('abierto', 'en_progreso', 'resuelto')),
    creado_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);
const obtener = db.prepare('SELECT * FROM tickets WHERE id = ?');
const crear = db.prepare('INSERT INTO tickets (titulo, prioridad) VALUES (?, ?) RETURNING *');
const actualizar = db.prepare(`
  UPDATE tickets SET estado = ?, actualizado_en = CURRENT_TIMESTAMP
  WHERE id = ? AND estado = ? RETURNING *
`);
const listar = db.prepare(`
  SELECT * FROM tickets WHERE (? IS NULL OR estado = ?) AND (? IS NULL OR prioridad = ?)
  ORDER BY id DESC LIMIT ? OFFSET ?
`);
const contar = db.prepare('SELECT estado, COUNT(*) AS cantidad FROM tickets GROUP BY estado');

/** Error con código HTTP; el manejador central lo convierte en respuesta JSON. */
class ErrorHttp extends Error {
  /**
   * @param {number} status Código HTTP de la respuesta.
   * @param {string} mensaje Mensaje para el cliente.
   */
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

/**
 * Envía una respuesta JSON.
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} datos Cuerpo a serializar.
 * @param {Record<string, string>} [headers] Encabezados adicionales.
 */
function responder(res, status, datos, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(datos));
}

/**
 * Lee el cuerpo como objeto JSON. Exige Content-Type application/json y un máximo de 8 KB.
 * @param {import('node:http').IncomingMessage} req
 * @returns {Promise<Record<string, unknown>>}
 * @throws {ErrorHttp} 415, 413 o 400 según el problema.
 */
async function leerJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    req.resume();
    throw new ErrorHttp(415, 'Envía el cuerpo como application/json.');
  }
  const bloques = [];
  let total = 0;
  for await (const bloque of req.iterator({ destroyOnReturn: false })) {
    total += bloque.length;
    if (total > 8192) {
      req.resume();
      throw new ErrorHttp(413, 'El cuerpo supera los 8 KB.');
    }
    bloques.push(bloque);
  }
  let cuerpo;
  try {
    cuerpo = JSON.parse(Buffer.concat(bloques).toString('utf8'));
  } catch {
    throw new ErrorHttp(400, 'El JSON no es válido.');
  }
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    throw new ErrorHttp(400, 'Se requiere un objeto JSON.');
  }
  return cuerpo;
}

/**
 * Responde 405 (con el encabezado Allow) si el método no está permitido en la ruta.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string[]} permitidos
 */
function validarMetodo(req, res, permitidos) {
  if (!permitidos.includes(req.method)) {
    res.setHeader('Allow', permitidos.join(', '));
    throw new ErrorHttp(405, 'Método no permitido.');
  }
}

/**
 * Lee un parámetro entero de la URL dentro de un rango.
 * @param {URLSearchParams} params
 * @param {string} campo
 * @param {number} predeterminado Valor si el parámetro no viene.
 * @param {number} minimo
 * @param {number} maximo
 * @returns {number}
 * @throws {ErrorHttp} 400 si no es un entero válido.
 */
function leerEntero(params, campo, predeterminado, minimo, maximo) {
  const texto = params.get(campo);
  if (texto === null) return predeterminado;
  const valor = Number(texto);
  if (!/^\d+$/.test(texto) || !Number.isSafeInteger(valor) || valor < minimo || valor > maximo) {
    throw new ErrorHttp(400, `${campo} debe ser un entero entre ${minimo} y ${maximo}.`);
  }
  return valor;
}

/**
 * Enruta la solicitud y aplica las reglas de negocio.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
async function atender(req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  if (pathname === '/tickets') {
    validarMetodo(req, res, ['GET', 'POST']);
    if (req.method === 'POST') {
      const cuerpo = await leerJson(req);
      const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo.trim() : '';
      const longitud = [...titulo].length;
      if (longitud < 3 || longitud > 100 || titulo.includes('\u0000')) {
        throw new ErrorHttp(400, 'El título debe tener entre 3 y 100 caracteres válidos.');
      }
      if (!prioridades.includes(cuerpo.prioridad)) {
        throw new ErrorHttp(400, 'Prioridad válida: baja, media o alta.');
      }
      const ticket = crear.get(titulo, cuerpo.prioridad);
      return responder(res, 201, ticket, { Location: `/tickets/${ticket.id}` });
    }
    const estado = searchParams.get('estado');
    const prioridad = searchParams.get('prioridad');
    if ((estado !== null && !estados.includes(estado)) ||
        (prioridad !== null && !prioridades.includes(prioridad))) {
      throw new ErrorHttp(400, 'El estado o la prioridad del filtro no es válido.');
    }
    const limite = leerEntero(searchParams, 'limite', 20, 1, 100);
    const desde = leerEntero(searchParams, 'desde', 0, 0, Number.MAX_SAFE_INTEGER);
    return responder(res, 200, { datos: listar.all(estado, estado, prioridad, prioridad, limite, desde), limite, desde });
  }

  if (pathname === '/metricas') {
    validarMetodo(req, res, ['GET']);
    const porEstado = Object.fromEntries(estados.map(estado => [estado, 0]));
    for (const fila of contar.all()) porEstado[fila.estado] = fila.cantidad;
    const total = Object.values(porEstado).reduce((suma, cantidad) => suma + cantidad, 0);
    return responder(res, 200, { total, por_estado: porEstado });
  }

  const rutaTicket = /^\/tickets\/([1-9]\d*)$/.exec(pathname);
  if (!rutaTicket) throw new ErrorHttp(404, 'Ruta no encontrada.');
  validarMetodo(req, res, ['GET', 'PATCH']);
  const id = Number(rutaTicket[1]);
  const ticket = Number.isSafeInteger(id) ? obtener.get(id) : undefined;
  if (!ticket) throw new ErrorHttp(404, 'Ticket no encontrado.');
  if (req.method === 'GET') return responder(res, 200, ticket);
  const { estado } = await leerJson(req);
  if (!estados.includes(estado)) throw new ErrorHttp(400, 'Estado no válido.');
  if (!transiciones[ticket.estado].includes(estado)) {
    throw new ErrorHttp(409, 'Transición de estado no permitida.');
  }
  const actualizado = actualizar.get(estado, id, ticket.estado);
  if (!actualizado) throw new ErrorHttp(409, 'El estado cambió. Consulta el ticket e inténtalo de nuevo.');
  return responder(res, 200, actualizado);
}

/** Servidor HTTP exportado para poder levantarlo en las pruebas. */
export const server = createServer(async (req, res) => {
  try {
    await atender(req, res);
  } catch (error) {
    if (error instanceof ErrorHttp) return responder(res, error.status, { error: error.message });
    console.error(error);
    return responder(res, 500, { error: 'Error interno.' });
  }
});

// Al detener el servidor se cierra la base, así no queda el archivo bloqueado.
server.on('close', () => db.close());

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.env.PORT ?? 3000);
  server.listen(puerto, '127.0.0.1', function () {
    console.log(`API en http://127.0.0.1:${this.address().port}`);
  });
}
