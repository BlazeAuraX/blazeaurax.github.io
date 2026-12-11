'use strict';

const CV = window.CV;
const SVG = 'http://www.w3.org/2000/svg';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const tooltip = document.getElementById('tooltip');
const hoy = new Date();
const estado = { habilidad: null, cargo: 0, girados: new Set() };

const $ = id => document.getElementById(id);
const entero = new Intl.NumberFormat('es-CL');
const escapar = texto => String(texto).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function el(nombre, atributos = {}, padre) {
  const nodo = document.createElementNS(SVG, nombre);
  for (const [k, v] of Object.entries(atributos)) nodo.setAttribute(k, v);
  if (padre) padre.append(nodo);
  return nodo;
}

// "2022-08" -> año decimal; null = hoy.
function aAnio(texto) {
  if (!texto) return hoy.getFullYear() + hoy.getMonth() / 12;
  const [a, m] = texto.split('-').map(Number);
  return a + (m - 1) / 12;
}
function fecha(texto) {
  if (!texto) return 'actualidad';
  const [a, m] = texto.split('-').map(Number);
  return `${MESES[m - 1]} ${a}`;
}
function duracion(cargo) {
  const meses = Math.round((aAnio(cargo.fin) - aAnio(cargo.inicio)) * 12) + 1;
  const anios = Math.floor(meses / 12);
  const resto = meses % 12;
  return [anios && `${anios} ${anios === 1 ? 'año' : 'años'}`, resto && `${resto} ${resto === 1 ? 'mes' : 'meses'}`]
    .filter(Boolean).join(' y ');
}

