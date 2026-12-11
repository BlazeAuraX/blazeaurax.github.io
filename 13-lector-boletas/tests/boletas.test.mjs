// Pruebas del lector de boletas. Ejecutar con:  node --test 13-lector-boletas/tests/boletas.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aCsv, desglose, digitoVerificador, estado, extraer, leerFecha, leerRut, monto, validar } from '../src/boletas.js';

const HOY = '2026-12-11';

// Texto tal como lo entrega el OCR: espacios irregulares, "$" sueltos y alguna letra por número.
const BOLETA = `
FERRETERIA LOS AROMOS SPA
R.U.T.: 76.543.210-3
Av. Ejemplo 1234, Santiago
BOLETA ELECTRONICA
N° 004521
Fecha: 05/12/2026 14:32
CANT DESCRIPCION TOTAL
2 TORNILLO CABEZA PLANA 3/8   1.980
1 MARTILLO CARPINTERO 12.990
3 LIJA AL AGUA N 120 2.370
1 CINTA AISLANTE NEGRA 1.29O
NETO 15.655
IVA 19% 2.975
T0TAL $ 18.630
DOCUMENTO DE EJEMPLO - SIN VALIDEZ TRIBUTARIA
`;

const FACTURA = `
DISTRIBUIDORA PACIFICO SUR LTDA
RUT 77.218.904-4
FACTURA ELECTRONICA
FOLIO 18342
Fecha emision: 28-11-2026
10 RESMA CARTA 75G 42.900
5 TONER NEGRO 89.500
20 ARCHIVADOR LOMO ANCHO 35.800
NETO 168.200
IVA 19% 31.958
TOTAL 200.158
`;

test('montos con separador de miles, signo peso y letras confundidas', () => {
  assert.equal(monto('$ 14.970'), 14970);
  assert.equal(monto('1.29O'), 1290);
  assert.equal(monto('12,990'), 12990);
  assert.equal(monto('12.99'), null);
  assert.equal(monto(''), null);
});

test('RUT: dígito verificador, incluido K y 0', () => {
  assert.equal(digitoVerificador(76543210), '3');
  assert.equal(digitoVerificador(11111111), '1');
  assert.equal(digitoVerificador(1000013), '0');
  assert.equal(digitoVerificador(12345670), 'K');
  assert.deepEqual(leerRut('RUT 76543210 - 3'), { cuerpo: '76543210', dv: '3', formateado: '76.543.210-3', valido: true });
  assert.equal(leerRut('76.543.210-4').valido, false);
  assert.equal(leerRut('sin rut'), null);
});

test('fechas reales en varios formatos', () => {
  assert.equal(leerFecha('Fecha: 05/12/2026 14:32'), '2026-12-05');
  assert.equal(leerFecha('28-11-2026'), '2026-11-28');
  assert.equal(leerFecha('1.3.26'), '2026-03-01');
  assert.equal(leerFecha('31/02/2026'), null);
});

test('extrae una boleta con neto, IVA y productos', () => {
  const doc = extraer(BOLETA);
  assert.equal(doc.tipo, 'boleta');
  assert.equal(doc.emisor, 'FERRETERIA LOS AROMOS SPA');
  assert.equal(doc.rut, '76.543.210-3');
  assert.equal(doc.folio, 4521);
  assert.equal(doc.fecha, '2026-12-05');
  assert.deepEqual(doc.items.map(i => [i.cantidad, i.monto]), [[2, 1980], [1, 12990], [3, 2370], [1, 1290]]);
  assert.equal(doc.items[2].descripcion, 'LIJA AL AGUA N 120');
  assert.deepEqual([doc.neto, doc.iva, doc.total], [15655, 2975, 18630]);
  assert.equal(estado(validar(doc, { hoy: HOY })), 'ok');
});

test('folio aunque el OCR lea "N°" como "NI" o "N*"', () => {
  assert.equal(extraer(BOLETA.replace('N° 004521', 'NI 004521')).folio, 4521);
  assert.equal(extraer(BOLETA.replace('N° 004521', 'N* 004521')).folio, 4521);
  assert.equal(extraer('BOLETA ELECTRONICA N° 000187').folio, 187);
});

test('boleta real de estacionamiento: mes en letras, frase legal del IVA y total redondeado', () => {
  const texto = `CONCESIONES COQUIMBO S.A
R.U.T.: 76.161.374-K
BOLETA ELECTRONICA N° 7045119
Sucursal: Coquimbo
28 AGO 2026 13:52:11
$ 31,00 el minuto
09:00 a 21:00 horas
HORA : 13:33:58 a 13:52:11
TIEMPO ESTACIONADO: 18
MONTO NETO : $469
IVA : $89
TOTAL VENTA : $558
TOTAL A PAGAR : $560
El IVA de esta boleta es $89`;
  const doc = extraer(texto);
  assert.equal(doc.fecha, '2026-08-28');
  assert.deepEqual([doc.neto, doc.iva, doc.total], [469, 89, 558]);
  assert.equal(doc.items.length, 0);
  assert.equal(doc.folio, 7045119);
  assert.equal(estado(validar(doc, { hoy: HOY })), 'alerta');
  assert.equal(extraer('El IVA de esta boleta es $1.596\nTOTAL $ 9.996').iva, 1596);
  assert.equal(leerFecha('05 DIC 2026'), '2026-12-05');
});

