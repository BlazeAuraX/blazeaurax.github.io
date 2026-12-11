// Demo del ciclo MLOps en el navegador.
// Replica en JavaScript la lógica de src/energy_ml (datos, variables, PSI, métricas y regla de
// promoción) y los pasos de los DAG de Airflow. El registro de versiones imita al Model Registry
// de MLflow. El modelo de la demo es una regresión lineal (Ridge) para que corra al instante.

const HORA = 3600 * 1000;
const INICIO = Date.UTC(2024, 0, 1);
const VARIABLES = ['hour', 'dayofweek', 'month', 'is_weekend', 'temperature', 'lag_24', 'lag_168',
  'rolling_mean_24'];
const UMBRAL_PSI = 0.2;
const ALERTA_MAE = 60;
const DIAS_PRUEBA = 28;

/**
 * Generador pseudoaleatorio con semilla (mulberry32), para que la demo sea reproducible.
 * @param {number} semilla Semilla entera.
 * @returns {() => number} Función que entrega números entre 0 y 1.
 */
function crearAzar(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Número con distribución normal (Box-Muller).
 * @param {() => number} azar Generador uniforme.
 * @param {number} desviacion Desviación estándar.
 * @returns {number} Valor aleatorio con media 0.
 */
function normal(azar, desviacion) {
  const u = Math.max(azar(), 1e-12);
  return desviacion * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * azar());
}

/**
 * Igual que generate_demand() en data.py: demanda horaria (MW) y temperatura (°C).
 * @param {number} inicio Fecha inicial en milisegundos (UTC).
 * @param {number} dias Cantidad de días.
 * @param {number} semilla Semilla del azar.
 * @param {number} cambioDemanda MW que se suman a toda la serie.
 * @param {number} cambioTemperatura °C que se suman a toda la serie.
 * @returns {object[]} Filas con fecha, temperatura y demanda.
 */
function generarDemanda(inicio, dias, semilla, cambioDemanda = 0, cambioTemperatura = 0) {
  const azar = crearAzar(semilla);
  const filas = [];
  for (let i = 0; i < dias * 24; i++) {
    const ms = inicio + i * HORA;
    const f = new Date(ms);
    const hora = f.getUTCHours();
    const diaSemana = (f.getUTCDay() + 6) % 7; // 0 = lunes, como en pandas
    const diaAnio = Math.floor((ms - Date.UTC(f.getUTCFullYear(), 0, 1)) / (24 * HORA)) + 1;
    const temperatura = 14 + 8 * Math.cos(2 * Math.PI * (diaAnio - 15) / 365) +
      5 * Math.sin(2 * Math.PI * (hora - 9) / 24) + normal(azar, 1.5) + cambioTemperatura;
    const ciclo = 180 * Math.exp(-((hora - 20) ** 2) / 18) + 120 * Math.exp(-((hora - 12) ** 2) / 10);
    const calefaccion = 14 * Math.max(15 - temperatura, 0);
    const aire = 18 * Math.max(temperatura - 22, 0);
    const tendencia = 20 * Math.floor((ms - INICIO) / (24 * HORA)) / 365;
    const demanda = 900 + ciclo + (diaSemana >= 5 ? -110 : 0) + calefaccion + aire + tendencia +
      normal(azar, 25) + cambioDemanda;
    filas.push({ ms, hora, diaSemana, mes: f.getUTCMonth() + 1, temperatura, demanda });
  }
  return filas;
}

/**
 * Igual que build_features() en features.py: calendario, lags y media móvil de 24 h.
 * @param {object[]} filas Salida de generarDemanda.
 * @returns {object[]} Filas con las variables; se descarta la primera semana (sin historia).
 */
function construirVariables(filas) {
  const salida = [];
  let suma24 = 0;
  for (let i = 0; i < filas.length; i++) {
    if (i >= 1) suma24 += filas[i - 1].demanda;
    if (i >= 25) suma24 -= filas[i - 25].demanda;
    if (i < 168) continue;
    const f = filas[i];
    salida.push({
      ms: f.ms, demand_mw: f.demanda, hour: f.hora, dayofweek: f.diaSemana, month: f.mes,
      is_weekend: f.diaSemana >= 5 ? 1 : 0, temperature: f.temperatura,
      lag_24: filas[i - 24].demanda, lag_168: filas[i - 168].demanda, rolling_mean_24: suma24 / 24,
    });
  }
  return salida;
}

