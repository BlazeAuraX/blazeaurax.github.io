<script setup>
import { computed, onMounted, ref, watch } from 'vue';

const productos = ref([]);
const seleccionado = ref(null);
const historial = ref([]);
const sku = ref('');
const nombre = ref('');
const tipo = ref('entrada');
const cantidad = ref(1);
// Cada error se muestra junto al formulario que lo produjo.
const error = ref('');
const errorMovimiento = ref('');
const ocupado = ref(false);
const producto = computed(() => productos.value.find(item => item.id === seleccionado.value));
const unidades = computed(() => productos.value.reduce((total, item) => total + Number(item.stock), 0));
// En una salida no se puede retirar más de lo que hay; la API lo valida igual (409).
const esSalida = computed(() => tipo.value === 'salida');
const maximo = computed(() => esSalida.value ? Number(producto.value?.stock ?? 0) : 10000);
const excede = computed(() => esSalida.value && Number(cantidad.value) > maximo.value);
const sinStock = computed(() => esSalida.value && maximo.value === 0);
const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short' });

/**
 * Llama a la API de productos. Con `datos` hace POST; sin ellos, GET.
 * Traduce los errores de validación de Laravel (422) a un solo mensaje.
 * @param {string} [ruta] Sufijo de /api/productos.
 * @param {object} [datos] Cuerpo JSON a enviar.
 */
async function api(ruta = '', datos) {
  const headers = { Accept: 'application/json' };
  const opciones = { headers };
  if (datos) {
    opciones.method = 'POST';
    opciones.body = JSON.stringify(datos);
    headers['Content-Type'] = 'application/json';
  }
  const respuesta = await fetch('/api/productos' + ruta, opciones);
  const resultado = await respuesta.json().catch(() => null);
  if (!respuesta.ok || resultado === null) {
    const validacion = resultado?.errors;
    throw new Error((validacion && Object.values(validacion).flat().join(' ')) ||
      resultado?.message || 'No se pudo comunicar con la API.');
  }
  return resultado;
}

/**
 * Ejecuta una acción evitando dobles envíos y muestra su error si falla.
 * @param {() => Promise<void>} accion
 * @param {import('vue').Ref<string>} [destino] Dónde mostrar el error.
 */
async function ejecutar(accion, destino = error) {
  if (ocupado.value) return;
  ocupado.value = true;
  error.value = '';
  errorMovimiento.value = '';
  try { await accion(); }
  catch (problema) { destino.value = problema.message; }
  finally { ocupado.value = false; }
}

/** Selecciona un producto y carga sus movimientos, del más reciente al más antiguo. */
async function consultarHistorial(id) {
  seleccionado.value = id;
  historial.value = [];
  historial.value = await api('/' + id + '/movimientos');
}

/** Agrega un producto y lo deja seleccionado. */
function crear() {
  ejecutar(async () => {
    const creado = await api('', { sku: sku.value, nombre: nombre.value });
    sku.value = '';
    nombre.value = '';
    productos.value = [...productos.value, creado].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    await consultarHistorial(creado.id);
  });
}

/** Registra una entrada o salida; la API rechaza salidas mayores al stock (409). */
function registrar() {
  if (excede.value || sinStock.value) return;
  ejecutar(async () => {
    const id = seleccionado.value;
    const actualizado = await api('/' + id + '/movimientos', { tipo: tipo.value, cantidad: cantidad.value });
    productos.value = productos.value.map(item => item.id === id ? actualizado : item);
    cantidad.value = 1;
    await consultarHistorial(id);
  }, errorMovimiento);
}

// Al cambiar de producto o de tipo de movimiento, el aviso anterior ya no aplica.
watch([seleccionado, tipo], () => { errorMovimiento.value = ''; });

onMounted(() => ejecutar(async () => { productos.value = await api(); }));
</script>