test('sin neto, un IVA mal leído se detecta comparándolo con el total', () => {
  const base = { tipo: 'boleta', rut: '76.161.374-K', folio: 1, fecha: '2026-08-28', items: [], neto: null, total: 558 };
  const nivelIva = (iva) => validar({ ...base, iva }, { hoy: HOY }).find(x => x.campo === 'iva')?.nivel;
  assert.equal(nivelIva(853), 'error');
  assert.equal(nivelIva(70), 'alerta');
  assert.equal(nivelIva(89), undefined);
});

test('extrae una factura y valida que los productos sumen el neto', () => {
  const doc = extraer(FACTURA);
  assert.equal(doc.tipo, 'factura');
  assert.equal(doc.folio, 18342);
  assert.equal(doc.fecha, '2026-11-28');
  assert.equal(doc.items.length, 3);
  const v = validar(doc, { hoy: HOY });
  assert.equal(estado(v), 'ok');
  assert.match(v.find(x => x.campo === 'items').mensaje, /suman el neto/);
});

test('detecta suma que no cuadra, RUT inválido y fecha futura', () => {
  const doc = extraer(BOLETA.replace('76.543.210-3', '76.543.210-9').replace('05/12/2026', '24/12/2026')
    .replace('T0TAL $ 18.630', 'TOTAL $ 19.630').replace('NETO 15.655\nIVA 19% 2.975\n', ''));
  const v = validar(doc, { hoy: HOY });
  const errores = v.filter(x => x.nivel === 'error').map(x => x.campo);
  assert.deepEqual(errores, ['rut', 'fecha', 'items']);
  assert.match(v.find(x => x.campo === 'rut').mensaje, /debería ser 3/);
  assert.match(v.find(x => x.campo === 'items').mensaje, /diferencia de \$1\.000/);
});

test('detecta un documento ya registrado y un IVA mal calculado', () => {
  const doc = extraer(FACTURA.replace('IVA 19% 31.958', 'IVA 19% 30.000').replace('TOTAL 200.158', 'TOTAL 198.200'));
  const v = validar(doc, { hoy: HOY, registrados: [{ tipo: 'factura', rut: '77.218.904-4', folio: 18342 }] });
  assert.equal(v.find(x => x.campo === 'folio').nivel, 'error');
  assert.equal(v.find(x => x.campo === 'iva').nivel, 'alerta');
});

test('texto ilegible: no inventa datos y pide completarlos', () => {
  const doc = extraer('@@ ### \n ~~~');
  assert.deepEqual([doc.rut, doc.fecha, doc.total, doc.items.length], [null, null, null, 0]);
  assert.equal(estado(validar(doc, { hoy: HOY })), 'error');
});

test('desglose calcula neto e IVA si la boleta no los muestra', () => {
  assert.deepEqual(desglose({ neto: null, iva: null, total: 11900 }), { neto: 10000, iva: 1900, calculado: true });
  assert.deepEqual(desglose({ neto: 100, iva: 19, total: 119 }), { neto: 100, iva: 19, calculado: false });
});

test('CSV para Excel: BOM, punto y coma, comillas y crédito fiscal solo en facturas', () => {
  const csv = aCsv([
    { tipo: 'factura', folio: 18342, fecha: '2026-11-28', rut: '77.218.904-4', emisor: 'Pacífico; Sur', neto: 168200, iva: 31958, total: 200158 },
    { tipo: 'boleta', folio: 4521, fecha: '2026-12-05', rut: '76.543.210-3', emisor: 'Los Aromos', neto: null, iva: null, total: 11900 },
  ]);
  const filas = csv.replace('﻿', '').trim().split('\r\n');
  assert.ok(csv.startsWith('﻿'));
  assert.equal(filas[1], 'factura;18342;2026-11-28;77.218.904-4;"Pacífico; Sur";168200;31958;200158;31958');
  assert.equal(filas[2], 'boleta;4521;2026-12-05;76.543.210-3;Los Aromos;10000;1900;11900;0');
});

test('corrige con la aritmética montos donde el OCR leyó "$" como un dígito', () => {
  const doc = extraer('MONTO NETO : 463\nIVA : 589\nTOTAL VENTA : $558\nTOTAL A PAGAR : $560\nEl IVA de esta boleta es 589');
  assert.deepEqual([doc.neto, doc.iva, doc.total], [469, 89, 558]);
  assert.deepEqual(doc.ajustes, ['neto', 'iva']);
  const bien = extraer(BOLETA);
  assert.deepEqual(bien.ajustes, []);
  const conError = extraer('TOTAL $ 11.200');
  assert.deepEqual([conError.total, conError.ajustes], [11200, []]);
});

test('texto real del OCR de una foto, con letras confundidas en las etiquetas', () => {
  const texto = 'CONCESIONES COQuIVAd S.A.\nRUT: 76161374-K\n28 AGO 2026 *3:52::3\nNONTO NETO : $469\nIVA . $89\n'
    + 'TOTAL VENTA * $558\nTOTAL A PAGAR : $560\nEl IVA de esta boleta es $89';
  const doc = extraer(texto);
  assert.deepEqual([doc.neto, doc.iva, doc.total, doc.fecha, doc.rut], [469, 89, 558, '2026-08-28', '76.161.374-K']);
});
