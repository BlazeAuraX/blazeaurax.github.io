// Si datos.js tiene la URL del repositorio, el enlace "Ver código" de cada demo apunta a GitHub.
(function () {
  const repo = window.CV && window.CV.enlaces && window.CV.enlaces.repo;
  if (!repo) return;
  document.querySelectorAll('[data-codigo]').forEach(enlace => {
    enlace.href = repo.replace(/\/$/, '') + '/tree/main/' + enlace.dataset.codigo;
  });
})();

/**
 * Muestra que una demo se recalculó: escribe un mensaje con la hora en el elemento
 * de estado y hace destellar los bloques de resultados.
 * @param {HTMLElement} estado Elemento donde va el mensaje (role="status").
 * @param {string} mensaje Texto a mostrar.
 * @param {HTMLElement[]} bloques Resultados a destacar.
 */
window.marcarActualizado = function (estado, mensaje, bloques) {
  const hora = new Date().toLocaleTimeString('es-CL');
  estado.textContent = '✓ ' + mensaje + ' · ' + hora;
  bloques.forEach(bloque => {
    bloque.classList.remove('destello');
    void bloque.offsetWidth; // reinicia la animación aunque se repita el clic
    bloque.classList.add('destello');
  });
};

/**
 * Guía breve de cada demo: el problema, cómo funciona y qué probar.
 * Se muestra bajo la franja superior en un panel plegable; la clave es la
 * carpeta del proyecto (atributo data-codigo del enlace "Ver código").
 */
