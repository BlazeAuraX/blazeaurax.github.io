<script setup>
import { computed, onMounted, ref, watch } from 'vue';

// Textos y tono visual de cada estado (siempre con ícono y texto, nunca solo color).
const ESTADOS = {
  vigente: { texto: 'Vigente', icono: '✓', tono: 'bueno' },
  por_vencer: { texto: 'Por vencer', icono: '!', tono: 'alerta' },
  vencido: { texto: 'Vencido', icono: '✕', tono: 'malo' },
  no_apto: { texto: 'No apto', icono: '✕', tono: 'malo' },
  sin_examen: { texto: 'Sin examen', icono: '–', tono: 'neutro' },
};
const RESULTADOS = { apto: 'Apto', apto_con_observaciones: 'Apto con observaciones', no_apto: 'No apto' };

const empresas = ref([]);
const trabajadores = ref([]);
const empresa = ref('');
const vista = ref('todos');
const busqueda = ref('');
const seleccionado = ref(null);
const historial = ref([]);
const form = ref({ protocolo_id: null, fecha: '', resultado: 'apto' });
const error = ref('');
const errorForm = ref('');
const aviso = ref('');
const ocupado = ref(false);
// En la demo publicada la API es simulada y se puede volver a los datos de ejemplo.
const esDemo = typeof window.reiniciarDemo === 'function';

const hoy = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const fecha = (texto) => texto ? new Date(texto + 'T00:00:00').toLocaleDateString('es-CL') : '—';
const trabajador = computed(() => trabajadores.value.find(t => t.id === seleccionado.value));

const resumen = computed(() => {
  const todos = trabajadores.value;
  const requisitos = todos.flatMap(t => t.requisitos);
  const cuenta = estado => requisitos.filter(r => r.estado === estado).length;
  return {
    total: todos.length,
    habilitados: todos.filter(t => t.habilitado).length,
    porVencer: cuenta('por_vencer'),
    vencidos: cuenta('vencido'),
    bloqueos: cuenta('no_apto') + cuenta('sin_examen'),
  };
});

const visibles = computed(() => {
  const texto = busqueda.value.trim().toLowerCase();
  return trabajadores.value.filter(t => {
    if (vista.value === 'no_habilitados' && t.habilitado) return false;
    if (vista.value === 'por_vencer' && !t.requisitos.some(r => r.estado === 'por_vencer')) return false;
    return !texto || t.nombre.toLowerCase().includes(texto) || t.rut.includes(texto) || t.cargo.toLowerCase().includes(texto);
  });
});

/**
 * Llama a la API. Con `datos` hace POST; sin ellos, GET.
 * Traduce los errores de validación de Laravel (422) a un solo mensaje.
 */
async function api(ruta, datos) {
  const opciones = { headers: { Accept: 'application/json' } };
  if (datos) {
    opciones.method = 'POST';
    opciones.body = JSON.stringify(datos);
    opciones.headers['Content-Type'] = 'application/json';
  }
  const respuesta = await fetch('/api' + ruta, opciones);
  const resultado = await respuesta.json().catch(() => null);
  if (!respuesta.ok || resultado === null) {
    const validacion = resultado?.errors;
    throw new Error((validacion && Object.values(validacion).flat().join(' ')) ||
      resultado?.message || 'No se pudo comunicar con la API.');
  }
  return resultado;
}

/** Ejecuta una acción evitando dobles envíos y muestra su error donde corresponde. */
async function ejecutar(accion, destino = error) {
  if (ocupado.value) return;
  ocupado.value = true;
  error.value = '';
  errorForm.value = '';
  try { await accion(); }
  catch (problema) { destino.value = problema.message; }
  finally { ocupado.value = false; }
}

async function cargar() {
  trabajadores.value = await api('/trabajadores' + (empresa.value ? '?empresa_id=' + empresa.value : ''));
}

/** Abre la ficha de un trabajador con su historial y deja el formulario listo. */
function abrir(id) {
  ejecutar(async () => {
    seleccionado.value = id;
    aviso.value = '';
    const t = trabajadores.value.find(x => x.id === id);
    // Propone primero el protocolo más urgente.
    const orden = ['no_apto', 'sin_examen', 'vencido', 'por_vencer', 'vigente'];
    const urgente = [...t.requisitos].sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado))[0];
    form.value = { protocolo_id: urgente?.protocolo_id ?? null, fecha: hoy(), resultado: 'apto' };
    historial.value = await api('/trabajadores/' + id + '/examenes');
  });
}

function registrar() {
  ejecutar(async () => {
    const id = seleccionado.value;
    const actualizado = await api('/examenes', { trabajador_id: id, ...form.value });
    trabajadores.value = trabajadores.value.map(t => t.id === id ? actualizado : t);
    historial.value = await api('/trabajadores/' + id + '/examenes');
    aviso.value = actualizado.habilitado ? '✓ Examen registrado: el trabajador está habilitado.' : '✓ Examen registrado.';
  }, errorForm);
}

function reiniciar() {
  window.reiniciarDemo?.();
  seleccionado.value = null;
  ejecutar(cargar);
}

