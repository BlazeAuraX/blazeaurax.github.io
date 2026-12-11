// Interfaz del lector de boletas: lee la imagen con Tesseract.js (OCR en el navegador),
// extrae y valida los datos con src/boletas.js y guarda el registro en localStorage.
import { aCsv, desglose, estado, extraer, leerRut, monto, pesos, validar } from '../src/boletas.js?v=6';

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js';
const CLAVE = 'demo-boletas-v1';
const $ = (id) => document.getElementById(id);
const form = $('formulario');
const ETAPAS = {
  'loading tesseract core': 'Cargando el motor de OCR…',
  'initializing tesseract': 'Iniciando el OCR…',
  'loading language traineddata': 'Descargando el idioma español (solo la primera vez)…',
  'initializing api': 'Preparando la lectura…',
  'recognizing text': 'Leyendo el texto…',
};

let lector = null;
let items = [];

/** Crea el lector una sola vez y lo reutiliza. */
async function obtenerLector() {
  if (!lector) {
    const { createWorker } = (await import(TESSERACT)).default;
    lector = await createWorker('spa', 1, { logger: m => mostrarProgreso(m.status, m.progress) });
  }
  return lector;
}

function mostrarProgreso(status, avance = 0) {
  $('progreso').hidden = false;
  $('etapa').textContent = ETAPAS[status] ?? 'Procesando…';
  $('barra').style.width = Math.round((status === 'recognizing text' ? avance : avance * 0.3) * 100) + '%';
}

/**
 * Prepara la imagen para el OCR: la lleva a un ancho cómodo, la pasa a grises y la deja en
 * blanco y negro con un umbral local. Cada píxel se compara con el promedio de su zona, así
 * las sombras y la luz dispareja de una foto no borran el texto ni convierten "$" en números.
 */
async function preparar(origen, umbral = true) {
  const img = await createImageBitmap(origen);
  const escala = Math.min(2.5, umbral ? 1800 / img.width : Math.max(1, 1600 / img.width));
  const lienzo = document.createElement('canvas');
  const ancho = lienzo.width = Math.round(img.width * escala);
  const alto = lienzo.height = Math.round(img.height * escala);
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  ctx.filter = umbral ? 'grayscale(1)' : 'grayscale(1) contrast(1.4)';
  ctx.drawImage(img, 0, 0, ancho, alto);
  if (!umbral) return lienzo;
  const datos = ctx.getImageData(0, 0, ancho, alto);
  const p = datos.data;
  // Imagen integral: permite sacar el promedio de cualquier rectángulo en tiempo constante.
  const integral = new Float64Array((ancho + 1) * (alto + 1));
  for (let y = 0; y < alto; y++) {
    let fila = 0;
    for (let x = 0; x < ancho; x++) {
      fila += p[(y * ancho + x) * 4];
      integral[(y + 1) * (ancho + 1) + x + 1] = integral[y * (ancho + 1) + x + 1] + fila;
    }
  }
  const radio = Math.round(Math.min(ancho, alto) / 16);
  const gris = Uint8Array.from({ length: ancho * alto }, (_, i) => p[i * 4]);
  for (let y = 0; y < alto; y++) {
    const y0 = Math.max(0, y - radio);
    const y1 = Math.min(alto, y + radio);
    for (let x = 0; x < ancho; x++) {
      const x0 = Math.max(0, x - radio);
      const x1 = Math.min(ancho, x + radio);
      const suma = integral[y1 * (ancho + 1) + x1] - integral[y0 * (ancho + 1) + x1]
        - integral[y1 * (ancho + 1) + x0] + integral[y0 * (ancho + 1) + x0];
      const v = gris[y * ancho + x] < (suma / ((x1 - x0) * (y1 - y0))) * 0.85 ? 0 : 255;
      const i = (y * ancho + x) * 4;
      p[i] = p[i + 1] = p[i + 2] = v;
    }
  }
  ctx.putImageData(datos, 0, 0);
  return lienzo;
}

