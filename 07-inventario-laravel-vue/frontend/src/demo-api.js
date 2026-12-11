// Simula en el navegador la API de Laravel (InventarioController.php) para publicar
// la demo sin servidor. Replica sus validaciones y respuestas; guarda en localStorage.
const CLAVE = 'demo-inventario-v1';

const marca = (minutosAtras) => new Date(Date.now() - minutosAtras * 60e3)
  .toISOString().slice(0, 19).replace('T', ' ');

function semilla() {
  return {
    productos: [
      { id: 1, sku: 'PLA-NEGRO', nombre: 'Filamento PLA negro 1 kg', stock: 12 },
      { id: 2, sku: 'PETG-BLANCO', nombre: 'Filamento PETG blanco 1 kg', stock: 5 },
      { id: 3, sku: 'BOQ-04', nombre: 'Boquilla de latón 0,4 mm', stock: 24 },
      { id: 4, sku: 'CAMA-PEI', nombre: 'Lámina PEI 235 mm', stock: 2 },
    ],
    movimientos: [
      { id: 1, producto_id: 1, tipo: 'entrada', cantidad: 15, creado_en: marca(4320) },
      { id: 2, producto_id: 1, tipo: 'salida', cantidad: 3, creado_en: marca(1500) },
      { id: 3, producto_id: 2, tipo: 'entrada', cantidad: 5, creado_en: marca(2880) },
      { id: 4, producto_id: 3, tipo: 'entrada', cantidad: 30, creado_en: marca(5000) },
      { id: 5, producto_id: 3, tipo: 'salida', cantidad: 6, creado_en: marca(300) },
      { id: 6, producto_id: 4, tipo: 'entrada', cantidad: 2, creado_en: marca(900) },
    ],
  };
}

function leer() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (guardado?.productos && guardado?.movimientos) return guardado;
  } catch { /* datos dañados: se vuelve a la semilla */ }
  return semilla();
}

function guardar(bd) {
  try { localStorage.setItem(CLAVE, JSON.stringify(bd)); } catch { /* modo privado */ }
}

const json = (datos, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json' } });

// Mismo formato que una ValidationException de Laravel (422).
const invalido = (errores) =>
  json({ message: Object.values(errores)[0][0], errors: errores }, 422);

const ordenar = (productos) => [...productos]
  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id);

function atender(metodo, ruta, cuerpo) {
  const bd = leer();
  if (ruta === '/api/productos' && metodo === 'GET') return json(ordenar(bd.productos));

  if (ruta === '/api/productos' && metodo === 'POST') {
    const sku = typeof cuerpo?.sku === 'string' ? cuerpo.sku.trim().toUpperCase() : '';
    const nombre = typeof cuerpo?.nombre === 'string' ? cuerpo.nombre.trim() : '';
    const errores = {};
    if (!sku) errores.sku = ['El campo sku es obligatorio.'];
    else if (sku.length > 24 || !/^[A-Z0-9][A-Z0-9_-]*$/.test(sku)) {
      errores.sku = ['El SKU solo admite letras, números, guion y guion bajo (máx. 24).'];
    }
    if (nombre.length < 2 || nombre.length > 80) errores.nombre = ['El nombre debe tener entre 2 y 80 caracteres.'];
    if (Object.keys(errores).length) return invalido(errores);
    if (bd.productos.some(p => p.sku === sku)) return invalido({ sku: ['El SKU ya existe.'] });
    const nuevo = { id: Math.max(0, ...bd.productos.map(p => p.id)) + 1, sku, nombre, stock: 0 };
    bd.productos.push(nuevo);
    guardar(bd);
    return json(nuevo, 201);
  }

  const mov = /^\/api\/productos\/(\d+)\/movimientos$/.exec(ruta);
  if (mov) {
    const id = Number(mov[1]);
    const producto = bd.productos.find(p => p.id === id);
    if (metodo === 'GET') {
      if (!producto) return json({ message: 'Producto no encontrado.' }, 404);
      return json(bd.movimientos.filter(m => m.producto_id === id).sort((a, b) => b.id - a.id));
    }
    if (metodo === 'POST') {
      const errores = {};
      if (!['entrada', 'salida'].includes(cuerpo?.tipo)) errores.tipo = ['El tipo debe ser entrada o salida.'];
      if (!Number.isInteger(cuerpo?.cantidad) || cuerpo.cantidad < 1 || cuerpo.cantidad > 10000) {
        errores.cantidad = ['La cantidad debe ser un entero entre 1 y 10.000.'];
      }
      if (Object.keys(errores).length) return invalido(errores);
      if (!producto) return json({ message: 'Producto no encontrado.' }, 404);
      // En Laravel esto ocurre dentro de DB::transaction con un decremento condicionado.
      if (cuerpo.tipo === 'salida' && producto.stock < cuerpo.cantidad) {
        return json({ message: 'Stock insuficiente.' }, 409);
      }
      producto.stock += cuerpo.tipo === 'salida' ? -cuerpo.cantidad : cuerpo.cantidad;
      bd.movimientos.push({
        id: Math.max(0, ...bd.movimientos.map(m => m.id)) + 1,
        producto_id: id, tipo: cuerpo.tipo, cantidad: cuerpo.cantidad, creado_en: marca(0),
      });
      guardar(bd);
      return json(producto, 201);
    }
  }
  return json({ message: 'Ruta no encontrada.' }, 404);
}

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (recurso, opciones = {}) => {
  if (typeof recurso !== 'string' || !recurso.startsWith('/api/')) return fetchOriginal(recurso, opciones);
  await new Promise(listo => setTimeout(listo, 180));
  const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
  return atender((opciones.method || 'GET').toUpperCase(), new URL(recurso, location.origin).pathname, cuerpo);
};
