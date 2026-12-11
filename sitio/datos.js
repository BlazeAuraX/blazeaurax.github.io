// Contenido del CV. Edita este archivo para actualizar la página.
window.CV = {
  nombre: 'Paulina Valenzuela Silva',
  cargo: 'Analista de Datos · Desarrolladora Full Stack',
  resumen: 'Ingeniera en Computación con más de 10 años en análisis de datos, desarrollo de software y gestión de proyectos TI. ' +
    'Diseño dashboards en Power BI, procesos ETL y automatizaciones con Python, SQL y VBA, y desarrollo aplicaciones web con Vue, React y Laravel. ' +
    'Experiencia en banca, minería y salud ocupacional, incluidos servicios para Codelco. Cofundadora de Novaion SpA.',
  ubicacion: 'Chile · disponible para cambio de residencia',
  enlaces: {
    linkedin: 'https://www.linkedin.com/in/pauvalenzuelas',
    correo: 'paulina.valenzuela.silva@gmail.com',
    cv: 'docs/CV_Paulina_Valenzuela_Silva.pdf',
    // Al subir a GitHub, pon aquí la URL del repositorio (ej. https://github.com/usuario/portafolio).
    // Así "Código y detalle" abre el código en GitHub en vez del README local.
    repo: 'https://github.com/PaulinaValenzuelaS/PaulinaValenzuelaS.github.io',
  },

  // Etiquetas para el filtro de habilidades, agrupadas.
  grupos: [
    { nombre: 'Datos y BI', habilidades: ['Power BI', 'Power Query', 'ETL', 'QlikView', 'Excel / VBA', 'Reportería'] },
    { nombre: 'Programación', habilidades: ['Python', 'SQL', 'JavaScript', 'Vue', 'React', 'PHP / Laravel', 'Java', 'C# / .NET'] },
    { nombre: 'Plataformas', habilidades: ['APIs REST', 'Docker', 'Git', 'ERP (SAP, Dynamics)', 'IA (Claude API)'] },
  ],

  experiencia: [
    {
      cargo: 'Cofundadora y Desarrolladora Full Stack', empresa: 'Novaion SpA', lugar: 'Chile',
      inicio: '2026-05', fin: null,
      logros: [
        'Novaion Games: SPA de torneos online y e-commerce para juegos de cartas, con rondas suizas, ranking y pagos con Mercado Pago.',
        'Lector de cartas por cámara (PWA) que integra APIs externas e IA (Claude API).',
        'Novaion Support Desk: tickets, roles, registro de horas, Kanban, dashboards y más de 80 pruebas automatizadas.',
        'Sitio corporativo novaion.cl en Vue 3 y Tailwind, bilingüe y con modo oscuro.',
      ],
      habilidades: ['Vue', 'PHP / Laravel', 'SQL', 'JavaScript', 'APIs REST', 'Docker', 'Git', 'Python', 'IA (Claude API)'],
    },
    {
      cargo: 'Especialista SATEP – Control de Gestión', empresa: 'ITM Chile (contratista Codelco)', lugar: 'Chile',
      inicio: '2025-12', fin: '2026-07',
      logros: [
        'Dashboards en Power BI para vigilancia médica, licencias y control operacional, con ETL en Python y Power Query.',
        'KPIOnline (Laravel + Vue): reemplazó planillas Excel con semáforo de KPI, tendencias y compromisos.',
        'Aplicaciones en Python para cruces de dotación, control de pacientes y procesamiento masivo de PDF.',
      ],
      habilidades: ['Power BI', 'Power Query', 'ETL', 'Python', 'Excel / VBA', 'PHP / Laravel', 'Vue', 'SQL', 'Git'],
    },
    {
      cargo: 'Ingeniera Analista Programadora', empresa: 'Achs Servicios (Minera Candelaria)', lugar: 'Chile',
      inicio: '2025-07', fin: '2025-11',
      logros: [
        'Macros VBA que automatizan reportes de salud ocupacional.',
        'Dashboards de vigilancia médica y agendas para la gerencia.',
        'Integración y limpieza de datos con Python y Power Query.',
      ],
      habilidades: ['Excel / VBA', 'Python', 'Power Query', 'Power BI', 'ETL'],
    },
    {
      cargo: 'Jefa de Informática', empresa: 'Cadinov Trips', lugar: 'República Dominicana',
      inicio: '2025-02', fin: '2025-05',
      logros: [
        'Lideré el área de TI y sus proyectos estratégicos.',
        'Diseñé y desarrollé el sitio web corporativo.',
        'Automatización y digitalización de procesos internos.',
      ],
      habilidades: ['JavaScript', 'React', 'Python', 'SQL', 'PHP / Laravel', 'APIs REST'],
    },
    {
      cargo: 'Analista Senior de Procesos de Información Financiera', empresa: 'Banco Falabella', lugar: 'Chile (remoto)',
      inicio: '2022-08', fin: '2024-03',
      logros: [
        'Dashboards en Power BI: informes 30% más rápidos.',
        'Automatizaciones que redujeron errores en 70% y ahorraron 5 horas semanales.',
        'Python para reducir el error manual en análisis diarios de SAP.',
      ],
      habilidades: ['Power BI', 'Python', 'Excel / VBA', 'ERP (SAP, Dynamics)'],
    },
    {
      cargo: 'Jefa de Proyectos TI', empresa: 'Servicios Limitados Ecoser', lugar: 'La Serena',
      inicio: '2017-12', fin: '2022-07',
      logros: [
        'Reportes gerenciales 40% más precisos con Power BI.',
        'Procesamiento de extractos bancarios 60% más rápido con Python.',
        'Aplicaciones web en Laravel e implementación de Dynamics AX en el grupo Ecomac.',
      ],
      habilidades: ['Power BI', 'Python', 'SQL', 'ERP (SAP, Dynamics)', 'PHP / Laravel', 'APIs REST'],
    },
    {
      cargo: 'Jefa de Proyectos TI', empresa: 'Constructora Ecomac', lugar: 'La Serena',
      inicio: '2013-03', fin: '2017-03',
      logros: [
        'Modelos de datos en QlikView para la toma de decisiones.',
        'Mejoras del sistema con Genexus y SQL Server.',
      ],
      habilidades: ['QlikView', 'Power BI', 'SQL'],
    },
    {
      cargo: 'Encargada de TI', empresa: 'Ceduc UCN', lugar: 'Coquimbo',
      inicio: '2012-08', fin: '2013-02',
      logros: [
        'Informes 40% más rápidos con Reporting Services.',
        'Aplicaciones web internas.',
      ],
      habilidades: ['Reportería', 'SQL', 'PHP / Laravel'],
    },
  ],

  cifras: [
    { valor: '70%', texto: 'menos errores con automatizaciones', fuente: 'Banco Falabella' },
    { valor: '60%', texto: 'menos tiempo procesando extractos bancarios', fuente: 'Ecoser' },
    { valor: '30%', texto: 'más rapidez en la generación de informes', fuente: 'Banco Falabella' },
    { valor: '5 h', texto: 'ahorradas cada semana', fuente: 'Banco Falabella' },
  ],

  // detalle: para qué sirve (problema), cómo lo resuelve y qué muestra la demo.
  proyectos: [
    { titulo: 'Tablero de ventas (BI)', ruta: '08-bi-ventas/', demo: '08-bi-ventas/dashboard/index.html',
      texto: 'ETL con validación, modelo estrella, KPI en SQL, tablero interactivo y medidas DAX.',
      detalle: ["Problema: la gerencia recibe ventas de 3 canales en planillas con errores y duplicados, y no sabe qué canal, zona o producto explica el crecimiento.",
        "Solución: ETL en Python que limpia y deja trazado cada rechazo, modelo estrella en SQLite y KPI en SQL; las mismas medidas en DAX para Power BI.",
        "Demo: filtra por año y canal y compara contra el año anterior."],
      habilidades: ['Python', 'SQL', 'ETL', 'Power BI', 'JavaScript'] },
    { titulo: 'Conciliación bancaria', ruta: '01-conciliacion/', demo: '01-conciliacion/demo/index.html',
      texto: 'Cruce de banco y contabilidad con rechazos trazables y salida para Power BI.',
      detalle: ["Problema: finanzas cuadra a mano la cartola del banco con la contabilidad; es lento y las diferencias se descubren tarde.",
        "Solución: script en Python que valida ambos archivos y cruza por referencia con vistas SQL; separa lo conciliado, las diferencias y lo que falta en un lado, listo para Power BI.",
        "Demo: edita los CSV y mira cómo se clasifica cada movimiento."],
      habilidades: ['Python', 'SQL', 'ETL'] },
    { titulo: 'Seguimiento de SLA', ruta: '04-sla-fastapi-react/', demo: '04-sla-fastapi-react/demo/index.html',
      texto: 'API en FastAPI y tablero en React con plazos e indicadores de cumplimiento.',
      detalle: ["Problema: soporte TI se entera de que incumplió el plazo cuando el usuario reclama.",
        "Solución: API en FastAPI que fija el plazo según prioridad (8, 24 o 48 h) y clasifica cada solicitud en plazo, vencida o cerrada a tiempo; tablero en React.",
        "Demo: la app React real; crea y cierra solicitudes."],
      habilidades: ['Python', 'React', 'SQL', 'APIs REST', 'JavaScript'] },
    { titulo: 'Control de presupuesto', ruta: '06-presupuesto-dotnet/', demo: '06-presupuesto-dotnet/demo/index.html',
      texto: 'API de proyección de gasto con alertas por centro de costo.',
      detalle: ["Problema: el sobregiro de un centro de costo se detecta al cierre de mes, cuando ya no hay margen para corregir.",
        "Solución: API en ASP.NET Core que suma gasto real y compromisos, proyecta el uso y avisa desde el 90% (alerta) o al superar el presupuesto (sobregiro).",
        "Demo: cambia los montos y el estado se recalcula al instante."],
      habilidades: ['C# / .NET', 'APIs REST'] },
    { titulo: 'Inventario de taller', ruta: '07-inventario-laravel-vue/', demo: '07-inventario-laravel-vue/demo/index.html',
      texto: 'Laravel y Vue: stock, movimientos con transacciones e historial.',
      detalle: ["Problema: el stock de insumos se lleva en planillas, queda en negativo y nadie sabe quién sacó qué.",
        "Solución: API en Laravel con validaciones y transacciones que impide salidas sin stock y guarda el historial; interfaz en Vue.",
        "Demo: la app Vue real; registra entradas y salidas, y prueba sacar más de lo que hay."],
      habilidades: ['PHP / Laravel', 'Vue', 'SQL', 'JavaScript'] },
    { titulo: 'API de mesa de ayuda', ruta: '02-api-tickets/', demo: '02-api-tickets/demo/index.html',
      texto: 'API REST en Node.js con transiciones de estado, filtros y métricas.',
      detalle: ["Problema: los tickets cambian de estado sin control (se cierran sin atenderse) y no hay métricas confiables.",
        "Solución: API REST en Node.js y SQLite que solo permite transiciones válidas (si no, responde 409), con filtros, paginación y métricas.",
        "Demo: cada acción muestra la llamada HTTP y la respuesta JSON."],
      habilidades: ['JavaScript', 'SQL', 'APIs REST'] },
    { titulo: 'Tarifas de despacho', ruta: '05-tarifas-java/', demo: '05-tarifas-java/demo/index.html',
      texto: 'Proceso por lote en Java con validación y reporte de rechazos.',
      detalle: ["Problema: cotizar cientos de despachos a mano genera errores de tarifa, y una línea mala detiene todo el proceso.",
        "Solución: programa Java que procesa el lote completo, calcula la tarifa por zona y peso con decimales exactos y separa los rechazos con su motivo.",
        "Demo: edita el archivo de pedidos y procésalo."],
      habilidades: ['Java', 'ETL'] },
    { titulo: 'Cotizador de impresión 3D', ruta: '03-cotizador-3d/', demo: '03-cotizador-3d/index.html',
      texto: 'Interfaz web con desglose de costos, margen y exportación a CSV.',
      detalle: ["Problema: en un taller de impresión 3D el precio se calcula \"a ojo\" y se olvidan costos como la electricidad o el desgaste de la máquina.",
        "Solución: calculadora web que suma filamento, energía, uso de impresora y margen, y exporta la cotización a CSV.",
        "Demo: cambia los datos de la pieza y mira el precio sugerido."],
      habilidades: ['JavaScript'] },
  ],

  formacion: [
    { titulo: 'Ingeniería en Computación', lugar: 'Universidad de La Serena', anio: '2002 – 2007' },
    { titulo: 'Diplomado Back-end Python', lugar: 'U. del Desarrollo', anio: '2025', horas: 144 },
    { titulo: 'Bootcamp Full Stack JavaScript React', lugar: 'Desafío Latam', anio: '2023', horas: 192 },
    { titulo: 'Bootcamp Data Science', lugar: 'Desafío Latam', anio: '2022', horas: 312 },
    { titulo: 'Diplomado Arquitecto Cloud', lugar: 'U. del Desarrollo', anio: '2022', horas: 177 },
    { titulo: 'Diplomado Análisis de Datos', lugar: 'U. del Desarrollo', anio: '2021', horas: 165 },
    { titulo: 'Diplomado Big Data para la Toma de Decisiones', lugar: 'PUC Chile', anio: '2020', horas: 300 },
  ],
  certificaciones: ['Scrum Product Owner', 'Kanban Essentials', 'Big Data Professional', 'OKR Certified',
    'Design Thinking', 'Técnicas Avanzadas QlikView'],
  sectores: ['Banca', 'Minería', 'Salud ocupacional', 'Construcción', 'Inmobiliario', 'Educación', 'Turismo', 'Tecnología'],
  idiomas: [
    { idioma: 'Español', nivel: 'Nativo', valor: 6 },
    { idioma: 'Inglés', nivel: 'B2', valor: 4 },
    { idioma: 'Francés', nivel: 'A2', valor: 2 },
    { idioma: 'Creole', nivel: 'A2', valor: 2 },
  ],
};