<template>
  <main>
    <header><h1>Inventario de taller</h1><p>{{ productos.length }} productos · {{ unidades }} unidades</p></header>
    <form class="tarjeta fila" @submit.prevent="crear">
      <label>SKU<input v-model.trim="sku" required maxlength="24" placeholder="PLA-NEGRO"></label>
      <label>Nombre<input v-model.trim="nombre" required minlength="2" maxlength="80" placeholder="Filamento PLA negro"></label>
      <button :disabled="ocupado">Agregar producto</button>
    </form>
    <p v-if="error" role="alert">⚠ {{ error }}</p>
    <div class="layout">
      <section class="tarjeta">
        <h2>Productos</h2>
        <p v-if="!productos.length">{{ ocupado ? 'Cargando inventario…' : 'Aún no hay productos.' }}</p>
        <ul v-else>
          <li v-for="item in productos" :key="item.id">
            <button class="producto" :aria-pressed="item.id === seleccionado" :disabled="ocupado"
              @click="ejecutar(() => consultarHistorial(item.id))">
              <span><strong>{{ item.nombre }}</strong><small>{{ item.sku }}</small></span>
              <strong>{{ item.stock }} un.</strong>
            </button>
          </li>
        </ul>
      </section>
      <section v-if="producto" class="tarjeta">
        <h2>{{ producto.nombre }}</h2>
        <form class="fila" @submit.prevent="registrar">
          <label>Movimiento<select v-model="tipo"><option value="entrada">Entrada</option><option value="salida">Salida</option></select></label>
          <label>Cantidad<input v-model.number="cantidad" type="number" min="1" :max="maximo" step="1" required
            :aria-invalid="excede" aria-describedby="ayuda-cantidad"></label>
          <button :disabled="ocupado || excede || sinStock">Registrar</button>
        </form>
        <p id="ayuda-cantidad" class="ayuda" :class="{ aviso: excede || sinStock }">
          <template v-if="sinStock">⚠ No hay stock disponible para registrar una salida.</template>
          <template v-else-if="excede">⚠ Solo hay {{ maximo }} un. disponibles. Ingresa una cantidad menor.</template>
          <template v-else-if="esSalida">Disponible: {{ maximo }} un.</template>
        </p>
        <p v-if="errorMovimiento" role="alert">⚠ {{ errorMovimiento }}</p>
        <h3>Historial</h3>
        <p v-if="!historial.length">Sin movimientos en esta vista.</p>
        <ul v-else>
          <li v-for="movimiento in historial" :key="movimiento.id" class="movimiento">
            <span>{{ movimiento.tipo === 'entrada' ? 'Entrada' : 'Salida' }} · {{ movimiento.cantidad }} un.</span>
            <small>{{ fecha.format(new Date(movimiento.creado_en.replace(' ', 'T') + 'Z')) }}</small>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>

<style>
:root { font: 16px/1.5 system-ui, sans-serif; background: #f5f2ec; color: #242920; }
* { box-sizing: border-box; }
body { margin: 0; }
main { width: min(1000px, calc(100% - 32px)); margin: 40px auto; }
h1 { font-size: clamp(1.8rem, 4vw, 2.7rem); margin: 0; letter-spacing: -.045em; }
header p { margin: 3px 0 24px; color: #495448; }
h2 { margin: 0 0 12px; font-size: 1.18rem; }
h3 { font-size: 1rem; }
.tarjeta { background: #fff; border: 1px solid #deddd0; border-radius: 12px; padding: 16px; }
.layout { margin-top: 16px; display: grid; grid-template-columns: 1fr 1.25fr; gap: 16px; align-items: start; }
.fila { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; }
label { display: grid; gap: 4px; font-size: .86rem; font-weight: 700; }
input, select, button { font: inherit; border: 1px solid #b9c4b7; border-radius: 7px; padding: 7px 10px; max-width: 100%; }
input[type=number] { width: 105px; }
button { background: #234d3e; color: white; cursor: pointer; border-color: #234d3e; }
button:disabled { opacity: .55; cursor: default; }
.producto, .movimiento { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; overflow-wrap: anywhere; text-align: left; }
.producto { color: #242920; background: #f4f7f2; border-color: #d2dfd0; }
.producto[aria-pressed=true] { box-shadow: inset 0 0 0 1px #234d3e; }
ul { list-style: none; padding: 0; margin-bottom: 0; }
li + li { margin-top: 8px; }
small { display: block; color: #4a594a; }
[role=alert] { color: #8a1c2e; background: #fbe9eb; border: 1px solid #efb8c1; border-radius: 8px; padding: 8px 12px; font-weight: 600; margin: 12px 0; }
.ayuda { min-height: 1.5em; margin: 6px 0 0; font-size: .9rem; color: #4a594a; }
.ayuda.aviso { color: #8a1c2e; font-weight: 600; }
input[aria-invalid=true] { border-color: #b3261e; outline-color: #b3261e; }
@media (max-width: 720px) { main { margin-top: 20px; } .layout { grid-template-columns: 1fr; } }
</style>