const GUIAS = {
  '01-conciliacion/': {
    problema: 'Finanzas cuadra a mano la cartola del banco con la contabilidad: es lento y las diferencias aparecen tarde.',
    pasos: ['Lee los dos archivos y valida cada fila: fecha real, monto entero y referencia.',
      'Cruza los movimientos por referencia, sin importar mayúsculas.',
      'Clasifica cada referencia: conciliada, con diferencia de monto, o presente en un solo lado. Las filas con errores van a rechazados.'],
    probar: ['Cambia el monto de TRX-001 en contabilidad: pasa a "Diferencia de monto".',
      'Borra la línea de TRX-008 en contabilidad: desaparece de "Solo en contabilidad".',
      'Mira los rechazados: TRX-003 está repetido en el banco y TRX-007 tiene la fecha 31 de noviembre, que no existe.'],
  },
  '02-api-tickets/': {
    problema: 'Los tickets cambian de estado sin control (se cierran sin atenderse) y las métricas no son confiables.',
    pasos: ['Todo ticket nace "Abierto".',
      'Un técnico lo toma (En progreso) y luego lo resuelve; puede devolverlo a la cola o reabrirlo si el problema vuelve.',
      'La API rechaza cualquier otro cambio con el error 409. El panel derecho muestra cada llamada HTTP y su respuesta JSON.'],
    probar: ['Crea un ticket y mira el POST con respuesta 201.',
      'Pulsa "🔒 Resolver" en un ticket abierto: verás el 409 en el registro.',
      'Filtra por estado o prioridad: es el GET con parámetros.'],
  },
  '03-cotizador-3d/': {
    problema: 'En un taller de impresión 3D el precio se calcula "a ojo" y se olvidan costos como la electricidad o el desgaste de la máquina.',
    pasos: ['Filamento: gramos usados × precio por kilo.',
      'Energía: horas × potencia × tarifa eléctrica; uso de impresora: horas × costo por hora.',
      'Suma los costos y aplica el margen sobre la venta para sugerir el precio.'],
    probar: ['Sube la duración de la impresión: cambian la energía y el uso de la impresora.',
      'Cambia el margen y mira el precio sugerido.',
      'Exporta la cotización a CSV.'],
  },
  '04-sla-fastapi-react/': {
    problema: 'Soporte TI se entera de que incumplió el plazo de atención cuando el usuario reclama.',
    pasos: ['Al crear una solicitud, la API fija su plazo según la prioridad: alta 8 h, media 24 h, baja 48 h.',
      'Cada solicitud queda en plazo, vencida, cerrada a tiempo o cerrada fuera de plazo.',
      'Los indicadores muestran el cumplimiento y cuántas siguen abiertas y vencidas.'],
    probar: ['Crea una solicitud de prioridad alta y mira su plazo.',
      'Cierra una solicitud vencida: cuenta como cerrada fuera de plazo.',
      'Filtra por estado.'],
  },
  '06-presupuesto-dotnet/': {
    problema: 'El sobregiro de un centro de costo se detecta al cierre de mes, cuando ya no hay margen para corregir.',
    pasos: ['Proyectado = gastado + comprometido (órdenes de compra aún no pagadas).',
      'Bajo el 90% del presupuesto el centro está normal; desde el 90%, en alerta.',
      'Si lo proyectado supera el presupuesto, hay sobregiro.'],
    probar: ['Sube el comprometido de un centro hasta pasar el 90%: cambia a alerta.',
      'Súbelo más allá del presupuesto: cambia a sobregiro.',
      'Agrega un centro nuevo y edita sus montos.'],
  },
  '07-inventario-laravel-vue/': {
    problema: 'El stock de insumos se lleva en planillas, queda en negativo y nadie sabe quién sacó qué.',
    pasos: ['Cada producto tiene un SKU único.',
      'Las entradas suman stock y las salidas lo restan; una salida nunca puede dejarlo negativo.',
      'Cada movimiento queda en el historial con su fecha.'],
    probar: ['Elige un producto y registra una entrada.',
      'Intenta una salida mayor al stock: el formulario no lo permite.',
      'Crea un producto con un SKU que ya existe.'],
  },
  '10-salud-ocupacional/': {
    problema: 'Un trabajador entra a faena con un examen ocupacional vencido porque el control se lleva en planillas.',
    pasos: ['Cada trabajador está expuesto a protocolos (ruido, sílice, altura...) con su propia vigencia en meses.',
      'El vencimiento se calcula con la fecha del último examen: vigente, por vencer (30 días) o vencido.',
      'Está habilitado solo si todos sus protocolos están vigentes y ninguno es "no apto".'],
    probar: ['Filtra "No habilitados" y elige a alguien con un examen vencido.',
      'Registra ese examen con fecha de hoy y resultado apto: queda habilitado.',
      'Intenta una fecha futura: la API lo rechaza.'],
  },
  '11-medicamentos-fefo/': {
    problema: 'Se entregan medicamentos de lotes nuevos mientras otros vencen en bodega.',
    pasos: ['Cada medicamento tiene lotes con su fecha de vencimiento.',
      'Una entrega sale primero del lote que vence antes (FEFO) y nunca de uno vencido.',
      'Queda registrado cuánto salió de cada lote.'],
    probar: ['Elige un medicamento con varios lotes.',
      'Escribe una cantidad: la vista previa dice de qué lotes saldrá.',
      'Intenta entregar más del stock vigente o da de baja un lote vencido.'],
  },
  '12-torneos/': {
    problema: 'Las llaves de los torneos internos se arman a mano y los resultados se pierden.',
    pasos: ['Se inscriben participantes hasta llenar los cupos.',
      'Al cerrar la inscripción se sortean las llaves; si faltan jugadores, los primeros pasan directo.',
      'El ganador de cada partido avanza solo a la ronda siguiente, hasta el campeón.'],
    probar: ['Abre "Pádel primavera", inscribe una pareja y sortea las llaves.',
      'Registra resultados hasta la final.',
      'Intenta un empate: no se permite.'],
  },
  '13-lector-boletas/': {
    problema: 'Digitar boletas y facturas a mano es lento, y los errores de RUT, montos o IVA se descubren tarde.',
    pasos: ['El OCR lee el texto de la imagen en tu navegador.',
      'Se extraen RUT, folio, fecha, productos, neto, IVA y total.',
      'Se valida todo y puedes corregir antes de guardar y exportar a Excel.'],
    probar: ['Lee la "Boleta ferretería": todo cuadra y se puede guardar.',
      'Lee la "Boleta con un error": mira qué detecta y corrígelo.',
      'Guarda varias y descarga el registro para Excel.'],
  },
  '09-mlops-demanda-energia/': {
    problema: 'Un modelo de demanda eléctrica se entrena una vez y nadie nota cuando deja de acertar, por ejemplo durante una ola de calor.',
    pasos: ['Entrenamiento: prueba varios modelos con los últimos 28 días y publica el de menor error como @champion.',
      'Monitoreo diario: compara los datos nuevos con los del entrenamiento (PSI) y mide el error del modelo.',
      'Si detecta drift, reentrena y reemplaza el modelo solo si el nuevo es mejor.'],
    probar: ['Pulsa "Ejecutar entrenamiento" y mira qué candidato gana.',
      'Elige "Ola de calor" y luego "Ejecutar monitoreo": detecta el drift y reentrena.',
      'Con "Normal" el monitoreo no cambia nada: así se evitan reentrenamientos innecesarios.'],
  },
  '08-bi-ventas/': {
    problema: 'La gerencia recibe ventas de 3 canales en planillas con errores y no sabe qué canal, zona o producto explica el crecimiento.',
    pasos: ['Un ETL en Python limpia las ventas y deja registrado cada rechazo.',
      'Los datos se cargan en un modelo estrella (hechos y dimensiones).',
      'El tablero calcula los indicadores y los compara con el año anterior.'],
    probar: ['Cambia el año y mira la variación.',
      'Filtra por canal: todos los gráficos se actualizan.',
      'Pasa el mouse sobre los gráficos para ver el detalle.'],
  },
};