/**
 * Igual que time_split() en train.py: entrena con el pasado y prueba con los últimos días.
 * @param {object[]} filas Filas con variables.
 * @returns {{entreno: object[], prueba: object[]}} Las dos partes.
 */
function dividirPorTiempo(filas) {
  const corte = filas[filas.length - 1].ms - DIAS_PRUEBA * 24 * HORA;
  return { entreno: filas.filter(f => f.ms <= corte), prueba: filas.filter(f => f.ms > corte) };
}

/**
 * Igual que regression_metrics() en train.py.
 * @param {number[]} reales Valores observados.
 * @param {number[]} predichos Valores del modelo.
 * @returns {{mae: number, rmse: number, mape: number}} Métricas de error.
 */
function metricas(reales, predichos) {
  let abs = 0, cuad = 0, pct = 0;
  reales.forEach((y, i) => {
    const e = y - predichos[i];
    abs += Math.abs(e); cuad += e * e; pct += Math.abs(e / y);
  });
  const n = reales.length;
  return { mae: abs / n, rmse: Math.sqrt(cuad / n), mape: (pct / n) * 100 };
}

// Candidatos: la misma regresión lineal con dos juegos de variables.
const CANDIDATOS = [
  { nombre: 'Lineal básica', columnas: f => VARIABLES.map(v => f[v]) },
  { nombre: 'Lineal + grados de calor y frío',
    columnas: f => [...VARIABLES.map(v => f[v]), Math.max(15 - f.temperature, 0),
      Math.max(f.temperature - 22, 0)] },
];

/**
 * Regresión Ridge con variables estandarizadas (como StandardScaler + Ridge de scikit-learn).
 * @param {number[][]} x Matriz de variables.
 * @param {number[]} y Valores a predecir.
 * @param {number} alfa Regularización.
 * @returns {(fila: number[]) => number} Función que predice.
 */
function entrenarRidge(x, y, alfa = 1) {
  const n = x.length, p = x[0].length;
  const media = Array(p).fill(0), desv = Array(p).fill(0);
  x.forEach(f => f.forEach((v, j) => { media[j] += v / n; }));
  x.forEach(f => f.forEach((v, j) => { desv[j] += (v - media[j]) ** 2 / n; }));
  const escala = desv.map(d => Math.sqrt(d) || 1);
  const mediaY = y.reduce((s, v) => s + v, 0) / n;
  // Ecuaciones normales: (Z'Z + alfa·I) w = Z'(y - media).
  const a = Array.from({ length: p }, (_, i) => Array.from({ length: p + 1 }, (_, j) => (i === j ? alfa : 0)));
  x.forEach((f, k) => {
    const z = f.map((v, j) => (v - media[j]) / escala[j]);
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) a[i][j] += z[i] * z[j];
      a[i][p] += z[i] * (y[k] - mediaY);
    }
  });
  for (let c = 0; c < p; c++) { // eliminación de Gauss con pivoteo parcial
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
    [a[c], a[piv]] = [a[piv], a[c]];
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const factor = a[r][c] / a[c][c];
      for (let k = c; k <= p; k++) a[r][k] -= factor * a[c][k];
    }
  }
  const w = a.map((fila, i) => fila[p] / fila[i]);
  return fila => mediaY + fila.reduce((s, v, j) => s + w[j] * (v - media[j]) / escala[j], 0);
}

/**
 * Cuantil con interpolación lineal (como numpy.quantile).
 * @param {number[]} ordenados Valores ordenados de menor a mayor.
 * @param {number} q Cuantil entre 0 y 1.
 * @returns {number} Valor del cuantil.
 */
function cuantil(ordenados, q) {
  const pos = (ordenados.length - 1) * q, base = Math.floor(pos);
  const sig = ordenados[Math.min(base + 1, ordenados.length - 1)];
  return ordenados[base] + (pos - base) * (sig - ordenados[base]);
}

/**
 * Igual que psi() en drift.py: tramos por cuantiles de la referencia.
 * @param {number[]} referencia Valores con los que se entrenó.
 * @param {number[]} actual Valores recientes.
 * @returns {number} Population Stability Index.
 */