watch(empresa, () => ejecutar(cargar));
onMounted(() => ejecutar(async () => {
  empresas.value = await api('/empresas');
  await cargar();
}));
</script>

<template>
  <main>
    <header>
      <div>
        <h1>Exámenes ocupacionales</h1>
        <p>Quién puede entrar a faena hoy, según sus exámenes de ruido, sílice, altura y conducción.</p>
      </div>
      <button v-if="esDemo" type="button" class="secundario" @click="reiniciar">Reiniciar datos</button>
    </header>

    <section class="kpis" aria-label="Resumen">
      <div class="kpi"><span>Habilitados para faena</span><strong>{{ resumen.habilitados }} <small>de {{ resumen.total }}</small></strong></div>
      <div class="kpi alerta"><span>Exámenes por vencer (30 días)</span><strong>{{ resumen.porVencer }}</strong></div>
      <div class="kpi malo"><span>Exámenes vencidos</span><strong>{{ resumen.vencidos }}</strong></div>
      <div class="kpi malo"><span>No aptos o sin examen</span><strong>{{ resumen.bloqueos }}</strong></div>
    </section>

    <section class="filtros tarjeta">
      <label>Empresa
        <select v-model="empresa"><option value="">Todas</option>
          <option v-for="e in empresas" :key="e.id" :value="e.id">{{ e.nombre }}</option></select>
      </label>
      <label>Mostrar
        <select v-model="vista">
          <option value="todos">Todos</option>
          <option value="no_habilitados">Solo no habilitados</option>
          <option value="por_vencer">Con exámenes por vencer</option>
        </select>
      </label>
      <label class="crece">Buscar<input v-model="busqueda" placeholder="Nombre, RUT o cargo"></label>
    </section>
    <p v-if="error" class="error" role="alert">⚠ {{ error }}</p>

    <div class="layout">
      <section class="tarjeta">
        <h2>Trabajadores <small>{{ visibles.length }}</small></h2>
        <p v-if="!visibles.length" class="vacio">{{ ocupado ? 'Cargando…' : 'Nadie coincide con el filtro.' }}</p>
        <ul class="lista">
          <li v-for="t in visibles" :key="t.id">
            <button type="button" class="fila-trabajador" :aria-pressed="t.id === seleccionado" @click="abrir(t.id)">
              <span class="quien"><strong>{{ t.nombre }}</strong><small>{{ t.cargo }} · {{ t.empresa }}</small></span>
              <span class="badge" :class="t.habilitado ? 'bueno' : 'malo'">{{ t.habilitado ? '✓ Habilitado' : '✕ No habilitado' }}</span>
              <span class="chips">
                <span v-for="r in t.requisitos" :key="r.protocolo_id" class="chip" :class="ESTADOS[r.estado].tono"
                  :title="`${r.nombre}: ${ESTADOS[r.estado].texto}${r.vence ? ' · vence ' + fecha(r.vence) : ''}`">
                  {{ ESTADOS[r.estado].icono }} {{ r.codigo }}
                </span>
              </span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="trabajador" class="tarjeta ficha" aria-live="polite">
        <h2>{{ trabajador.nombre }}</h2>
        <p class="sub">{{ trabajador.rut }} · {{ trabajador.cargo }} · {{ trabajador.empresa }}</p>
        <table>
          <thead><tr><th>Protocolo</th><th>Estado</th><th>Vence</th></tr></thead>
          <tbody>
            <tr v-for="r in trabajador.requisitos" :key="r.protocolo_id">
              <td>{{ r.nombre }}</td>
              <td><span class="badge" :class="ESTADOS[r.estado].tono">{{ ESTADOS[r.estado].icono }} {{ ESTADOS[r.estado].texto }}</span></td>
              <td>{{ fecha(r.vence) }}<small v-if="r.dias !== null && r.dias >= 0"> · en {{ r.dias }} días</small></td>
            </tr>
          </tbody>
        </table>

        <h3>Registrar resultado</h3>
        <form class="registro" @submit.prevent="registrar">
          <label>Protocolo<select v-model="form.protocolo_id" required>
            <option v-for="r in trabajador.requisitos" :key="r.protocolo_id" :value="r.protocolo_id">{{ r.nombre }}</option>
          </select></label>
          <label>Fecha<input v-model="form.fecha" type="date" :max="hoy()" min="2000-01-01" required></label>
          <label>Resultado<select v-model="form.resultado">
            <option v-for="(texto, clave) in RESULTADOS" :key="clave" :value="clave">{{ texto }}</option>
          </select></label>
          <button :disabled="ocupado || !trabajador.requisitos.length">Registrar</button>
        </form>
        <p v-if="!trabajador.requisitos.length" class="vacio">No está expuesto a ningún protocolo.</p>
        <p v-if="errorForm" class="error" role="alert">⚠ {{ errorForm }}</p>
        <p v-if="aviso" class="exito" role="status">{{ aviso }}</p>

        <h3>Historial</h3>
        <p v-if="!historial.length" class="vacio">Sin exámenes registrados.</p>
        <ul v-else class="historial">
          <li v-for="h in historial" :key="h.id">
            <span>{{ h.protocolo }}</span><span>{{ RESULTADOS[h.resultado] }}</span><small>{{ fecha(h.fecha) }}</small>
          </li>
        </ul>
      </section>
      <section v-else class="tarjeta ficha vacia">
        <p>Elige un trabajador para ver el detalle de sus exámenes y registrar uno nuevo.</p>
      </section>
    </div>
  </main>
