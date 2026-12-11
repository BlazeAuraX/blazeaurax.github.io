# Pronóstico de demanda eléctrica con MLOps

Ciclo MLOps completo para predecir la demanda eléctrica horaria (MW) de una región: Airflow orquesta el entrenamiento y el monitoreo, MLflow registra los experimentos y versiona los modelos, y una API en FastAPI sirve el modelo en producción. Cuando los datos cambian (por ejemplo, una ola de calor), el sistema lo detecta y se reentrena solo.

```
                    ┌──────────── Airflow ────────────┐
                    │ energy_demand_training (semanal) │──► MLflow: runs, métricas y modelos
                    │ energy_demand_monitoring (diario)│        Model Registry: v1, v2… @champion
                    └───────────────┬──────────────────┘                    │
                drift o error alto ─┘ (reentrena)                           ▼
                                                              API FastAPI /predict (usa @champion)
```

## Ejecutar

Con Docker Desktop (basta con 4 GB de RAM), desde esta carpeta:

```powershell
docker compose up -d --build
```

| Servicio | URL |
| --- | --- |
| Airflow | http://localhost:8080 |
| MLflow | http://localhost:5000 |
| API (documentación) | http://localhost:8000/docs |

Demo del ciclo completo: entrena, monitorea con datos normales, simula una ola de calor y reentrena.

```powershell
bash scripts/demo.sh
```

Resultado esperado: el mejor modelo (HistGradientBoosting) logra un MAE cercano a 22 MW (MAPE ~2%). Con datos normales no hay drift. Con la ola de calor el PSI de la temperatura sube sobre 7, el error del champion pasa a ~130 MW, se reentrena solo y la versión 2 queda como champion con un MAE de ~24 MW.

La [demo en el navegador](demo/index.html) replica la lógica con una regresión lineal para que corra sin instalar nada.

## Pipelines

### Entrenamiento (`dags/training_pipeline.py`)

`extract → validate → build_features → train → promote`

| Paso | Qué hace |
| --- | --- |
| extract | Obtiene 2 años de datos horarios de demanda y temperatura. |
| validate | Detiene el pipeline si hay nulos, demanda ≤ 0, temperaturas fuera de rango o fechas duplicadas. |
| build_features | Calendario (hora, día, mes, fin de semana), `lag_24`, `lag_168` y media móvil de 24 h. |
| train | Entrena Ridge, Random Forest e HistGradientBoosting. Cada uno queda en MLflow con parámetros, métricas, importancia de variables y el modelo con su firma. |
| promote | Evalúa el champion actual con los **mismos datos nuevos**. Solo si el candidato tiene menor MAE, lo registra como nueva versión y le pasa el alias `@champion`. |

### Monitoreo (`dags/monitoring_pipeline.py`)

`check_model → should_retrain → trigger_retraining`

- **Data drift:** PSI (Population Stability Index) de temperatura, demanda y `lag_24` frente al último mes de entrenamiento. Sobre 0,2 es un cambio importante.
- **Desempeño:** MAE del champion con los datos recientes. La alerta es sobre 60 MW.
- Registra ambas señales en MLflow, para ver cómo evoluciona el modelo.
- Si alguna supera su umbral, `TriggerDagRunOperator` lanza el entrenamiento. Si no, `short_circuit` salta ese paso.

## Decisiones de diseño

| Decisión | Por qué |
| --- | --- |
| División por tiempo, no al azar | En series de tiempo el modelo no puede ver el futuro al entrenar; si no, el error medido es optimista. |
| Alias `@champion` en el Model Registry | La API siempre pide `models:/energy-demand@champion`. Cambiar de modelo o volver atrás es mover el alias, sin tocar código ni reiniciar. |
| Comparar con el champion sobre datos nuevos | El MAE guardado del champion se midió con datos antiguos; compararlo así sería injusto. |
| Pasar rutas entre tareas, no DataFrames | XCom de Airflow es para datos pequeños; los datos van a archivos. |
| Referencia del drift = último mes | Comparar contra 2 años mezcla estaciones y marca drift en verano aunque todo esté normal. |
| Datos sintéticos con patrones reales | Ciclo diario y semanal, estaciones del hemisferio sur y efecto de la temperatura (calefacción y aire acondicionado). El proyecto corre sin depender de fuentes externas. |

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `dags/` | Pipelines de Airflow. |
| `src/energy_ml/` | Lógica de ML: datos, variables, entrenamiento, registro y drift. |
| `api/` | API de predicción en FastAPI. |
| `airflow/` | Imagen de Airflow con las dependencias de ML. |
| `docs/GUIA.md` | Explicación de Airflow y MLflow con este proyecto. |
| `demo/` | Simulador del ciclo en el navegador. |

## Supuestos

Los datos son ficticios. La configuración es para desarrollo local: Airflow sin login y MLflow con SQLite. En producción usaría autenticación, PostgreSQL para MLflow, artefactos en la nube (GCS o S3) y alertas por correo o Slack.

## Pruebas y estilo

```powershell
pip install -e .
python -m unittest -v
```

Las pruebas cubren la validación de datos, que los lags correspondan a la hora correcta, que la división por tiempo no filtre el futuro, las métricas y la detección de drift ante una ola de calor. El código sigue PEP 8 y PEP 257, revisado con `ruff check .` desde la raíz.