async function leer(origen, url) {
  $('vista').hidden = false;
  $('imagen').src = url;
  $('detalle-ocr').hidden = true;
  $('mensaje').textContent = '';
  document.querySelectorAll('#muestras button, #archivo').forEach(b => { b.disabled = true; });
  mostrarProgreso('loading tesseract core');
  try {
    const ocr = await obtenerLector();
    // Primero en blanco y negro (mejor para fotos); si quedan errores, también en grises,
    // y se usa la lectura con menos problemas.
    let mejor = null;
    for (const umbral of [true, false]) {
      // Con umbral se lee como una columna (modo 4, como una boleta); sin umbral, en modo automático.
      await ocr.setParameters({ tessedit_pageseg_mode: umbral ? '4' : '3' });
      const { data } = await ocr.recognize(await preparar(origen, umbral));
      const doc = extraer(data.text);
      const errores = validar(doc, { registrados: leerRegistro() }).filter(x => x.nivel === 'error').length
        + doc.ajustes.length / 2;
      if (!mejor || errores < mejor.errores) mejor = { data, doc, errores };
      if (errores === 0) break;
    }
    const { data, doc } = mejor;
    $('texto').textContent = data.text;
    $('confianza').textContent = `· confianza ${Math.round(data.confidence)} %`;
    $('detalle-ocr').hidden = false;
    cargar(doc);
    $('etapa').textContent = doc.ajustes.length
      ? `✓ Lectura lista. Se corrigió ${doc.ajustes.map(k => ({ neto: 'el neto', iva: 'el IVA', total: 'el total' })[k]).join(' y ')} para que neto + IVA = total: compáralo con la imagen.`
      : '✓ Lectura lista: revisa los datos a la derecha.';
    $('barra').style.width = '100%';
  } catch (error) {
    $('etapa').textContent = '⚠ No se pudo leer la imagen: ' + error.message;
  } finally {
    document.querySelectorAll('#muestras button, #archivo').forEach(b => { b.disabled = false; });
  }
}

// ---- Formulario ----
function cargar(doc) {
  $('sin-datos').hidden = true;
  form.hidden = false;
  for (const campo of ['tipo', 'emisor', 'rut', 'folio', 'fecha']) form.elements[campo].value = doc[campo] ?? '';
  for (const campo of ['neto', 'iva', 'total']) form.elements[campo].value = doc[campo] == null ? '' : doc[campo].toLocaleString('es-CL');
  items = doc.items.map(i => ({ ...i }));
  pintarItems();
  revisar();
}

function leerFormulario() {
  const f = form.elements;
  const rut = leerRut(f.rut.value);
  return {
    tipo: f.tipo.value,
    emisor: f.emisor.value.trim() || null,
    rut: rut ? rut.formateado : f.rut.value.trim() || null,
    folio: f.folio.value.trim() ? Number(f.folio.value.replace(/\D/g, '')) : null,
    fecha: f.fecha.value || null,
    items: items.filter(i => i.descripcion || i.monto),
    neto: monto(f.neto.value), iva: monto(f.iva.value), total: monto(f.total.value),
  };
}

function pintarItems() {
  $('items').innerHTML = items.map((i, n) => `<tr>
    <td><input data-n="${n}" data-k="cantidad" inputmode="numeric" value="${i.cantidad ?? ''}" aria-label="Cantidad"></td>
    <td><input data-n="${n}" data-k="descripcion" value="${escapar(i.descripcion ?? '')}" aria-label="Descripción"></td>
    <td><input data-n="${n}" data-k="monto" class="num" inputmode="numeric" value="${i.monto == null ? '' : i.monto.toLocaleString('es-CL')}" aria-label="Monto"></td>
    <td><button type="button" class="quitar" data-quitar="${n}" aria-label="Quitar producto">✕</button></td></tr>`).join('')
    || '<tr><td colspan="4" class="vacio">No se reconocieron productos.</td></tr>';
}

const escapar = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Vuelve a validar con cada cambio y marca los campos con problemas. */
function revisar() {
  const doc = leerFormulario();
  const v = validar(doc, { registrados: leerRegistro() });
  const iconos = { ok: '✓', alerta: '!', error: '✕' };
  $('validaciones').innerHTML = v.map(x => `<li class="${x.nivel}"><span aria-hidden="true">${iconos[x.nivel]}</span>${escapar(x.mensaje)}</li>`).join('');
  for (const campo of ['rut', 'fecha', 'folio', 'total', 'iva']) {
    form.elements[campo].classList.toggle('con-error', v.some(x => x.campo === campo && x.nivel === 'error'));
  }
  const malo = estado(v) === 'error';
  $('guardar').disabled = malo;
  $('guardar').title = malo ? 'Corrige los errores marcados para guardar.' : '';
  return { doc, v };
}