function mostrarTooltip(evento, html) {
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const caja = tooltip.getBoundingClientRect();
  let x = evento.clientX + 14;
  if (x + caja.width > innerWidth - 8) x = evento.clientX - caja.width - 14;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${Math.max(8, evento.clientY - caja.height - 12)}px`;
}
const ocultarTooltip = () => { tooltip.hidden = true; };

function renderCabecera() {
  $('nombre').textContent = CV.nombre;
  $('cargo').textContent = CV.cargo;
  $('ubicacion').textContent = CV.ubicacion;
  $('resumen').textContent = CV.resumen;
  $('enlace-cv').href = CV.enlaces.cv;
  $('enlace-linkedin').href = CV.enlaces.linkedin;
  $('enlace-github').href = CV.enlaces.github;
  $('enlace-correo').href = `mailto:${CV.enlaces.correo}`;

  const desde = Math.min(...CV.experiencia.map(c => aAnio(c.inicio)));
  const horas = CV.formacion.reduce((s, f) => s + (f.horas ?? 0), 0);
  const kpis = [
    ['Años en TI', Math.floor(aAnio(null) - desde)],
    ['Cargos', CV.experiencia.length],
    ['Sectores', CV.sectores.length],
    ['Horas de formación', entero.format(horas)],
    ['Proyectos publicados', CV.proyectos.length],
  ];
  $('kpis').innerHTML = kpis.map(([t, v]) => `<article class="tile"><h3>${t}</h3><p>${v}</p></article>`).join('');
}

function renderChips() {
  const usos = h => CV.experiencia.filter(c => c.habilidades.includes(h)).length +
    CV.proyectos.filter(p => p.habilidades.includes(h)).length;
  $('chips').innerHTML = CV.grupos.map(g => `<div class="grupo"><span>${g.nombre}</span>${g.habilidades
    .filter(h => usos(h) > 0)
    .map(h => `<button type="button" class="chip" data-habilidad="${escapar(h)}" aria-pressed="false">${escapar(h)}</button>`)
    .join('')}</div>`).join('');
  $('chips').addEventListener('click', evento => {
    const boton = evento.target.closest('.chip');
    if (boton) elegirHabilidad(boton.dataset.habilidad);
  });
  $('limpiar').addEventListener('click', () => elegirHabilidad(null));
}

function elegirHabilidad(habilidad) {
  estado.habilidad = estado.habilidad === habilidad ? null : habilidad;
  const h = estado.habilidad;
  for (const chip of document.querySelectorAll('.chip')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.habilidad === h));
  }
  $('limpiar').hidden = !h;
  if (h) {
    const cargos = CV.experiencia.filter(c => c.habilidades.includes(h));
    const proyectos = CV.proyectos.filter(p => p.habilidades.includes(h)).length;
    $('estado-filtro').textContent = `${h}: ${cargos.length} ${cargos.length === 1 ? 'cargo' : 'cargos'} y ` +
      `${proyectos} ${proyectos === 1 ? 'proyecto' : 'proyectos'}.`;
    // Si el cargo elegido no usa la habilidad, muestra el más reciente que sí la usa.
    if (cargos.length && !CV.experiencia[estado.cargo].habilidades.includes(h)) {
      estado.cargo = CV.experiencia.indexOf(cargos[0]);
    }
  } else {
    $('estado-filtro').textContent = 'Elige una habilidad para ver dónde la he usado.';
  }
  renderLinea();
  renderDetalle();
  renderProyectos();
  renderFiltroFlotante();
}

/** Muestra arriba una etiqueta con el filtro activo cuando el panel de habilidades queda fuera de vista. */
function renderFiltroFlotante() {
  const etiqueta = $('filtro-flotante');
  const h = estado.habilidad;
  const fuera = $('panel-filtro').getBoundingClientRect().bottom < 0;
  const visible = Boolean(h) && fuera;
  etiqueta.classList.toggle('visible', visible);
  etiqueta.setAttribute('aria-hidden', String(!visible));
  etiqueta.innerHTML = h ? `<span>Filtro: <b>${escapar(h)}</b></span><button type="button" data-quitar ${visible ? '' : 'tabindex="-1"'}>Quitar</button>` : '';
}
window.addEventListener('scroll', renderFiltroFlotante, { passive: true });
$('filtro-flotante').addEventListener('click', e => { if (e.target.closest('[data-quitar]')) elegirHabilidad(estado.habilidad); });

function renderLinea() {
  const contenedor = $('linea');
  const ancho = Math.max(contenedor.clientWidth, 300);
  const compacto = ancho < 620;
  const izquierda = compacto ? 0 : 230;
  const derecha = 12;
  const alto = compacto ? 46 : 40;
  const arriba = 22;
  const inicio = Math.floor(Math.min(...CV.experiencia.map(c => aAnio(c.inicio))));
  const fin = Math.ceil(aAnio(null) + 0.01);
  const x = a => izquierda + (a - inicio) / (fin - inicio) * (ancho - izquierda - derecha);
  const altoTotal = arriba + CV.experiencia.length * alto + 4;

  const svg = el('svg', { viewBox: `0 0 ${ancho} ${altoTotal}`, role: 'list', 'aria-label': 'Línea de tiempo de cargos' });
  const paso = compacto ? 4 : 2;
  for (let a = inicio; a <= fin; a += 1) {
    if ((a - inicio) % paso) continue;
    el('line', { x1: x(a), x2: x(a), y1: arriba - 4, y2: altoTotal, class: 'grid' }, svg);
    el('text', { x: x(a), y: 12, 'text-anchor': 'middle' }, svg).textContent = a;
  }

  CV.experiencia.forEach((cargo, n) => {
    const usa = !estado.habilidad || cargo.habilidades.includes(estado.habilidad);
    const g = el('g', {
      class: `fila-cargo${usa ? '' : ' apagada'}${n === estado.cargo ? ' elegida' : ''}`,
      role: 'listitem', tabindex: 0,
      'aria-label': `${cargo.cargo}, ${cargo.empresa}, ${fecha(cargo.inicio)} a ${fecha(cargo.fin)}`,
    }, svg);
    const y0 = arriba + n * alto;
    el('rect', { class: 'fondo', x: 0, y: y0, width: ancho, height: alto, rx: 6, fill: 'transparent' }, g);
    const x1 = x(aAnio(cargo.inicio));
    const x2 = Math.max(x(aAnio(cargo.fin) + 1 / 12), x1 + 6);
    if (compacto) {
      el('text', { x: 4, y: y0 + 17, class: 'empresa' }, g).textContent = cargo.empresa;
      el('rect', { x: x1, y: y0 + 25, width: x2 - x1, height: 12, rx: 4, fill: 'var(--series-1)' }, g);
    } else {
      el('text', { x: 8, y: y0 + 17, class: 'empresa' }, g).textContent = cargo.empresa;
      el('text', { x: 8, y: y0 + 32 }, g).textContent = `${fecha(cargo.inicio)} – ${fecha(cargo.fin)}`;
      el('rect', { x: x1, y: y0 + 10, width: x2 - x1, height: 20, rx: 4, fill: 'var(--series-1)' }, g);
    }
    g.addEventListener('pointermove', evento => mostrarTooltip(evento,
      `<b>${escapar(cargo.cargo)}</b>${escapar(cargo.empresa)}<br>${fecha(cargo.inicio)} – ${fecha(cargo.fin)} · ${duracion(cargo)}`));
    g.addEventListener('pointerleave', ocultarTooltip);
    const elegir = () => { estado.cargo = n; renderLinea(); renderDetalle(); };
    g.addEventListener('click', elegir);
    g.addEventListener('keydown', evento => {
      if (evento.key === 'Enter' || evento.key === ' ') { evento.preventDefault(); elegir(); }
    });
  });
  contenedor.replaceChildren(svg);
}

function renderDetalle() {
  const cargo = CV.experiencia[estado.cargo];
  $('detalle').innerHTML = `
    <h3>${escapar(cargo.cargo)}</h3>
    <p class="sub">${escapar(cargo.empresa)} · ${escapar(cargo.lugar)} · ${fecha(cargo.inicio)} – ${fecha(cargo.fin)} (${duracion(cargo)})</p>
    <ul>${cargo.logros.map(l => `<li>${escapar(l)}</li>`).join('')}</ul>
    <ul class="etiquetas">${cargo.habilidades.map(h =>
      `<li class="${h === estado.habilidad ? 'activa' : ''}">${escapar(h)}</li>`).join('')}</ul>`;
}

function renderCifras() {
  $('cifras').innerHTML = CV.cifras.map(c =>
    `<article class="cifra"><strong>${escapar(c.valor)}</strong><span>${escapar(c.texto)}</span><small>${escapar(c.fuente)}</small></article>`).join('');
}

/**
 * Dibuja las tarjetas de proyecto. Cada una tiene dos caras: el frente con título,
 * descripción breve y tecnologías; el reverso con el problema, la solución y qué probar.
 * El botón de giro usa aria-expanded y la cara oculta queda fuera del foco (inert).
 */
function renderProyectos() {
  const enlaceCodigo = p => CV.enlaces.repo ? CV.enlaces.repo.replace(/\/$/, '') + '/tree/main/' + p.ruta : p.ruta + 'README.md';
  const h = estado.habilidad;
  const coinciden = CV.proyectos.filter(p => !h || p.habilidades.includes(h)).length;
  const aviso = $('resultado-filtro');
  aviso.hidden = !h;
  aviso.innerHTML = h ? `<span><b>${escapar(h)}</b>: ${coinciden} de ${CV.proyectos.length} proyectos</span><button type="button" data-ver-todos>Ver todos</button>` : '';
  $('lista-proyectos').innerHTML = CV.proyectos.map((p, n) => {
    const usa = !h || p.habilidades.includes(h);
    if (!usa) return '';
    const girada = estado.girados.has(n);
    const numero = String(n + 1).padStart(2, '0');
    const filas = (p.detalle || []).map(linea => {
      const [rotulo, ...resto] = linea.split(': ');
      return resto.length ? `<dt>${escapar(rotulo)}</dt><dd>${escapar(resto.join(': '))}</dd>` : `<dd>${escapar(linea)}</dd>`;
    }).join('');
    return `<article class="proyecto-giro${usa ? '' : ' apagado'}${girada ? ' girada' : ''}" aria-label="${escapar(p.titulo)}">
      <div class="proyecto cara frente" ${girada ? 'inert' : ''}>
        <div class="cabeza"><span class="numero">${numero}</span><span class="tec">${escapar(p.tecnologia || p.habilidades[0])}</span></div>
        <h3>${escapar(p.titulo)}</h3>
        <p>${escapar(p.texto)}</p>
        <ul class="etiquetas">${p.habilidades.map(h => `<li class="${h === estado.habilidad ? 'activa' : ''}">${escapar(h)}</li>`).join('')}</ul>
        <div class="pie">${p.demo ? `<a class="demo" href="${p.demo}">Probar demo →</a>` : ''}
          <button type="button" class="girar" data-girar="${n}" aria-expanded="${girada}">↻ ¿Qué resuelve?</button></div>
      </div>
      <div class="proyecto cara reverso" ${girada ? '' : 'inert'}>
        <h3>${escapar(p.titulo)}</h3>
        <dl>${filas}</dl>
        <div class="pie">${p.demo ? `<a class="demo" href="${p.demo}">Probar demo →</a>` : ''}<a href="${enlaceCodigo(p)}">Código</a>
          <button type="button" class="girar" data-girar="${n}" aria-expanded="${girada}">↩ Volver</button></div>
      </div>
    </article>`;
  }).join('');
}

// Gira la tarjeta sin volver a dibujar la lista, para que se vea la animación.
$('lista-proyectos').addEventListener('click', evento => {
  const boton = evento.target.closest('[data-girar]');
  if (!boton) return;
  const n = Number(boton.dataset.girar);
  const tarjeta = boton.closest('.proyecto-giro');
  const girada = !estado.girados.has(n);
  if (girada) estado.girados.add(n); else estado.girados.delete(n);
  tarjeta.classList.toggle('girada', girada);
  tarjeta.querySelector('.frente').inert = girada;
  tarjeta.querySelector('.reverso').inert = !girada;
  tarjeta.querySelectorAll('[data-girar]').forEach(b => b.setAttribute('aria-expanded', girada));
  tarjeta.querySelector(girada ? '.reverso .girar' : '.frente .girar').focus({ preventScroll: true });
});

function renderFormacion() {
  const cursos = CV.formacion.filter(f => f.horas).sort((a, b) => b.horas - a.horas);
  const contenedor = $('formacion');
  const ancho = Math.max(contenedor.clientWidth, 280);
  const compacto = ancho < 640;
  const fila = compacto ? 44 : 32, grosor = compacto ? 12 : 18;
  const izq = compacto ? 0 : 250, der = 64;
  const maximo = Math.max(...cursos.map(c => c.horas));
  const svg = el('svg', { viewBox: `0 0 ${ancho} ${cursos.length * fila}`, role: 'img',
    'aria-label': cursos.map(c => `${c.titulo}: ${c.horas} horas`).join('; ') });
  cursos.forEach((c, n) => {
    const y0 = n * fila;
    const largo = c.horas / maximo * (ancho - izq - der);
    const yb = compacto ? y0 + 24 : y0 + (fila - grosor) / 2;
    el('text', { x: compacto ? 0 : izq - 10, y: compacto ? y0 + 16 : yb + grosor / 2 + 4,
      'text-anchor': compacto ? 'start' : 'end', class: 'nombre' }, svg).textContent = `${c.titulo} (${c.anio})`;
    // Barra con base recta y extremo redondeado.
    const r = Math.min(4, largo, grosor / 2);
    el('path', { d: `M${izq},${yb}H${izq + largo - r}Q${izq + largo},${yb} ${izq + largo},${yb + r}` +
      `V${yb + grosor - r}Q${izq + largo},${yb + grosor} ${izq + largo - r},${yb + grosor}H${izq}Z`, fill: 'var(--series-1)' }, svg);
    el('text', { x: izq + largo + 8, y: yb + grosor / 2 + 4 }, svg).textContent = `${c.horas} h`;
    const zona = el('rect', { x: 0, y: y0, width: ancho, height: fila, fill: 'transparent' }, svg);
    zona.addEventListener('pointermove', e => mostrarTooltip(e,
      `<b>${escapar(c.titulo)}</b>${escapar(c.lugar)} · ${c.anio} · ${c.horas} horas`));
    zona.addEventListener('pointerleave', ocultarTooltip);
  });
  contenedor.replaceChildren(svg);
  const u = CV.formacion.find(f => !f.horas);
  $('universidad').textContent = `${u.titulo} · ${u.lugar} · ${u.anio}`;
}

function renderExtras() {
  $('idiomas').innerHTML = CV.idiomas.map(i => `<div class="idioma"><span>${escapar(i.idioma)}</span>
    <span class="medidor" role="img" aria-label="${escapar(i.idioma)}: ${escapar(i.nivel)}">${
      Array.from({ length: 6 }, (_, k) => `<i class="${k < i.valor ? 'lleno' : ''}"></i>`).join('')}</span>
    <span class="nivel">${escapar(i.nivel)}</span></div>`).join('');
  $('sectores').innerHTML = CV.sectores.map(s => `<li>${escapar(s)}</li>`).join('');
  $('certificaciones').innerHTML = CV.certificaciones.map(s => `<li>${escapar(s)}</li>`).join('');
}

renderCabecera();
renderChips();
renderLinea();
renderDetalle();
renderCifras();
renderProyectos();
renderFormacion();
renderExtras();

let espera;
addEventListener('resize', () => {
  clearTimeout(espera);
  espera = setTimeout(() => { renderLinea(); renderFormacion(); }, 150);
});

$('resultado-filtro').addEventListener('click', e => { if (e.target.closest('[data-ver-todos]')) elegirHabilidad(estado.habilidad); });