(function () {
  const enlace = document.querySelector('.demo-aviso [data-codigo]');
  const guia = enlace && GUIAS[enlace.dataset.codigo];
  if (!guia) return;
  const estilo = document.createElement('style');
  estilo.textContent = `
    :where(.demo-aviso) { display: flex; flex-wrap: wrap; gap: 6px 16px; align-items: center; padding: 8px 16px;
      background: #eef3f9; border-bottom: 1px solid #dde3ea; font: 14px/1.4 system-ui, sans-serif; }
    :where(.demo-aviso) span { flex: 1 1 320px; color: #444; }
    :where(.demo-aviso) a { color: #1b64be; font-weight: 600; text-decoration: none; }
    .guia { font: 15px/1.55 system-ui, sans-serif; color: #24292f; background: #fff;
      border-bottom: 1px solid #dde3ea; padding: 0 16px; }
    .guia > summary { cursor: pointer; padding: 10px 0; font-weight: 700; color: #1b64be; }
    .guia .guia-cuerpo { display: grid; gap: 4px 32px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      max-width: 1100px; padding-bottom: 14px; }
    .guia h3 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: .04em; color: #57606a; margin: 6px 0 4px; }
    .guia p, .guia ol, .guia ul { margin: 0; }
    .guia ol, .guia ul { padding-left: 20px; }`;
  document.head.append(estilo);
  const lista = (etiqueta, items) => '<' + etiqueta + '>' + items.map(t => '<li>' + t + '</li>').join('') + '</' + etiqueta + '>';
  const panel = document.createElement('details');
  panel.className = 'guia';
  panel.open = localStorage.getItem('guia-cerrada') !== '1';
  panel.innerHTML = '<summary>¿Cómo funciona? · qué probar</summary><div class="guia-cuerpo">' +
    '<div><h3>El problema</h3><p>' + guia.problema + '</p></div>' +
    '<div><h3>Cómo funciona</h3>' + lista('ol', guia.pasos) + '</div>' +
    '<div><h3>Prueba esto</h3>' + lista('ul', guia.probar) + '</div></div>';
  panel.addEventListener('toggle', () => localStorage.setItem('guia-cerrada', panel.open ? '0' : '1'));
  enlace.closest('.demo-aviso').after(panel);
})();