form.addEventListener('input', (e) => {
  const { n, k } = e.target.dataset;
  if (n !== undefined) items[n][k] = k === 'descripcion' ? e.target.value : monto(e.target.value);
  revisar();
});
form.addEventListener('click', (e) => {
  const n = e.target.dataset.quitar;
  if (n === undefined) return;
  items.splice(Number(n), 1);
  pintarItems();
  revisar();
});
$('agregar-item').addEventListener('click', () => {
  items.push({ cantidad: 1, descripcion: '', monto: null });
  pintarItems();
  revisar();
  $('items').querySelector('tr:last-child input[data-k=descripcion]')?.focus();
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const { doc, v } = revisar();
  if (estado(v) === 'error') return;
  guardarRegistro([...leerRegistro(), { ...doc, id: Date.now(), estado: estado(v) }]);
  pintarRegistro();
  // Deja todo listo para el siguiente documento.
  form.hidden = true;
  form.reset();
  items = [];
  for (const id of ['vista', 'detalle-ocr', 'progreso']) $(id).hidden = true;
  $('sin-datos').hidden = false;
  $('sin-datos').className = 'listo';
  $('sin-datos').textContent = `✓ ${doc.tipo === 'factura' ? 'Factura guardada' : 'Boleta guardada'} en el registro. Elige otra imagen para seguir.`;
});

// ---- Registro ----
function leerRegistro() {
  try { return JSON.parse(localStorage.getItem(CLAVE) ?? '[]'); } catch { return []; }
}
function guardarRegistro(lista) {
  try { localStorage.setItem(CLAVE, JSON.stringify(lista)); } catch { /* modo privado */ }
}

function pintarRegistro() {
  const lista = leerRegistro().sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''));
  const total = lista.reduce((s, d) => s + d.total, 0);
  const credito = lista.filter(d => d.tipo === 'factura').reduce((s, d) => s + (desglose(d).iva ?? 0), 0);
  $('kpis').innerHTML = [['Documentos', lista.length], ['Total gastado', pesos(total)], ['IVA crédito fiscal (facturas)', pesos(credito)]]
    .map(([t, v]) => `<div class="kpi"><small>${t}</small><strong>${v}</strong></div>`).join('');
  $('registro').innerHTML = lista.map(d => {
    const { neto, iva, calculado } = desglose(d);
    const nota = calculado ? ' title="Calculado desde el total"' : '';
    return `<tr><td><span class="badge ${d.tipo}">${d.tipo === 'factura' ? 'Factura' : 'Boleta'}</span>${d.estado === 'alerta' ? ' <span class="badge alerta" title="Guardado con advertencias">!</span>' : ''}</td>
      <td>${d.folio ?? '—'}</td><td>${d.fecha ? d.fecha.split('-').reverse().join('-') : '—'}</td><td>${escapar(d.emisor ?? '—')}</td><td>${d.rut}</td>
      <td class="num"${nota}>${pesos(neto)}${calculado ? '*' : ''}</td><td class="num"${nota}>${pesos(iva)}${calculado ? '*' : ''}</td><td class="num"><strong>${pesos(d.total)}</strong></td>
      <td><button type="button" class="quitar" data-borrar="${d.id}" aria-label="Quitar del registro">✕</button></td></tr>`;
  }).join('') || '<tr><td colspan="9" class="vacio">Aún no guardas documentos. Lee uno de los ejemplos y guárdalo.</td></tr>';
  $('exportar').disabled = $('vaciar').disabled = lista.length === 0;
}

$('registro').addEventListener('click', (e) => {
  const id = Number(e.target.dataset.borrar);
  if (!id) return;
  guardarRegistro(leerRegistro().filter(d => d.id !== id));
  pintarRegistro();
  if (!form.hidden) revisar();
});
$('vaciar').addEventListener('click', () => {
  guardarRegistro([]);
  pintarRegistro();
  if (!form.hidden) revisar();
});
$('exportar').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([aCsv(leerRegistro())], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'registro-boletas.csv' });
  a.click();
  URL.revokeObjectURL(url);
});

// ---- Entrada de imágenes ----
$('muestras').addEventListener('click', async (e) => {
  const boton = e.target.closest('button[data-muestra]');
  if (!boton) return;
  const url = `muestras/${boton.dataset.muestra}.png`;
  mostrarProgreso('loading tesseract core');
  leer(await (await fetch(url)).blob(), url);
});
$('archivo').addEventListener('change', (e) => {
  const archivo = e.target.files[0];
  if (archivo) leer(archivo, URL.createObjectURL(archivo));
  e.target.value = '';
});
const zona = $('zona');
zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
zona.addEventListener('drop', (e) => {
  e.preventDefault();
  zona.classList.remove('encima');
  const archivo = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
  if (archivo) leer(archivo, URL.createObjectURL(archivo));
});

pintarRegistro();
window.lectorListo = true;
