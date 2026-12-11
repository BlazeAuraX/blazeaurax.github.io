// Port al navegador de las reglas de server.mjs. La tabla SQLite se reemplaza por
// un arreglo guardado en localStorage; las respuestas y códigos HTTP son los mismos.
const estados = ['abierto', 'en_progreso', 'resuelto'];
const prioridades = ['baja', 'media', 'alta'];
const transiciones = {
  abierto: ['en_progreso'],
  en_progreso: ['abierto', 'resuelto'],
  resuelto: ['abierto'],
};
const nombres = { abierto: 'Abierto', en_progreso: 'En progreso', resuelto: 'Resuelto', alta: 'Alta', media: 'Media', baja: 'Baja' };
const CLAVE = 'demo-tickets-v1';

// Cada cambio de estado se muestra como la acción que hace el equipo de soporte.
// Las bloqueadas explican por qué la API las rechaza con 409.
const ACCIONES = {
  'abierto>en_progreso': { texto: '▶ Tomar', ayuda: 'Un técnico empieza a trabajar en el ticket' },
  'abierto>resuelto': { texto: 'Resolver', ayuda: 'Bloqueado: primero alguien debe tomar el ticket (la API responde 409)' },
  'en_progreso>resuelto': { texto: '✓ Resolver', ayuda: 'El problema quedó solucionado' },
  'en_progreso>abierto': { texto: '↩ Devolver a la cola', ayuda: 'El técnico lo suelta (espera al usuario, se reasigna) y vuelve a la cola' },
  'resuelto>abierto': { texto: '↻ Reabrir', ayuda: 'El problema volvió: el ticket vuelve a la cola' },
  'resuelto>en_progreso': { texto: 'Retomar', ayuda: 'Bloqueado: un ticket resuelto primero se reabre (la API responde 409)' },
};

const ahoraSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

function semilla() {
  const t = (id, titulo, prioridad, estado) => ({ id, titulo, prioridad, estado, creado_en: ahoraSql(), actualizado_en: ahoraSql() });
  return [
    t(1, 'Restablecer clave de correo', 'media', 'resuelto'),
    t(2, 'Impresora del piso 2 sin conexión', 'alta', 'en_progreso'),
    t(3, 'Instalar Power BI Desktop', 'baja', 'abierto'),
    t(4, 'Lentitud en el ERP al cerrar mes', 'alta', 'abierto'),
  ];
}

let tickets;
try { tickets = JSON.parse(localStorage.getItem(CLAVE)) || semilla(); } catch { tickets = semilla(); }
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(tickets)); } catch { /* modo privado */ } };

class ErrorHttp extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}

function leerEntero(params, campo, predeterminado, minimo, maximo) {
  const texto = params.get(campo);
  if (texto === null) return predeterminado;
  const valor = Number(texto);
  if (!/^\d+$/.test(texto) || valor < minimo || valor > maximo) {
    throw new ErrorHttp(400, `${campo} debe ser un entero entre ${minimo} y ${maximo}.`);
  }
  return valor;
}

// Misma lógica de rutas que atender() en server.mjs.
function atender(metodo, url, cuerpo) {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  if (pathname === '/tickets') {
    if (metodo === 'POST') {
      const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo.trim() : '';
      const longitud = [...titulo].length;
      if (longitud < 3 || longitud > 100) throw new ErrorHttp(400, 'El título debe tener entre 3 y 100 caracteres válidos.');
      if (!prioridades.includes(cuerpo.prioridad)) throw new ErrorHttp(400, 'Prioridad válida: baja, media o alta.');
      const ticket = {
        id: Math.max(0, ...tickets.map(x => x.id)) + 1, titulo, prioridad: cuerpo.prioridad,
        estado: 'abierto', creado_en: ahoraSql(), actualizado_en: ahoraSql(),
      };
      tickets.push(ticket);
      guardar();
      return [201, ticket];
    }
    const estado = searchParams.get('estado');
    const prioridad = searchParams.get('prioridad');
    if ((estado !== null && !estados.includes(estado)) || (prioridad !== null && !prioridades.includes(prioridad))) {
      throw new ErrorHttp(400, 'El estado o la prioridad del filtro no es válido.');
    }
    const limite = leerEntero(searchParams, 'limite', 20, 1, 100);
    const desde = leerEntero(searchParams, 'desde', 0, 0, Number.MAX_SAFE_INTEGER);
    const datos = tickets
      .filter(x => (estado === null || x.estado === estado) && (prioridad === null || x.prioridad === prioridad))
      .sort((a, b) => b.id - a.id).slice(desde, desde + limite);
    return [200, { datos, limite, desde }];
  }
  if (pathname === '/metricas') {
    const por_estado = Object.fromEntries(estados.map(e => [e, tickets.filter(x => x.estado === e).length]));
    return [200, { total: tickets.length, por_estado }];
  }
  const ruta = /^\/tickets\/([1-9]\d*)$/.exec(pathname);
  if (!ruta) throw new ErrorHttp(404, 'Ruta no encontrada.');
  const ticket = tickets.find(x => x.id === Number(ruta[1]));
  if (!ticket) throw new ErrorHttp(404, 'Ticket no encontrado.');
  if (metodo === 'GET') return [200, ticket];
  if (!estados.includes(cuerpo.estado)) throw new ErrorHttp(400, 'Estado no válido.');
  if (!transiciones[ticket.estado].includes(cuerpo.estado)) throw new ErrorHttp(409, 'Transición de estado no permitida.');
  ticket.estado = cuerpo.estado;
  ticket.actualizado_en = ahoraSql();
  guardar();
  return [200, ticket];
}

