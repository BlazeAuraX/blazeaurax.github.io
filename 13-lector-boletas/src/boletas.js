/**
 * Extracción y validación de boletas y facturas chilenas a partir del texto que entrega el OCR.
 *
 * Son funciones puras (no usan el navegador), así se prueban con node:test y la interfaz
 * solo se encarga de leer la imagen y mostrar los resultados.
 * @module boletas
 */

export const TASA_IVA = 0.19;

/** Monto al final de una línea: "$ 12.990", "12,990" o "12990" (acepta una O leída en vez de 0). */
const MONTO_FINAL = /\$?\s?(\d[\dOo]{0,2}(?:[.,]\s?[\dOo]{3})+|\d[\dOo]*)\s*$/;

/**
 * Corrige confusiones típicas del OCR dentro de un número (O→0, l/I→1, S→5, B→8).
 * @param {string} texto
 * @returns {string}
 */
export function limpiarNumero(texto) {
  return texto.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
}

/**
 * Convierte un monto en pesos a número: "$ 14.970" → 14970.
 * @param {string|number|null|undefined} texto
 * @returns {number|null} null si no es un monto válido.
 */
export function monto(texto) {
  if (texto == null || texto === '') return null;
  const limpio = limpiarNumero(String(texto)).replace(/[$\s]/g, '');
  if (!/^(\d{1,3}([.,]\d{3})+|\d+)$/.test(limpio)) return null;
  return Number(limpio.replace(/[.,]/g, ''));
}

/**
 * Formatea un monto como pesos chilenos: 14970 → "$14.970".
 * @param {number|null} valor
 * @returns {string}
 */
export function pesos(valor) {
  return valor == null ? '—' : '$' + Math.round(valor).toLocaleString('es-CL');
}

/**
 * Dígito verificador de un RUT (módulo 11).
 * @param {string|number} cuerpo Número sin puntos ni dígito verificador.
 * @returns {string} '0'-'9' o 'K'.
 */
