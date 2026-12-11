'use strict';

/**
 * Calcula el desglose de costos y el precio sugerido de una pieza.
 * Cada componente se redondea a pesos; el precio se redondea hacia arriba para no
 * quedar bajo el margen objetivo.
 * @param {object} datos
 * @param {number} datos.gramos Filamento utilizado, en gramos.
 * @param {number} datos.horas Duración de la impresión, en horas.
 * @param {number} datos.filamento Precio del filamento, en CLP por kg.
 * @param {number} datos.potencia Potencia media de la impresora, en W.
 * @param {number} datos.tarifa Tarifa eléctrica, en CLP por kWh.
 * @param {number} datos.maquina Costo de uso de la impresora, en CLP por hora.
 * @param {number} datos.extras Otros costos, en CLP.
 * @param {number} datos.margen Margen sobre el precio de venta, en % (0 a 99).
 * @returns {{material: number, energia: number, equipo: number, adicionales: number,
 *   costo: number, precio: number, ganancia: number}} Montos en CLP.
 */
function calcular({ gramos, horas, filamento, potencia, tarifa, maquina, extras, margen }) {
  const material = Math.round(gramos / 1000 * filamento);
  const energia = Math.round(potencia / 1000 * horas * tarifa);
  const equipo = Math.round(horas * maquina);
  const adicionales = Math.round(extras);
  const costo = material + energia + equipo + adicionales;
  const precio = Math.ceil(costo / (1 - margen / 100));
  return { material, energia, equipo, adicionales, costo, precio, ganancia: precio - costo };
}

/**
 * Prepara un valor para una celda CSV: lo encierra entre comillas y neutraliza
 * fórmulas (=, +, -, @) que Excel ejecutaría al abrir el archivo.
 * @param {string|number} valor
 * @returns {string}
 */
function celdaCsv(valor) {
  const texto = String(valor);
  // Evita la inyección de fórmulas al abrir el CSV en Excel: se ignoran espacios y
  // caracteres de control iniciales, que Excel también descarta.
  // eslint-disable-next-line no-control-regex
  const seguro = typeof valor === 'string' && /^[\s\u0000-\u001f]*[=+@-]/u.test(texto) ? "'" + texto : texto;
  return '"' + seguro.replaceAll('"', '""') + '"';
}

/**
 * Genera la cotización como CSV separado por punto y coma, con BOM para que Excel
 * reconozca los acentos.
 * @param {string} pieza Nombre de la pieza.
 * @param {object} datos Entradas usadas en {@link calcular}.
 * @param {ReturnType<typeof calcular>} resultado Desglose calculado.
 * @returns {string}
 */
function cotizacionCsv(pieza, datos, resultado) {
  const filas = [
    ['Concepto', 'Valor', 'Unidad'],
    ['Pieza', pieza, ''],
    ['Filamento utilizado', datos.gramos, 'g'],
    ['Duración', datos.horas, 'h'],
    ['Precio del filamento', datos.filamento, 'CLP/kg'],
    ['Potencia media', datos.potencia, 'W'],
    ['Tarifa eléctrica', datos.tarifa, 'CLP/kWh'],
    ['Uso por hora de impresora', datos.maquina, 'CLP/h'],
    ['Margen objetivo', datos.margen, '%'],
    ['Filamento', resultado.material, 'CLP'],
    ['Electricidad', resultado.energia, 'CLP'],
    ['Uso de impresora', resultado.equipo, 'CLP'],
    ['Otros costos', resultado.adicionales, 'CLP'],
    ['Costo total', resultado.costo, 'CLP'],
    ['Precio sugerido', resultado.precio, 'CLP'],
    ['Ganancia estimada', resultado.ganancia, 'CLP'],
  ];
  const numero = new Intl.NumberFormat('es-CL', { useGrouping: false, maximumFractionDigits: 2 });
  return '\uFEFF' + filas.map(fila => fila.map(valor => {
    return celdaCsv(typeof valor === 'number' ? numero.format(valor) : valor);
  }).join(';')).join('\r\n') + '\r\n';
}

/** Conecta el formulario: recalcula en cada cambio y habilita la descarga del CSV. */
function iniciarCotizador() {
  const formulario = document.getElementById('quote-form');
  const descargar = document.getElementById('descargar');
  const estado = document.getElementById('estado');
  const moneda = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' });
  const campos = ['gramos', 'horas', 'filamento', 'potencia', 'tarifa', 'maquina', 'extras', 'margen'];
  const cifras = ['material', 'energia', 'equipo', 'adicionales', 'costo', 'precio', 'ganancia'];
  let cotizacion;

  function actualizar() {
    const pieza = formulario.elements.pieza.value.trim();
    const valido = formulario.checkValidity() && pieza.length > 0;
    const datos = Object.fromEntries(campos.map(campo => [campo, formulario.elements[campo].valueAsNumber]));
    const resultado = valido ? calcular(datos) : null;
    cotizacion = resultado ? { pieza, datos, resultado } : null;

    for (const campo of cifras) {
      const elemento = document.getElementById(campo);
      const texto = resultado ? moneda.format(resultado[campo]) : '—';
      if (elemento.textContent !== texto) elemento.textContent = texto;
    }
    document.getElementById('pieza').textContent = pieza;
    descargar.disabled = !cotizacion;
    const mensaje = valido ? 'Valores estimados en CLP, sin impuestos ni envío.' : 'Revisa los campos para calcular el precio.';
    if (estado.textContent !== mensaje) estado.textContent = mensaje;
  }

  formulario.addEventListener('input', actualizar);
  formulario.addEventListener('submit', evento => evento.preventDefault());
  formulario.addEventListener('reset', () => queueMicrotask(actualizar));
  descargar.addEventListener('click', () => {
    if (!cotizacion) return;
    const { pieza, datos, resultado } = cotizacion;
    const archivo = new Blob([cotizacionCsv(pieza, datos, resultado)], { type: 'text/csv;charset=utf-8' });
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(archivo);
    enlace.download = 'cotizacion-impresion-3d.csv';
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
  });
  actualizar();
}

if (typeof document !== 'undefined') iniciarCotizador();
/* global module -- permite importar las funciones desde Node.js */
if (typeof module !== 'undefined') module.exports = { calcular, cotizacionCsv };