</template>

<style>
:root {
  --fondo: #f3f7f7; --superficie: #fff; --texto: #1d2b2b; --texto-2: #5b6b6b; --borde: rgba(0, 40, 40, .12);
  --acento: #0f766e; --bueno: #1f7a3a; --bueno-f: #e3f4e8; --alerta: #8a5a00; --alerta-f: #fdf1d6;
  --malo: #b42318; --malo-f: #fde8e6; --neutro: #4b5563; --neutro-f: #eceff1;
  font: 15px/1.5 system-ui, sans-serif; background: var(--fondo); color: var(--texto);
}
* { box-sizing: border-box; }
body { margin: 0; }
main { width: min(1180px, calc(100% - 32px)); margin: 28px auto 48px; }
header { display: flex; justify-content: space-between; align-items: start; gap: 16px; margin-bottom: 18px; }
h1 { margin: 0; font-size: 1.9rem; letter-spacing: -.02em; }
header p { margin: 4px 0 0; color: var(--texto-2); }
h2 { font-size: 1.05rem; margin: 0 0 12px; display: flex; gap: 8px; align-items: baseline; }
h2 small { color: var(--texto-2); font-weight: 500; }
h3 { font-size: .95rem; margin: 20px 0 8px; }
.tarjeta { background: var(--superficie); border: 1px solid var(--borde); border-radius: 14px; padding: 18px; }
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 14px; }
.kpi { background: var(--superficie); border: 1px solid var(--borde); border-left: 4px solid var(--bueno); border-radius: 12px; padding: 12px 16px; }
.kpi.alerta { border-left-color: #d99a00; } .kpi.malo { border-left-color: var(--malo); }
.kpi span { display: block; font-size: .85rem; color: var(--texto-2); }
.kpi strong { font-size: 1.8rem; } .kpi small { font-size: .9rem; color: var(--texto-2); font-weight: 500; }
.filtros { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 14px; padding: 14px 18px; }
.crece { flex: 1 1 220px; }
label { display: grid; gap: 4px; font-size: .82rem; font-weight: 600; color: var(--texto-2); }
input, select, button { font: inherit; padding: 8px 10px; border: 1px solid var(--borde); border-radius: 8px; background: #fff; color: var(--texto); }
button { cursor: pointer; background: var(--acento); color: #fff; border-color: transparent; font-weight: 600; }
button:disabled { opacity: .5; cursor: not-allowed; }
button.secundario { background: #fff; color: var(--texto); border-color: var(--borde); font-weight: 500; }
:focus-visible { outline: 2px solid var(--acento); outline-offset: 2px; }
.layout { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; align-items: start; }
@media (max-width: 860px) { .layout { grid-template-columns: 1fr; } }
.lista, .historial { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.fila-trabajador { width: 100%; display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; text-align: left;
  background: #fff; color: var(--texto); border: 1px solid var(--borde); font-weight: 400; padding: 12px; }
.fila-trabajador:hover { border-color: var(--acento); }
.fila-trabajador[aria-pressed=true] { border-color: var(--acento); box-shadow: 0 0 0 2px rgba(15, 118, 110, .2); }
.quien strong { display: block; } .quien small { color: var(--texto-2); }
.chips { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px; }
.chip, .badge { font-size: .78rem; font-weight: 600; padding: 2px 9px; border-radius: 999px; white-space: nowrap; align-self: start; }
.bueno { color: var(--bueno); background: var(--bueno-f); } .alerta { color: var(--alerta); background: var(--alerta-f); }
.malo { color: var(--malo); background: var(--malo-f); } .neutro { color: var(--neutro); background: var(--neutro-f); }
.ficha .sub { margin: -8px 0 12px; color: var(--texto-2); font-size: .9rem; }
.ficha.vacia { color: var(--texto-2); display: grid; place-items: center; min-height: 200px; text-align: center; }
table { width: 100%; border-collapse: collapse; font-size: .9rem; }
th, td { text-align: left; padding: 7px 6px; border-bottom: 1px solid var(--borde); }
th { font-size: .78rem; color: var(--texto-2); font-weight: 600; }
td small { color: var(--texto-2); }
.registro { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
.historial li { display: grid; grid-template-columns: 1fr auto auto; gap: 12px; font-size: .9rem; padding: 6px 0; border-bottom: 1px solid var(--borde); }
.historial small { color: var(--texto-2); }
.error { color: var(--malo); background: var(--malo-f); border: 1px solid #f5c2bd; border-radius: 8px; padding: 8px 12px; font-weight: 600; }
.exito { color: var(--bueno); font-weight: 600; }
.vacio { color: var(--texto-2); }
</style>
