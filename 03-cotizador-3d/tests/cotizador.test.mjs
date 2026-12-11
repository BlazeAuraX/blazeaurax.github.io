// Pruebas del cálculo y del CSV. Desde 03-cotizador-3d:  node --test
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { calcular, cotizacionCsv } = createRequire(import.meta.url)('../cotizador.js');

const EJEMPLO = {
  gramos: 165, horas: 6.5, filamento: 14000, potencia: 120,
  tarifa: 233.29, maquina: 600, extras: 1200, margen: 35,
};

test('desglosa el ejemplo de la interfaz', () => {
  assert.deepEqual(calcular(EJEMPLO), {
    material: 2310, energia: 182, equipo: 3900, adicionales: 1200,
    costo: 7592, precio: 11680, ganancia: 4088,
  });
});

test('el precio nunca queda bajo el margen objetivo', () => {
  for (const margen of [0, 10, 33, 50, 90]) {
    const { costo, precio } = calcular({ ...EJEMPLO, margen });
    assert.ok((precio - costo) / precio >= margen / 100 - 1e-9, `margen ${margen}%`);
  }
});

test('con margen 0 el precio es el costo', () => {
  const { costo, precio, ganancia } = calcular({ ...EJEMPLO, margen: 0 });
  assert.equal(precio, costo);
  assert.equal(ganancia, 0);
});

test('el CSV usa punto y coma, BOM y comillas', () => {
  const csv = cotizacionCsv('Soporte "A"', EJEMPLO, calcular(EJEMPLO));
  assert.ok(csv.startsWith('﻿"Concepto";"Valor";"Unidad"\r\n'));
  assert.match(csv, /"Pieza";"Soporte ""A""";""/);
  assert.match(csv, /"Duración";"6,5";"h"/);
  assert.match(csv, /"Precio sugerido";"11680";"CLP"/);
});

test('neutraliza fórmulas en el nombre de la pieza', () => {
  for (const nombre of ['=HYPERLINK("x")', '+1', '-1', '@SUM(A1)', ' \t=1']) {
    const csv = cotizacionCsv(nombre, EJEMPLO, calcular(EJEMPLO));
    const celda = csv.split('\r\n')[1].split(';')[1];
    assert.ok(celda.startsWith(`"'`), `debe anteponer comilla simple a ${JSON.stringify(nombre)}`);
  }
});
