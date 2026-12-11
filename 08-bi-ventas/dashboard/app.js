'use strict';

const D = window.DATOS;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const CANALES = ['Web', 'Tienda', 'Marketplace'];
const COLOR_CANAL = { Web: 'var(--series-1)', Tienda: 'var(--series-2)', Marketplace: 'var(--series-3)' };
const SVG = 'http://www.w3.org/2000/svg';
const tooltip = document.getElementById('tooltip');
const formulario = document.getElementById('filtros');

const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' });
const entero = new Intl.NumberFormat('es-CL');
const pct = v => v.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

function compacto(valor) {
  const abs = Math.abs(valor);
  if (abs >= 1e6) return '$' + (valor / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' M';
  if (abs >= 1e3) return '$' + Math.round(valor / 1e3).toLocaleString('es-CL') + ' mil';
  return clp.format(valor);
}

function filtrar(tabla, anio, canal) {
  return D[tabla].filter(f => f.anio === anio && (!canal || f.canal === canal));
}

function sumarPor(filas, clave, campos) {
  const grupos = new Map();
  for (const fila of filas) {
    const llave = fila[clave];
    const g = grupos.get(llave) ?? Object.fromEntries([[clave, llave], ...campos.map(c => [c, 0])]);
    for (const c of campos) g[c] += fila[c];
    grupos.set(llave, g);
  }
  return [...grupos.values()];
}

function totales(anio, canal) {
  const filas = filtrar('mensual', anio, canal);
  if (!filas.length) return null;
  const t = { venta: 0, costo: 0, pedidos: 0, descuento: 0 };
  for (const f of filas) {
    t.venta += f.venta_neta_clp; t.costo += f.costo_clp;
    t.pedidos += f.pedidos; t.descuento += f.descuento_clp;
  }
  t.margen = 100 * (t.venta - t.costo) / t.venta;
  t.ticket = t.venta / t.pedidos;
  t.desc = 100 * t.descuento / (t.venta + t.descuento);
  return t;
}

function el(nombre, atributos = {}, padre) {
  const nodo = document.createElementNS(SVG, nombre);
  for (const [k, v] of Object.entries(atributos)) nodo.setAttribute(k, v);
  if (padre) padre.append(nodo);
  return nodo;
}

function escalaBonita(maximo, pasos = 4) {
  const bruto = maximo / pasos;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map(m => m * potencia).find(p => p >= bruto);
  return { paso, tope: Math.ceil(maximo / paso) * paso };
}

// Barra con extremo redondeado de 4px y base recta.
function rutaBarra(x, y, ancho, alto, horizontal) {
  const r = Math.min(4, horizontal ? ancho : alto, (horizontal ? alto : ancho) / 2);
  if (horizontal) {
    return `M${x},${y}H${x + ancho - r}Q${x + ancho},${y} ${x + ancho},${y + r}` +
      `V${y + alto - r}Q${x + ancho},${y + alto} ${x + ancho - r},${y + alto}H${x}Z`;
  }
  return `M${x},${y + alto}V${y + r}Q${x},${y} ${x + r},${y}H${x + ancho - r}` +
    `Q${x + ancho},${y} ${x + ancho},${y + r}V${y + alto}Z`;
}

function mostrarTooltip(evento, html) {
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const { innerWidth } = window;
  const caja = tooltip.getBoundingClientRect();
  let x = evento.clientX + 14;
  if (x + caja.width > innerWidth - 8) x = evento.clientX - caja.width - 14;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${evento.clientY - caja.height - 12}px`;
}
const ocultarTooltip = () => { tooltip.hidden = true; };

function delta(id, actual, anterior, { esPorcentaje = false, subeEsBueno = true } = {}) {
  const nodo = document.getElementById(id);
  if (anterior == null) { nodo.textContent = 'Sin año anterior para comparar'; return; }
  const cambio = esPorcentaje ? actual - anterior : 100 * (actual - anterior) / anterior;
  const texto = (cambio >= 0 ? '▲ +' : '▼ −') + Math.abs(cambio).toLocaleString('es-CL', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) +
    (esPorcentaje ? ' pp' : '%');
  const bueno = (cambio >= 0) === subeEsBueno;
  nodo.innerHTML = `<span class="${bueno ? 'sube' : 'baja'}">${texto}</span> vs año anterior`;
}

function renderKpis(anio, canal) {
  const t = totales(anio, canal);
  const a = totales(anio - 1, canal);
  document.getElementById('k-venta').textContent = compacto(t.venta);
  document.getElementById('k-venta').title = clp.format(t.venta);
  document.getElementById('k-margen').textContent = pct(t.margen);
  document.getElementById('k-pedidos').textContent = entero.format(t.pedidos);
  document.getElementById('k-ticket').textContent = clp.format(Math.round(t.ticket));
  document.getElementById('k-desc').textContent = pct(t.desc);
  delta('d-venta', t.venta, a?.venta);
  delta('d-margen', t.margen, a?.margen, { esPorcentaje: true });
  delta('d-pedidos', t.pedidos, a?.pedidos);
  delta('d-ticket', t.ticket, a?.ticket);
  delta('d-desc', t.desc, a?.desc, { esPorcentaje: true, subeEsBueno: false });
}

function serieMensual(anio, canal) {
  const meses = Array(12).fill(null);
  for (const f of sumarPor(filtrar('mensual', anio, canal), 'mes', ['venta_neta_clp', 'pedidos'])) {
    meses[f.mes - 1] = f.venta_neta_clp;
  }
  return meses;
}

function renderMensual(anio, canal) {
  const contenedor = document.getElementById('g-mensual');
  const actual = serieMensual(anio, canal);
  const hayAnterior = D.mensual.some(f => f.anio === anio - 1);
  const anterior = hayAnterior ? serieMensual(anio - 1, canal) : null;
  const series = [
    ...(anterior ? [{ nombre: String(anio - 1), valores: anterior, color: 'var(--anterior)' }] : []),
    { nombre: String(anio), valores: actual, color: 'var(--series-1)' },
  ];
  document.getElementById('sub-mensual').textContent =
    (canal ? `Canal ${canal}` : 'Todos los canales') + (anterior ? ` · comparado con ${anio - 1}` : '');
  // Con una sola serie el subtítulo ya la nombra: no hace falta leyenda.
  document.getElementById('leyenda-mensual').innerHTML = series.length < 2 ? '' : series.slice().reverse()
    .map(s => `<li><i style="background:${s.color}"></i>${s.nombre}</li>`).join('');

  const ancho = Math.max(contenedor.clientWidth, 320);
  const alto = 280;
  const m = { arriba: 16, derecha: 56, abajo: 28, izquierda: 64 };
  const maximo = Math.max(...series.flatMap(s => s.valores));
  const { paso, tope } = escalaBonita(maximo);
  const x = i => m.izquierda + i * (ancho - m.izquierda - m.derecha) / 11;
  const y = v => m.arriba + (1 - v / tope) * (alto - m.arriba - m.abajo);

  const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, role: 'img',
    'aria-label': `Venta neta mensual ${anio}${anterior ? ` y ${anio - 1}` : ''}` });
  for (let v = 0; v <= tope; v += paso) {
    el('line', { x1: m.izquierda, x2: ancho - m.derecha, y1: y(v), y2: y(v), class: v === 0 ? 'base' : 'grid' }, svg);
    el('text', { x: m.izquierda - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = compacto(v);
  }
  MESES.forEach((mes, i) => {
    el('text', { x: x(i), y: alto - 8, 'text-anchor': 'middle' }, svg).textContent = mes;
  });
  const actualSerie = series[series.length - 1];
  el('path', { d: 'M' + actual.map((v, i) => `${x(i)},${y(v)}`).join('L') + `L${x(11)},${y(0)}L${x(0)},${y(0)}Z`,
    fill: 'var(--wash)' }, svg);
  for (const s of series) {
    el('path', { d: 'M' + s.valores.map((v, i) => `${x(i)},${y(v)}`).join('L'), fill: 'none',
      stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    const ultimo = s.valores[11];
    el('circle', { cx: x(11), cy: y(ultimo), r: 4, fill: s.color, stroke: 'var(--surface-1)', 'stroke-width': 2 }, svg);
  }
  // Etiqueta directa solo en el cierre del año seleccionado.
  el('text', { x: x(11) + 8, y: y(actualSerie.valores[11]) + 4, class: 'fuerte' }, svg)
    .textContent = compacto(actualSerie.valores[11]);

  const cruz = el('line', { y1: m.arriba, y2: alto - m.abajo, class: 'cruz', visibility: 'hidden' }, svg);
  const puntos = series.map(s => el('circle', { r: 4, fill: s.color, stroke: 'var(--surface-1)',
    'stroke-width': 2, visibility: 'hidden' }, svg));
  const zona = el('rect', { x: m.izquierda - 10, y: 0, width: ancho - m.izquierda - m.derecha + 20,
    height: alto - m.abajo, fill: 'transparent' }, svg);
  zona.addEventListener('pointermove', evento => {
    const caja = svg.getBoundingClientRect();
    const px = (evento.clientX - caja.left) * ancho / caja.width;
    const i = Math.max(0, Math.min(11, Math.round((px - m.izquierda) / ((ancho - m.izquierda - m.derecha) / 11))));
    cruz.setAttribute('x1', x(i)); cruz.setAttribute('x2', x(i)); cruz.setAttribute('visibility', 'visible');
    series.forEach((s, n) => {
      puntos[n].setAttribute('cx', x(i)); puntos[n].setAttribute('cy', y(s.valores[i]));
      puntos[n].setAttribute('visibility', 'visible');
    });
    const filas = series.slice().reverse().map(s =>
      `<div><span><i style="background:${s.color}"></i>${s.nombre}</span><span>${clp.format(s.valores[i])}</span></div>`);
    if (anterior) {
      const variacion = 100 * (actual[i] - anterior[i]) / anterior[i];
      filas.push(`<div><span>Variación</span><span>${variacion >= 0 ? '+' : ''}${pct(variacion)}</span></div>`);
    }
    mostrarTooltip(evento, `<b>${MESES[i]}</b>${filas.join('')}`);
  });
  zona.addEventListener('pointerleave', () => {
    cruz.setAttribute('visibility', 'hidden');
    puntos.forEach(p => p.setAttribute('visibility', 'hidden'));
    ocultarTooltip();
  });
  contenedor.replaceChildren(svg);

  const cabecera = `<tr><th>Mes</th>${series.slice().reverse().map(s => `<th class="num">${s.nombre}</th>`).join('')}</tr>`;
  const cuerpo = MESES.map((mes, i) => `<tr><td>${mes}</td>${series.slice().reverse()
    .map(s => `<td class="num">${clp.format(s.valores[i])}</td>`).join('')}</tr>`).join('');
  document.getElementById('t-mensual').innerHTML = `<table>${cabecera}${cuerpo}</table>`;
}

function renderBarras(idContenedor, filas, etiqueta, detalle) {
  const contenedor = document.getElementById(idContenedor);
  filas.sort((a, b) => b.venta_neta_clp - a.venta_neta_clp);
  const ancho = Math.max(contenedor.clientWidth, 280);
  const fila = 36, grosor = 20;
  const izq = 172, der = 70;
  const alto = filas.length * fila;
  const maximo = Math.max(...filas.map(f => f.venta_neta_clp));
  const escala = v => v / maximo * (ancho - izq - der);
  const total = filas.reduce((s, f) => s + f.venta_neta_clp, 0);

  const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, role: 'img', 'aria-label': idContenedor });
  el('line', { x1: izq, x2: izq, y1: 0, y2: alto, class: 'base' }, svg);
  filas.forEach((f, n) => {
    const yb = n * fila + (fila - grosor) / 2;
    el('text', { x: izq - 10, y: yb + grosor / 2 + 4, 'text-anchor': 'end', class: 'fuerte' }, svg).textContent = f[etiqueta];
    el('path', { d: rutaBarra(izq, yb, escala(f.venta_neta_clp), grosor, true), fill: 'var(--series-1)' }, svg);
    el('text', { x: izq + escala(f.venta_neta_clp) + 8, y: yb + grosor / 2 + 4 }, svg).textContent = compacto(f.venta_neta_clp);
    const blanco = el('rect', { x: 0, y: n * fila, width: ancho, height: fila, fill: 'transparent' }, svg);
    blanco.addEventListener('pointermove', evento => mostrarTooltip(evento,
      `<b>${f[etiqueta]}</b><div><span>Venta neta</span><span>${clp.format(f.venta_neta_clp)}</span></div>` +
      `<div><span>Participación</span><span>${pct(100 * f.venta_neta_clp / total)}</span></div>${detalle(f)}`));
    blanco.addEventListener('pointerleave', ocultarTooltip);
  });
  contenedor.replaceChildren(svg);
}

function renderCanales(anio, canal) {
  const contenedor = document.getElementById('g-canales');
  const filas = sumarPor(filtrar('mensual', anio, null), 'canal', ['venta_neta_clp', 'pedidos']);
  const total = filas.reduce((s, f) => s + f.venta_neta_clp, 0);
  const anterior = sumarPor(filtrar('mensual', anio - 1, null), 'canal', ['venta_neta_clp']);
  const totalAnterior = anterior.reduce((s, f) => s + f.venta_neta_clp, 0);
  document.getElementById('sub-canales').textContent = 'Participación en la venta neta del año, todos los canales' +
    (canal ? ` · filtro actual: ${canal}` : '');
  const barra = document.createElement('div');
  barra.className = 'segmentos';
  barra.setAttribute('role', 'img');
  barra.setAttribute('aria-label', CANALES.map(c => {
    const f = filas.find(x => x.canal === c);
    return `${c} ${pct(100 * f.venta_neta_clp / total)}`;
  }).join(', '));
  for (const c of CANALES) {
    const f = filas.find(x => x.canal === c);
    const parte = 100 * f.venta_neta_clp / total;
    const previa = anterior.find(x => x.canal === c);
    const bloque = document.createElement('div');
    bloque.style.flex = `${parte} 1 0`;
    bloque.style.background = COLOR_CANAL[c];
    bloque.style.opacity = canal && canal !== c ? 0.35 : 1;
    bloque.textContent = pct(parte);
    bloque.addEventListener('pointermove', evento => mostrarTooltip(evento,
      `<b>${c}</b><div><span>Venta neta</span><span>${clp.format(f.venta_neta_clp)}</span></div>` +
      `<div><span>Participación</span><span>${pct(parte)}</span></div>` +
      (previa ? `<div><span>Participación ${anio - 1}</span><span>${pct(100 * previa.venta_neta_clp / totalAnterior)}</span></div>` : '') +
      `<div><span>Pedidos</span><span>${entero.format(f.pedidos)}</span></div>`));
    bloque.addEventListener('pointerleave', ocultarTooltip);
    barra.append(bloque);
  }
  const leyenda = document.createElement('ul');
  leyenda.className = 'leyenda';
  leyenda.style.marginTop = '10px';
  leyenda.innerHTML = CANALES.map(c => `<li><i class="punto" style="background:${COLOR_CANAL[c]}"></i>${c}</li>`).join('');
  contenedor.replaceChildren(barra, leyenda);
}

function renderProductos(anio, canal) {
  const filas = sumarPor(filtrar('producto', anio, canal), 'sku', ['venta_neta_clp', 'costo_clp', 'unidades']);
  const info = Object.fromEntries(D.producto.map(p => [p.sku, p]));
  filas.sort((a, b) => b.venta_neta_clp - a.venta_neta_clp);
  const total = filas.reduce((s, f) => s + f.venta_neta_clp, 0);
  const cuerpo = filas.slice(0, 10).map((f, n) => `<tr>
      <td class="num">${n + 1}</td>
      <td>${info[f.sku].nombre}<br><span class="categoria">${info[f.sku].categoria} · ${f.sku}</span></td>
      <td class="num">${entero.format(f.unidades)}</td>
      <td class="num">${clp.format(f.venta_neta_clp)}</td>
      <td class="num">${pct(100 * f.venta_neta_clp / total)}</td>
      <td class="num">${pct(100 * (f.venta_neta_clp - f.costo_clp) / f.venta_neta_clp)}</td>
    </tr>`).join('');
  document.getElementById('t-productos').innerHTML = `<table>
    <thead><tr><th class="num">#</th><th>Producto</th><th class="num">Unidades</th><th class="num">Venta neta</th>
    <th class="num">Participación</th><th class="num">Margen bruto</th></tr></thead><tbody>${cuerpo}</tbody></table>`;
}

function render() {
  const anio = Number(formulario.elements.anio.value);
  const canal = formulario.elements.canal.value || null;
  renderKpis(anio, canal);
  renderMensual(anio, canal);
  renderBarras('g-categoria',
    sumarPor(filtrar('categoria', anio, canal), 'categoria', ['venta_neta_clp', 'costo_clp']), 'categoria',
    f => `<div><span>Margen bruto</span><span>${pct(100 * (f.venta_neta_clp - f.costo_clp) / f.venta_neta_clp)}</span></div>`);
  renderBarras('g-macrozona',
    sumarPor(filtrar('macrozona', anio, canal), 'macrozona', ['venta_neta_clp', 'pedidos']), 'macrozona',
    f => `<div><span>Pedidos</span><span>${entero.format(f.pedidos)}</span></div>`);
  renderCanales(anio, canal);
  renderProductos(anio, canal);
  const calidad = D.calidad[0];
  document.getElementById('calidad').textContent =
    `Calidad de datos: ${entero.format(calidad.lineas_cargadas)} líneas cargadas y ` +
    `${entero.format(calidad.lineas_rechazadas)} rechazadas por el ETL (fechas inválidas, SKU o clientes inexistentes, duplicados).`;
}

formulario.addEventListener('change', render);
let espera;
window.addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(render, 150); });
render();