function psi(referencia, actual) {
  const ordenados = [...referencia].sort((p, q) => p - q);
  const bordes = [...new Set(Array.from({ length: 11 }, (_, i) => cuantil(ordenados, i / 10)))];
  if (bordes.length < 2) return 0;
  bordes[0] = -Infinity; bordes[bordes.length - 1] = Infinity;
  const proporciones = valores => {
    const cuentas = Array(bordes.length - 1).fill(0);
    valores.forEach(v => {
      let i = bordes.length - 2;
      while (i > 0 && v < bordes[i]) i--;
      cuentas[i]++;
    });
    return cuentas.map(c => Math.max(c / valores.length, 1e-6));
  };
  const r = proporciones(referencia), a = proporciones(actual);
  return r.reduce((s, ri, i) => s + (a[i] - ri) * Math.log(a[i] / ri), 0);
}

/**
 * Crea el estado inicial del Model Registry y del registro de ejecuciones.
 * @returns {object} Estado vacío.
 */
function crearRegistro() {
  return { versiones: [], champion: null, referencia: null, ejecuciones: [] };
}

/**
 * DAG energy_demand_training: extract → validate → build_features → train → promote.
 * @param {object} registro Estado del registro (se modifica).
 * @param {number} cambioDemanda Cambio de demanda en MW.
 * @param {number} cambioTemperatura Cambio de temperatura en °C.
 * @param {string} origen Quién lanzó la ejecución.
 * @returns {object} Resumen de la ejecución.
 */
function entrenar(registro, cambioDemanda = 0, cambioTemperatura = 0, origen = 'manual') {
  const log = [];
  const crudos = generarDemanda(INICIO, 730, 42, cambioDemanda, cambioTemperatura);
  log.push(`[extract] ${crudos.length.toLocaleString('es-CL')} filas`);
  log.push('[validate] datos OK');
  const filas = construirVariables(crudos);
  log.push(`[features] ${filas.length.toLocaleString('es-CL')} filas con ${VARIABLES.length} variables`);
  const { entreno, prueba } = dividirPorTiempo(filas);
  const reales = prueba.map(f => f.demand_mw);
  const candidatos = CANDIDATOS.map(c => {
    const predecir = entrenarRidge(entreno.map(c.columnas), entreno.map(f => f.demand_mw));
    const m = metricas(reales, prueba.map(f => predecir(c.columnas(f))));
    log.push(`[train] ${c.nombre}: MAE=${m.mae.toFixed(2)} MW, MAPE=${m.mape.toFixed(2)}%`);
    return { nombre: c.nombre, columnas: c.columnas, predecir, ...m };
  });
  const mejor = candidatos.reduce((a, b) => (b.mae < a.mae ? b : a));

  // Regla de promote_if_better(): el champion se vuelve a evaluar con los datos nuevos.
  let maeChampion = null;
  const actual = registro.champion;
  if (actual) {
    maeChampion = metricas(reales, prueba.map(f => actual.predecir(actual.columnas(f)))).mae;
    log.push(`[registry] champion v${actual.version}: MAE=${maeChampion.toFixed(2)} con datos nuevos`);
  }
  const promovido = maeChampion === null || mejor.mae < maeChampion;
  if (promovido) {
    const version = { version: registro.versiones.length + 1, nombre: mejor.nombre, mae: mejor.mae,
      mape: mejor.mape, predecir: mejor.predecir, columnas: mejor.columnas, cambioDemanda,
      cambioTemperatura, hora: new Date() };
    registro.versiones.push(version);
    registro.champion = version;
    registro.referencia = filas.slice(-30 * 24); // último mes: referencia del monitoreo
    log.push(`[registry] ${mejor.nombre} promovido como v${version.version} (@champion)`);
  } else {
    log.push(`[registry] candidato MAE=${mejor.mae.toFixed(2)} no mejora. Se mantiene el champion.`);
  }
  const resumen = { dag: 'energy_demand_training', origen, candidatos, mejor, maeChampion, promovido, log };
  registro.ejecuciones.unshift(resumen);
  return resumen;
}

/**
 * DAG energy_demand_monitoring: calcula PSI y MAE del champion con 14 días recientes.
 * Si hay drift o el error supera la alerta, dispara el entrenamiento (como TriggerDagRunOperator).
 * @param {object} registro Estado del registro (se modifica).
 * @param {number} cambioDemanda Cambio de demanda en MW.
 * @param {number} cambioTemperatura Cambio de temperatura en °C.
 * @returns {object} Resumen del monitoreo y, si corresponde, del reentrenamiento.
 */
