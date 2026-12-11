# Paulina Valenzuela · Portafolio de datos y desarrollo

[![Pruebas](https://github.com/PaulinaValenzuelaS/PaulinaValenzuelaS.github.io/actions/workflows/pruebas.yml/badge.svg)](https://github.com/PaulinaValenzuelaS/PaulinaValenzuelaS.github.io/actions/workflows/pruebas.yml)

**Analista de Datos · Desarrolladora Full Stack** · [LinkedIn](https://www.linkedin.com/in/pauvalenzuelas) · [CV en PDF](docs/CV_Paulina_Valenzuela_Silva.pdf)

**[Ver el portafolio en línea: CV interactivo y demos](https://paulinavalenzuelas.github.io)**

Proyectos que muestran el ciclo completo del dato: validar y cruzar archivos, modelar en SQL, construir APIs, presentar indicadores en tableros y llevar modelos de machine learning a producción. Cada proyecto es independiente, usa datos ficticios y trae instrucciones para ejecutarlo.

![Tablero de ventas](docs/capturas/tablero-bi.png)

## Proyectos

| Proyecto | Tecnologías | Qué muestra |
| --- | --- | --- |
| [Pronóstico de demanda eléctrica (MLOps)](09-mlops-demanda-energia/) | Python, scikit-learn, Airflow, MLflow, FastAPI, Docker | Pipelines de entrenamiento y monitoreo, Model Registry con alias champion, detección de drift y reentrenamiento automático. |
| [Tablero de ventas (BI)](08-bi-ventas/) | Python, SQL, SQLite, JavaScript, DAX | ETL con validación, modelo estrella, vistas de KPI y tablero interactivo con comparación anual. |
| [Conciliación bancaria](01-conciliacion/) | Python, SQL, SQLite | Validación de archivos, reglas de conciliación y trazabilidad de excepciones. |
| [Seguimiento de SLA](04-sla-fastapi-react/) | Python, FastAPI, React, SQLite | API documentada, cálculo de plazos, filtros e indicadores de cumplimiento. |
| [Control de presupuesto](06-presupuesto-dotnet/) | C#, ASP.NET Core | Proyección de gasto, validaciones y alertas por centro de costo. |
| [API de mesa de ayuda](02-api-tickets/) | Node.js, REST, SQLite | Endpoints, validación de entradas, transiciones de estado y métricas. |
| [Tarifas de despacho](05-tarifas-java/) | Java, BigDecimal | Proceso por lote, reglas de tarifas y reporte de rechazos. |
| [Inventario de taller](07-inventario-laravel-vue/) | PHP, Laravel, Vue, SQLite | Migraciones, movimientos con transacciones e interfaz reactiva. |
| [Salud ocupacional](10-salud-ocupacional/) | PHP, Laravel, Vue, SQLite | Vigencia de exámenes por protocolo, habilitación de trabajadores y llave foránea compuesta. |
| [Botiquín por lotes (FEFO)](11-medicamentos-fefo/) | PHP, Laravel, React, SQLite | Entregas por vencimiento en una transacción y trazabilidad por lote. |
| [Torneos](12-torneos/) | PHP, Laravel, Angular, TypeScript, SQLite | Sorteo de llaves con siembra y byes, avance automático y correcciones controladas. |
| [Lector de boletas (OCR)](13-lector-boletas/) | JavaScript, Tesseract.js | OCR en el navegador, extracción y validación de RUT, sumas e IVA, y exportación a Excel. |
| [Cotizador de impresión 3D](03-cotizador-3d/) | JavaScript, HTML, CSS | Interfaz adaptable, cálculo de precio y exportación a CSV. |

## CV interactivo

`index.html` es la página de inicio del sitio: un CV en formato tablero con línea de tiempo, filtro por habilidad y enlaces a cada proyecto. Su contenido está en `sitio/datos.js`.

## Calidad del código

Cada proyecto sigue la convención oficial de su lenguaje, documenta su código con el formato estándar y tiene pruebas automáticas. GitHub Actions las ejecuta, junto con las revisiones de estilo, en cada cambio ([`.github/workflows/pruebas.yml`](.github/workflows/pruebas.yml)). El README de cada uno explica cómo ejecutarlas y, si usa base de datos, muestra el diagrama y analiza la normalización.

| Proyecto | Convención de estilo | Documentación | Pruebas | Base de datos |
| --- | --- | --- | --- | --- |
| 09 MLOps | PEP 8 (ruff) | Docstrings PEP 257 | unittest · 7 | No usa (MLflow guarda el registro) |
| 08 Tablero BI | PEP 8 (ruff) | Docstrings PEP 257 | unittest · 7 | Modelo estrella (desnormalizado a propósito, justificado) |
| 01 Conciliación | PEP 8 (ruff) | Docstrings PEP 257 | unittest · 4 | 3FN |
| 04 SLA | PEP 8 (ruff) · ESLint | Docstrings · JSDoc | unittest + TestClient · 6 | 3FN, con un plazo guardado a propósito |
| 06 Presupuesto | Convenciones de C# | Comentarios XML `///` | xUnit · 13 | No usa |
| 07 Inventario | PSR-12 (PHP_CodeSniffer) · ESLint | PHPDoc · JSDoc | PHPUnit · 7 | 3FN, con un stock derivado controlado |
| 10 Salud ocupacional | PSR-12 (PHP_CodeSniffer) · ESLint | PHPDoc | PHPUnit · 13 | 3FN, con llave foránea compuesta |
| 11 Botiquín FEFO | PSR-12 (PHP_CodeSniffer) · ESLint | PHPDoc · JSDoc | PHPUnit · 8 | 3FN, con un saldo por lote derivado controlado |
| 12 Torneos | PSR-12 (PHP_CodeSniffer) · TypeScript estricto | PHPDoc · TSDoc | PHPUnit · 10 | 3FN, con cupos de llave derivados controlados |
| 02 Mesa de ayuda | ESLint | JSDoc | node:test · 6 | 3FN |
| 05 Tarifas | Convenciones de Java | Javadoc | JUnit 5 · 14 | No usa |
| 13 Lector de boletas | ESLint | JSDoc | node:test · 15 | No usa (registro en el navegador) |
| 03 Cotizador 3D | ESLint | JSDoc | node:test · 5 | No usa |

Revisión de estilo desde la raíz: `ruff check .` para Python y `npx eslint .` para JavaScript, con la configuración de [`pyproject.toml`](pyproject.toml) y [`eslint.config.mjs`](eslint.config.mjs). [`.editorconfig`](.editorconfig) unifica la indentación y la codificación en todos los editores.

## Requisitos

Cada proyecto indica su versión. En resumen: Python 3.10+ (3.12 para el 04), Node.js 24+ (API de tickets) o 20+ (interfaces con Vite), JDK 17+, SDK de .NET 8 y PHP 8.2 con Composer 2. El 09 corre con Docker Desktop.

Los proyectos 01, 03, 05 y 08 no necesitan instalar paquetes.

## Licencia

[MIT](LICENSE)