// Hace la "llamada", la anota en el registro y devuelve [status, cuerpo].
function llamar(metodo, url, cuerpo, anotar = true) {
  let resultado;
  try { resultado = atender(metodo, url, cuerpo); }
  catch (error) { resultado = [error.status, { error: error.message }]; }
  if (anotar) registrar(metodo, url, cuerpo, ...resultado);
  return resultado;
}

const $ = id => document.getElementById(id);
const esc = texto => String(texto).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clase = s => s < 300 ? 'bueno' : s < 500 && s !== 409 ? 'alerta' : 'malo';

function registrar(metodo, url, cuerpo, status, respuesta) {
  const li = document.createElement('li');
  li.innerHTML = `<div class="fila" style="gap:8px;align-items:center"><code>${metodo} ${esc(url)}</code>
    <span class="estado ${clase(status)}">${status < 300 ? '✓' : '✕'} ${status}</span></div>
    ${cuerpo ? `<pre>→ ${esc(JSON.stringify(cuerpo))}</pre>` : ''}
    <pre>${esc(JSON.stringify(respuesta, null, 2))}</pre>`;
  $('registro').prepend(li);
  while ($('registro').children.length > 12) $('registro').lastChild.remove();
}

function render() {
  const [, metricas] = llamar('GET', '/metricas', null, false);
  $('kpis').innerHTML = [['Total', metricas.total], ...estados.map(e => [nombres[e], metricas.por_estado[e]])]
    .map(([t, v]) => `<div class="kpi"><span>${t}</span><strong>${v}</strong></div>`).join('');

  const params = new URLSearchParams();
  if ($('f-estado').value) params.set('estado', $('f-estado').value);
  if ($('f-prioridad').value) params.set('prioridad', $('f-prioridad').value);
  const [, lista] = llamar('GET', '/tickets' + (params.size ? '?' + params : ''), null, false);
  const tono = { abierto: 'neutro', en_progreso: 'alerta', resuelto: 'bueno' };
  $('lista').innerHTML = lista.datos.length ? lista.datos.map(t => `<tr>
    <td>${t.id}</td><td>${esc(t.titulo)}</td><td>${nombres[t.prioridad]}</td>
    <td><span class="estado ${tono[t.estado]}">${nombres[t.estado]}</span></td>
    <td class="acciones">${estados.filter(e => e !== t.estado).map(e => {
      const valida = transiciones[t.estado].includes(e);
      const accion = ACCIONES[t.estado + '>' + e];
      return `<button type="button" data-id="${t.id}" data-estado="${e}" title="${accion.ayuda}" ${valida ? 'class="primario"' : 'class="bloqueada"'}>${valida ? '' : '🔒 '}${accion.texto}</button>`;
    }).join('')}</td></tr>`).join('') : '<tr><td colspan="5">No hay tickets con este filtro.</td></tr>';
}

$('crear').addEventListener('submit', evento => {
  evento.preventDefault();
  const [status] = llamar('POST', '/tickets', { titulo: $('titulo').value, prioridad: $('prioridad').value });
  if (status === 201) $('titulo').value = '';
  render();
});
$('lista').addEventListener('click', evento => {
  const boton = evento.target.closest('button[data-id]');
  if (!boton) return;
  llamar('PATCH', '/tickets/' + boton.dataset.id, { estado: boton.dataset.estado });
  render();
});
['f-estado', 'f-prioridad'].forEach(id => $(id).addEventListener('change', () => {
  const params = new URLSearchParams();
  if ($('f-estado').value) params.set('estado', $('f-estado').value);
  if ($('f-prioridad').value) params.set('prioridad', $('f-prioridad').value);
  llamar('GET', '/tickets' + (params.size ? '?' + params : ''));
  render();
}));
$('reiniciar').addEventListener('click', () => {
  tickets = semilla();
  guardar();
  $('registro').innerHTML = '';
  render();
});

llamar('GET', '/tickets');
render();