export function digitoVerificador(cuerpo) {
  let suma = 0;
  let factor = 2;
  for (const digito of String(cuerpo).split('').reverse()) {
    suma += Number(digito) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
}

/**
 * Normaliza un RUT escrito de cualquier forma: "76543210-3", "76.543.210 - 3".
 * @param {string} texto
 * @returns {{cuerpo: string, dv: string, formateado: string, valido: boolean}|null}
 */
export function leerRut(texto) {
  const m = /(\d{1,2})[.\s]?(\d{3})[.\s]?(\d{3})\s*-\s*([\dkK])/.exec(limpiarNumero(String(texto ?? '')));
  if (!m) return null;
  const cuerpo = String(Number(m[1] + m[2] + m[3]));
  const dv = m[4].toUpperCase();
  const formateado = Number(cuerpo).toLocaleString('es-CL') + '-' + dv;
  return { cuerpo, dv, formateado, valido: digitoVerificador(cuerpo) === dv };
}

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

/**
 * Lee una fecha dd/mm/aaaa (también con - o .) o con el mes en letras ("28 AGO 2026")
 * y la devuelve en formato ISO.
 * @param {string} texto
 * @returns {string|null} "aaaa-mm-dd" o null si no hay una fecha real.
 */
export function leerFecha(texto) {
  const t = String(texto ?? '');
  let m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(t);
  let mes;
  if (m) mes = Number(m[2]);
  else {
    m = /\b(\d{1,2})[\s/.-]*(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|SET|OCT|NOV|DIC)[A-Z]*\.?[\s/.-]*(\d{4})\b/i.exec(t);
    if (!m) return null;
    mes = MESES.indexOf(m[2].toUpperCase().replace('SET', 'SEP')) + 1;
  }
  const dia = Number(m[1]);
  const anio = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;
  return fecha.toISOString().slice(0, 10);
}

/** Mayúsculas sin tildes, con los dígitos que el OCR confunde con letras pasados a letras. */
function etiqueta(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S');
}

/**
 * Separa una línea en texto y monto final: "IVA 19% $ 2.975" → { texto: "IVA 19%", monto: 2975 }.
 * @param {string} linea
 */
function partirLinea(linea) {
  const m = MONTO_FINAL.exec(linea);
  if (!m) return { texto: linea, monto: null };
  return { texto: linea.slice(0, m.index).trim(), monto: monto(m[1].replace(/\s/g, '')) };
}

/**
 * Extrae los datos de una boleta o factura desde el texto reconocido.
 *
 * Se apoya en el formato habitual de los documentos chilenos: razón social arriba, RUT,
 * tipo y folio, fecha, una línea por producto (cantidad, descripción y total) y al final
 * NETO, IVA y TOTAL. Lo que no encuentra queda en null para que la persona lo complete.
 *
 * @param {string} texto Texto completo del OCR.
 * @returns {{tipo: string, emisor: string|null, rut: string|null, folio: number|null, fecha: string|null,
 *   items: {cantidad: number, descripcion: string, monto: number}[], neto: number|null, iva: number|null,
 *   total: number|null, ajustes: string[]}} ajustes: montos corregidos con la aritmética.
 */
export function extraer(texto) {
  const lineas = String(texto ?? '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const doc = { tipo: 'boleta', emisor: null, rut: null, folio: null, fecha: null, items: [], neto: null, iva: null, total: null };

  const plano = etiqueta(lineas.join('\n'));
  doc.tipo = plano.includes('FACTURA') ? 'factura' : 'boleta';

  let indiceRut = -1;
  let indiceTotales = -1;
  const netos = [];
  const ivas = [];
  const totales = [];
  lineas.forEach((linea, i) => {
    const marca = etiqueta(linea);
    if (doc.rut === null && /R\.?\s?U\.?\s?T|\d{1,2}[.\s]?\d{3}[.\s]?\d{3}\s*-\s*[\dkK]/i.test(linea)) {
      const rut = leerRut(linea);
      if (rut) {
        doc.rut = rut.formateado;
        indiceRut = i;
        return;
      }
    }
    if (doc.folio === null && /FOLIO|N\s?[°º*?O.I|]|NRO|NUMERO/.test(marca) && !/RUT/.test(marca)) {
      // El símbolo ° suele leerse como I, 1, o, * o ?.
      const m = /(?:^|\s)(?:FOLIO|N\s?[°º*?oO.I1l|]|NRO\.?|N[UÚ]MERO)\s*:?\s*([0-9OoIl]{3,10})\b/i.exec(linea);
      if (m) doc.folio = Number(limpiarNumero(m[1]));
    }
    if (doc.fecha === null) {
      const fecha = leerFecha(linea);
      if (fecha) {
        doc.fecha = fecha;
        return;
      }
    }
    const { texto: rotulo, monto: valor } = partirLinea(linea);
    const r = etiqueta(rotulo);
    // "El IVA de esta boleta es $89" es la frase que exige la ley en las boletas.
    if (valor !== null && /^(SUB\s?TOTAL|NETO|[A-Z]{4,6} NETO|IVA|I\.V\.A|TOTAL)|IVA DE ESTA/.test(r)) {
      if (indiceTotales < 0) indiceTotales = i;
      if (/^(NETO|[A-Z]{4,6} NETO)/.test(r)) netos.push(valor);
      else if (/^(IVA|I\.V\.A)|IVA DE ESTA/.test(r)) ivas.push(valor);
      // Se prefiere el primer total: "TOTAL A PAGAR" puede venir redondeado para pago en efectivo.
      else if (/^TOTAL/.test(r)) totales.push(valor);
      return;
    }
    // Una línea de producto: cantidad, descripción y monto, antes de los totales.
    const item = /^(\d{1,3})\s*[xX]?\s+(.*[A-Za-zÁÉÍÓÚÑáéíóúñ].*?)$/.exec(rotulo);
    if (item && valor !== null && !leerFecha(linea) && !/\d:\d\d/.test(linea) && indiceTotales < 0 && i > indiceRut) {
      doc.items.push({ cantidad: Number(item[1]), descripcion: item[2].trim(), monto: valor });
    }
  });

  // La razón social es la primera línea con letras, antes del RUT.
  const encabezado = lineas.slice(0, indiceRut > 0 ? indiceRut : 3)
    .find(l => /[A-Za-zÁÉÍÓÚÑ]{3}/.test(l) && !/BOLETA|FACTURA|R\.?U\.?T/i.test(etiqueta(l)));
  doc.emisor = encabezado ?? null;
  doc.neto = netos[0] ?? null;
  doc.iva = ivas[0] ?? null;
  doc.total = totales[0] ?? null;
  doc.ajustes = conciliar(doc, netos, ivas, totales);
  return doc;
}

/** IVA incluido en un total con IVA. */
const ivaDelTotal = (total) => total - Math.round(total / (1 + TASA_IVA));

/**
 * Corrige neto, IVA y total con la aritmética cuando el OCR leyó mal un monto.
 *
 * En fotos, el signo "$" suele leerse como un dígito ("$89" → "589"), así que además de cada
 * monto leído se prueba el mismo monto sin su primer dígito. Se busca la combinación en que el
 * IVA es el 19 % y neto + IVA = total. Si se cambia algo, se informa para revisarlo con la imagen.
 *
 * @returns {string[]} Campos corregidos.
 */
function conciliar(doc, netos, ivas, totales) {
  const original = { neto: doc.neto, iva: doc.iva, total: doc.total };
  if (doc.neto != null && doc.iva != null && doc.total != null && doc.neto + doc.iva === doc.total) return [];
  const variantes = (lista) => [...new Set([...lista, ...lista.filter(v => v >= 100).map(v => Number(String(v).slice(1)))])]
    .filter(v => v > 0);
  const aplicar = (cambio) => {
    Object.assign(doc, cambio);
    return Object.keys(original).filter(k => original[k] !== doc[k]);
  };
  for (const total of variantes(totales)) {
    for (const iva of variantes(ivas)) {
      if (Math.abs(ivaDelTotal(total) - iva) <= 1) return aplicar({ total, iva, neto: netos.length ? total - iva : doc.neto });
    }
    for (const neto of variantes(netos)) {
      if (Math.abs(Math.round(neto * (1 + TASA_IVA)) - total) <= 1) return aplicar({ total, neto, iva: total - neto });
    }
  }
  return [];
}

/**
 * Neto e IVA del documento; si la boleta no los muestra, se calculan desde el total.
 * @param {{neto: number|null, iva: number|null, total: number|null}} doc
 * @returns {{neto: number|null, iva: number|null, calculado: boolean}}
 */
export function desglose(doc) {
  if (doc.neto != null && doc.iva != null) return { neto: doc.neto, iva: doc.iva, calculado: false };
  if (doc.total == null) return { neto: null, iva: null, calculado: true };
  const neto = Math.round(doc.total / (1 + TASA_IVA));
  return { neto, iva: doc.total - neto, calculado: true };
}

/**
 * Revisa que el documento sea consistente.
 *
 * @param {ReturnType<typeof extraer>} doc
 * @param {{hoy?: string, registrados?: {tipo: string, rut: string, folio: number}[]}} [opciones]
 *   hoy en ISO (para no aceptar fechas futuras) y documentos ya guardados (para detectar duplicados).
 * @returns {{campo: string, nivel: 'ok'|'alerta'|'error', mensaje: string}[]}
 */
export function validar(doc, { hoy = new Date().toISOString().slice(0, 10), registrados = [] } = {}) {
  const r = [];
  const agregar = (campo, nivel, mensaje) => r.push({ campo, nivel, mensaje });

  const rut = doc.rut ? leerRut(doc.rut) : null;
  if (!doc.rut) agregar('rut', 'error', 'Falta el RUT del emisor.');
  else if (!rut) agregar('rut', 'error', 'El RUT no tiene un formato válido.');
  else if (!rut.valido) agregar('rut', 'error', `El dígito verificador no corresponde: para ${Number(rut.cuerpo).toLocaleString('es-CL')} debería ser ${digitoVerificador(rut.cuerpo)}. Compáralo con la imagen: puede ser un error de lectura.`);
  else agregar('rut', 'ok', 'RUT válido.');

  if (!doc.fecha) agregar('fecha', 'error', 'Falta la fecha.');
  else if (doc.fecha > hoy) agregar('fecha', 'error', 'La fecha es futura.');
  else agregar('fecha', 'ok', 'Fecha válida.');

  if (doc.folio == null) agregar('folio', 'alerta', 'No se encontró el número de folio.');
  else if (rut && registrados.some(d => d.tipo === doc.tipo && d.rut === rut.formateado && d.folio === doc.folio)) {
    agregar('folio', 'error', `Esta ${doc.tipo} (folio ${doc.folio}) ya está en el registro.`);
  }

  if (doc.total == null) {
    agregar('total', 'error', 'Falta el total.');
    return r;
  }

  const suma = doc.items.reduce((s, i) => s + (Number(i.monto) || 0), 0);
  if (doc.items.length) {
    if (suma === doc.total) agregar('items', 'ok', `Los productos suman el total (${pesos(suma)}).`);
    else if (doc.neto != null && suma === doc.neto) agregar('items', 'ok', `Los productos suman el neto (${pesos(suma)}).`);
    else {
      const base = doc.tipo === 'factura' && doc.neto != null ? doc.neto : doc.total;
      agregar('items', 'error', `Los productos suman ${pesos(suma)} y el ${base === doc.neto ? 'neto' : 'total'} es ${pesos(base)}: diferencia de ${pesos(Math.abs(base - suma))}.`);
    }
  } else {
    agregar('items', 'alerta', 'No se reconocieron productos; revisa la imagen o agrégalos a mano.');
  }

  if (doc.neto != null && doc.iva != null) {
    if (doc.neto + doc.iva !== doc.total) agregar('total', 'error', `Neto + IVA es ${pesos(doc.neto + doc.iva)}, pero el total dice ${pesos(doc.total)}.`);
    else if (Math.abs(Math.round(doc.neto * TASA_IVA) - doc.iva) > 1) agregar('iva', 'alerta', `El IVA no es el 19 % del neto (debería ser ${pesos(Math.round(doc.neto * TASA_IVA))}).`);
    else agregar('total', 'ok', 'Neto + IVA = total, con IVA del 19 %.');
  } else if (doc.iva != null) {
    // Sin neto, el IVA se compara con el que corresponde al total.
    const esperado = desglose({ total: doc.total }).iva;
    if (doc.iva >= doc.total) agregar('iva', 'error', `El IVA (${pesos(doc.iva)}) no puede ser mayor que el total; debería ser cerca de ${pesos(esperado)}.`);
    else if (Math.abs(esperado - doc.iva) > 1) agregar('iva', 'alerta', `El IVA no calza con el total: debería ser cerca de ${pesos(esperado)}. Revisa la imagen.`);
    if (doc.tipo === 'factura') agregar('neto', 'alerta', 'Falta el neto de la factura.');
  } else if (doc.tipo === 'factura') {
    agregar('iva', 'alerta', 'La factura debería detallar neto e IVA para usar el crédito fiscal.');
  }
  return r;
}

/**
 * Estado general: el peor nivel de las validaciones.
 * @param {{nivel: string}[]} validaciones
 * @returns {'ok'|'alerta'|'error'}
 */
export function estado(validaciones) {
  if (validaciones.some(v => v.nivel === 'error')) return 'error';
  return validaciones.some(v => v.nivel === 'alerta') ? 'alerta' : 'ok';
}

/**
 * Registro en CSV para Excel en español: separador ";" y BOM para que respete las tildes.
 * @param {{tipo: string, folio: number|null, fecha: string, rut: string, emisor: string|null,
 *   neto: number|null, iva: number|null, total: number}[]} documentos
 * @returns {string}
 */
export function aCsv(documentos) {
  const celda = v => {
    const s = v == null ? '' : String(v);
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const filas = documentos.map(d => {
    const { neto, iva } = desglose(d);
    return [d.tipo, d.folio, d.fecha, d.rut, d.emisor, neto, iva, d.total, d.tipo === 'factura' ? iva : 0];
  });
  return '﻿' + [['Tipo', 'Folio', 'Fecha', 'RUT emisor', 'Emisor', 'Neto', 'IVA', 'Total', 'IVA crédito fiscal'], ...filas]
    .map(f => f.map(celda).join(';')).join('\r\n') + '\r\n';
}