function monitorear(registro, cambioDemanda = 0, cambioTemperatura = 0) {
  const ref = registro.referencia;
  const inicio = ref[ref.length - 1].ms + HORA - 8 * 24 * HORA;
  const recientes = construirVariables(generarDemanda(inicio, 22, 7, cambioDemanda, cambioTemperatura))
    .slice(-14 * 24);
  const columnas = ['temperature', 'demand_mw', 'lag_24'];
  const psis = Object.fromEntries(columnas.map(c => [c, psi(ref.map(f => f[c]), recientes.map(f => f[c]))]));
  const champion = registro.champion;
  const m = metricas(recientes.map(f => f.demand_mw), recientes.map(f => champion.predecir(champion.columnas(f))));
  const drift = Object.values(psis).some(v => v > UMBRAL_PSI);
  const reentrenar = drift || m.mae > ALERTA_MAE;
  const log = [
    `[monitor] PSI temperatura=${psis.temperature.toFixed(3)}, demanda=${psis.demand_mw.toFixed(3)}, ` +
      `lag_24=${psis.lag_24.toFixed(3)}`,
    `[monitor] MAE champion v${champion.version}=${m.mae.toFixed(2)} MW · drift=${drift} · reentrenar=${reentrenar}`,
    reentrenar ? '[trigger_retraining] lanza energy_demand_training' : '[should_retrain] False: se saltan los pasos siguientes',
  ];
  const resumen = { dag: 'energy_demand_monitoring', origen: 'manual', psis, ...m, drift, reentrenar,
    version: champion.version, log };
  registro.ejecuciones.unshift(resumen);
  if (reentrenar) resumen.reentrenamiento = entrenar(registro, cambioDemanda, cambioTemperatura, 'monitoreo');
  return resumen;
}

