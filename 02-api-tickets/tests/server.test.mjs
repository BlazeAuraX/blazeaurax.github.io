// Pruebas de la API con el runner nativo de Node.js. Desde 02-api-tickets:  node --test
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

// Base temporal: se define antes de importar el servidor, que la abre al cargarse.
const carpeta = mkdtempSync(join(tmpdir(), 'tickets-'));
process.env.TICKETS_DB = join(carpeta, 'prueba.sqlite');
const { server } = await import('../server.mjs');

let base;
before(() => new Promise(listo => server.listen(0, '127.0.0.1', () => {
  base = `http://127.0.0.1:${server.address().port}`;
  listo();
})));
after(() => new Promise(listo => server.close(() => {
  rmSync(carpeta, { recursive: true, force: true });
  listo();
})));

/** Llama a la API y devuelve el código y el cuerpo JSON. */
async function llamar(metodo, ruta, cuerpo) {
  const opciones = { method: metodo };
  if (cuerpo !== undefined) {
    opciones.headers = { 'Content-Type': 'application/json' };
    opciones.body = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo);
  }
  const respuesta = await fetch(base + ruta, opciones);
  return { status: respuesta.status, cuerpo: await respuesta.json(), headers: respuesta.headers };
}

describe('crear tickets', () => {
  test('crea un ticket abierto y devuelve su ubicación', async () => {
    const { status, cuerpo, headers } = await llamar('POST', '/tickets', { titulo: '  Impresora  ', prioridad: 'alta' });
    assert.equal(status, 201);
    assert.equal(cuerpo.titulo, 'Impresora');
    assert.equal(cuerpo.estado, 'abierto');
    assert.equal(headers.get('location'), `/tickets/${cuerpo.id}`);
  });

  test('valida título, prioridad, JSON y tipo de contenido', async () => {
    assert.equal((await llamar('POST', '/tickets', { titulo: 'ab', prioridad: 'alta' })).status, 400);
    assert.equal((await llamar('POST', '/tickets', { titulo: 'Correo', prioridad: 'urgente' })).status, 400);
    assert.equal((await llamar('POST', '/tickets', '{malo')).status, 400);
    const sinTipo = await fetch(base + '/tickets', { method: 'POST', body: '{}' });
    assert.equal(sinTipo.status, 415);
  });
});

describe('flujo de estados', () => {
  test('permite abierto → en progreso → resuelto y rechaza saltos con 409', async () => {
    const { cuerpo: ticket } = await llamar('POST', '/tickets', { titulo: 'Clave de correo', prioridad: 'media' });
    const ruta = `/tickets/${ticket.id}`;
    assert.equal((await llamar('PATCH', ruta, { estado: 'resuelto' })).status, 409);
    assert.equal((await llamar('PATCH', ruta, { estado: 'en_progreso' })).status, 200);
    const resuelto = await llamar('PATCH', ruta, { estado: 'resuelto' });
    assert.equal(resuelto.cuerpo.estado, 'resuelto');
    assert.equal((await llamar('PATCH', ruta, { estado: 'cerrado' })).status, 400);
  });

  test('responde 404 y 405 en rutas o métodos inválidos', async () => {
    assert.equal((await llamar('GET', '/tickets/99999')).status, 404);
    assert.equal((await llamar('GET', '/otra')).status, 404);
    const borrar = await llamar('DELETE', '/tickets');
    assert.equal(borrar.status, 405);
    assert.equal(borrar.headers.get('allow'), 'GET, POST');
  });
});

describe('consultas', () => {
  test('filtra, pagina y valida parámetros', async () => {
    const { cuerpo } = await llamar('GET', '/tickets?prioridad=alta&limite=1');
    assert.equal(cuerpo.limite, 1);
    assert.ok(cuerpo.datos.every(t => t.prioridad === 'alta'));
    assert.equal((await llamar('GET', '/tickets?limite=0')).status, 400);
    assert.equal((await llamar('GET', '/tickets?estado=otro')).status, 400);
  });

  test('las métricas cuentan todos los estados', async () => {
    const { cuerpo } = await llamar('GET', '/metricas');
    const suma = Object.values(cuerpo.por_estado).reduce((a, b) => a + b, 0);
    assert.equal(cuerpo.total, suma);
    assert.deepEqual(Object.keys(cuerpo.por_estado), ['abierto', 'en_progreso', 'resuelto']);
  });
});