// ---------- Interfaz ----------
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const mw = v => v.toLocaleString('es-CL', { maximumFractionDigits: 1 }) + ' MW';
  const num = (v, d = 2) => v.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  let registro = crearRegistro();

  const PASOS = {
    energy_demand_training: ['extract', 'validate', 'build_features', 'train', 'promote'],
    energy_demand_monitoring: ['check_model', 'should_retrain', 'trigger_retraining'],
  };

  // Dibuja los pasos de un DAG con su estado (como la vista Graph de Airflow).
  const pintarPasos = (id, dag, saltados = []) => {
    $(id).innerHTML = PASOS[dag].map(p => {
      const salto = saltados.includes(p);
      return `<span class="estado ${salto ? 'neutro' : 'bueno'}">${salto ? '⤼' : '✓'} ${p}</span>`;
    }).join('<span class="flecha" aria-hidden="true">→</span>');
  };

  const pintarEntrenamiento = r => {
    pintarPasos('pasos-entreno', 'energy_demand_training');
    $('candidatos').innerHTML = r.candidatos.map(c => `<tr><td>${c.nombre}</td>
      <td class="num">${num(c.mae)}</td><td class="num">${num(c.rmse)}</td><td class="num">${num(c.mape)}%</td>
      <td>${c === r.mejor ? '<span class="estado bueno">Mejor candidato</span>' : ''}</td></tr>`).join('');
    $('decision').innerHTML = r.maeChampion === null
      ? '<span class="estado bueno">✓ Primer modelo: pasa a ser champion</span>'
      : r.promovido
        ? `<span class="estado bueno">✓ Promovido: MAE ${num(r.mejor.mae)} &lt; champion ${num(r.maeChampion)}</span>`
        : `<span class="estado alerta">! No mejora: MAE ${num(r.mejor.mae)} ≥ champion ${num(r.maeChampion)}</span>`;
  };

  const pintarRegistro = () => {
    $('versiones').innerHTML = [...registro.versiones].reverse().map(v => `<tr>
      <td>v${v.version}</td><td>${v.nombre}</td><td class="num">${num(v.mae)}</td><td class="num">${num(v.mape)}%</td>
      <td>${v.cambioTemperatura || v.cambioDemanda ? `${v.cambioTemperatura >= 0 ? '+' : ''}${v.cambioTemperatura} °C, ` +
        `${v.cambioDemanda >= 0 ? '+' : ''}${v.cambioDemanda} MW` : 'Normales'}</td>
      <td>${v === registro.champion ? '<span class="estado bueno">@champion</span>' : ''}</td>
      <td>${v.hora.toLocaleTimeString('es-CL')}</td></tr>`).join('');
    $('bitacora').textContent = registro.ejecuciones.map(e =>
      `▸ ${e.dag} (${e.origen})\n${e.log.map(l => '  ' + l).join('\n')}`).join('\n\n');
  };

  const pintarMonitoreo = r => {
    pintarPasos('pasos-monitoreo', 'energy_demand_monitoring', r.reentrenar ? [] : ['trigger_retraining']);
    const tono = v => (v > UMBRAL_PSI ? 'malo' : v > 0.1 ? 'alerta' : 'bueno');
    $('kpis-monitoreo').innerHTML = [
      ['PSI temperatura', r.psis.temperature, true], ['PSI demanda', r.psis.demand_mw, true],
      ['PSI lag_24', r.psis.lag_24, true], ['MAE champion v' + r.version, r.mae, false],
    ].map(([t, v, esPsi]) => `<div class="kpi"><span>${t}</span><strong>${esPsi ? num(v, 3) : mw(v)}</strong>
      <span class="estado ${esPsi ? tono(v) : v > ALERTA_MAE ? 'malo' : 'bueno'}">${esPsi
        ? (v > UMBRAL_PSI ? 'Cambio importante' : v > 0.1 ? 'Moderado' : 'Estable')
        : (v > ALERTA_MAE ? 'Sobre la alerta' : 'Dentro de lo esperado')}</span></div>`).join('');
    $('resultado-monitoreo').innerHTML = r.reentrenar
      ? `<span class="estado malo">✕ Drift detectado: se reentrenó automáticamente</span> ${r.reentrenamiento.promovido
        ? `La nueva versión v${registro.champion.version} es ahora champion.` : 'El candidato no mejoró y se mantiene el champion.'}`
      : '<span class="estado bueno">✓ Datos estables: no hace falta reentrenar</span>';
    if (r.reentrenamiento) pintarEntrenamiento(r.reentrenamiento);
  };

  const leerCambios = () => [Number($('cambio-demanda').value), Number($('cambio-temp').value)];
  const actualizarEtiquetas = () => {
    const [d, t] = leerCambios();
    $('valor-temp').textContent = `${t >= 0 ? '+' : ''}${t} °C`;
    $('valor-demanda').textContent = `${d >= 0 ? '+' : ''}${d} MW`;
  };

  const ejecutarEntrenamiento = (avisar = true) => {
    const r = entrenar(registro);
    pintarEntrenamiento(r);
    pintarRegistro();
    if (avisar) marcarActualizado($('estado-entreno'), 'Entrenamiento terminado', [$('bloque-entreno'), $('bloque-registro')]);
  };

  $('entrenar').addEventListener('click', () => ejecutarEntrenamiento());
  $('monitorear').addEventListener('click', () => {
    const [d, t] = leerCambios();
    const r = monitorear(registro, d, t);
    pintarMonitoreo(r);
    pintarRegistro();
    marcarActualizado($('estado-monitoreo'), r.reentrenar ? 'Monitoreo terminado y modelo reentrenado' : 'Monitoreo terminado',
      [$('kpis-monitoreo'), $('bloque-registro')]);
  });
  document.querySelectorAll('[data-escenario]').forEach(boton => boton.addEventListener('click', () => {
    const [t, d] = boton.dataset.escenario.split(',');
    $('cambio-temp').value = t; $('cambio-demanda').value = d;
    actualizarEtiquetas();
    $('monitorear').click();
  }));
  ['cambio-temp', 'cambio-demanda'].forEach(id => $(id).addEventListener('input', actualizarEtiquetas));
  $('reiniciar').addEventListener('click', () => {
    registro = crearRegistro();
    $('cambio-temp').value = 0; $('cambio-demanda').value = 0;
    actualizarEtiquetas();
    $('kpis-monitoreo').innerHTML = ''; $('resultado-monitoreo').textContent = ''; $('pasos-monitoreo').innerHTML = '';
    ejecutarEntrenamiento();
  });

  actualizarEtiquetas();
  ejecutarEntrenamiento(false);
}

if (typeof globalThis !== 'undefined') {
  globalThis.SimuladorMLOps = { generarDemanda, construirVariables, psi, metricas, entrenar, monitorear, crearRegistro };
}
