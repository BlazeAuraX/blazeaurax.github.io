# Guía: cómo funcionan Airflow y MLflow en este proyecto

## 1. La idea general

En un proyecto de ML "normal" alguien corre un notebook, obtiene un modelo y lo guarda en una
carpeta. Los problemas aparecen después:

- ¿Quién lo vuelve a entrenar cuando llegan datos nuevos?
- ¿Cuál de los 20 modelos que probé era el mejor y con qué parámetros?
- ¿Cuál está en producción ahora?
- ¿Cómo sé si el modelo empezó a equivocarse?

**MLOps** responde a esas preguntas automatizando el ciclo. En este proyecto:

| Herramienta | Rol | Analogía |
|---|---|---|
| **Airflow** | Ejecuta los pasos en orden y con horario | Director de orquesta |
| **MLflow** | Registra experimentos y guarda modelos con versiones | Cuaderno de laboratorio + bodega |
| **FastAPI** | Expone el modelo para usarlo | Ventanilla de atención |
| **Docker** | Empaqueta todo para que corra igual en cualquier PC | Contenedor de barco |

---

## 2. Apache Airflow

### Conceptos clave

- **DAG** (*Directed Acyclic Graph*): el flujo de trabajo. Es un archivo Python en `dags/`.
  "Acíclico" significa que no hay vueltas: los pasos van siempre hacia adelante.
- **Task:** cada paso del DAG. Aquí usamos el decorador `@task`.
- **Schedule:** cuándo se ejecuta (`@weekly`, `@daily`, o una expresión cron como `0 6 * * *`).
- **Run:** una ejecución concreta del DAG. Cada una tiene un `run_id`.
- **XCom:** el mecanismo para pasar datos pequeños entre tasks. Lo que una `@task` retorna
  llega como argumento a la siguiente. Por eso pasamos **rutas** de archivos, no DataFrames
  (los datos grandes no deben viajar por XCom).
- **Params:** parámetros que puedes cambiar al lanzar el DAG a mano (botón "Trigger").
- **Retries:** si una task falla, Airflow la reintenta (`retries=1` en este proyecto).

### Cómo se leen las dependencias

En `dags/training_pipeline.py`, al final:

```python
features_path = build_features(validate(extract()))
promote(train(features_path), features_path)
```

Airflow lee esto como: `extract → validate → build_features → train → promote`.
Como `promote` recibe `features_path`, también depende de `build_features`.

En `dags/monitoring_pipeline.py` se usa el operador `>>`, que significa "después de":

```python
should_retrain(result) >> retrain
```

### Dos tipos de task que vale la pena conocer

- **`@task.short_circuit`:** si retorna `False`, Airflow **salta** todas las tasks siguientes.
  Así el monitoreo solo reentrena cuando hace falta.
- **`TriggerDagRunOperator`:** un DAG lanza a otro. Así el monitoreo dispara el entrenamiento.

### Qué mirar en la interfaz (http://localhost:8080)

1. **DAGs:** la lista de pipelines. El interruptor activa o pausa cada uno.
2. Entra a `energy_demand_training` y abre la vista **Graph**: ves los pasos y su estado por color
   (verde = éxito, rojo = falla, rosado = saltado).
3. Haz clic en una task y luego en **Logs**: ahí aparecen los mensajes `[train]`, `[registry]`.
4. Botón **Trigger** (▶): lanza el DAG a mano y te deja cambiar los params.
   Prueba el DAG de monitoreo con `temperature_shift = 8` para simular una ola de calor.

---

## 3. MLflow

MLflow tiene dos partes que usamos aquí.

### 3.1 Tracking: el cuaderno de experimentos

Cada entrenamiento es un **run** dentro de un **experiment**. En cada run se guarda:

| Qué | Ejemplo | Función |
|---|---|---|
| Parámetros | `model_type`, `train_rows` | `mlflow.log_params()` |
| Métricas | `mae`, `rmse`, `mape` | `mlflow.log_metrics()` |
| Tags | `data_version` | `mlflow.set_tags()` |
| Artefactos | `feature_importances.json` | `mlflow.log_dict()` |
| El modelo | el archivo entrenado + su firma | `mlflow.sklearn.log_model()` |

Ver `src/energy_ml/train.py`. El patrón básico es:

```python
mlflow.set_experiment("energy-demand-training")
with mlflow.start_run(run_name="random_forest"):
    model.fit(X, y)
    mlflow.log_metrics({"mae": 23.9})
    mlflow.sklearn.log_model(model, name="model")
```

**La firma (signature)** describe qué columnas y tipos espera el modelo. Si la API recibe datos
con otra forma, MLflow avisa en vez de predecir algo sin sentido.

### 3.2 Model Registry: la bodega con versiones

- Un **registered model** (`energy-demand`) agrupa versiones: v1, v2, v3…
- Un **alias** es una etiqueta que apunta a una versión. Usamos **`@champion`** = "la que está en
  producción".
- Todo el mundo pide el modelo por alias: `models:/energy-demand@champion`.
  Para cambiar el modelo en producción **solo se mueve el alias**. No se toca código.

Ver `src/energy_ml/registry.py`. La lógica es:

1. Busca el champion actual.
2. Lo evalúa con los **datos nuevos** (comparación justa: mismo set de prueba).
3. Si el candidato tiene menor MAE, lo registra como nueva versión y le pasa el alias.

### Qué mirar en la interfaz (http://localhost:5000)

1. **Experiments → energy-demand-training:** una fila por modelo entrenado. Selecciona varias y
   presiona **Compare** para ver sus métricas lado a lado.
2. **Experiments → energy-demand-monitoring:** el MAE y el PSI de cada monitoreo. Sirve para
   ver en un gráfico cómo se degrada el modelo.
3. **Models → energy-demand:** las versiones y cuál tiene el alias `champion`.

---

## 4. Conceptos de ML que aparecen

- **MAE** (*Mean Absolute Error*): error promedio en MW. "El modelo se equivoca en ~22 MW".
- **MAPE:** el mismo error, pero en porcentaje (~2 %).
- **Split por tiempo:** en series de tiempo se entrena con el pasado y se prueba con el futuro.
  Nunca se mezclan al azar, porque el modelo "vería el futuro" y su error real sería peor.
- **Lags:** la demanda de ayer y de la semana pasada a la misma hora. Son las variables más
  importantes del modelo.
- **Data drift:** los datos nuevos ya no se parecen a los del entrenamiento (por ejemplo, una ola
  de calor). Se mide con **PSI**: < 0,1 estable · 0,1–0,2 moderado · > 0,2 cambio importante.

---

## 5. Preguntas típicas de entrevista (y cómo responderlas con este proyecto)

**¿Qué es MLOps?**
Aplicar prácticas de DevOps al ML: automatizar entrenamiento, versionar modelos, desplegarlos de
forma reproducible y monitorearlos en producción.

**¿Por qué Airflow y no un cron?**
Airflow maneja dependencias entre pasos, reintentos, historial, logs por paso, parámetros y una
interfaz para ver qué falló. Un cron solo ejecuta un comando a una hora.

**¿Cómo decides qué modelo pasa a producción?**
Comparo el candidato con el champion actual sobre los mismos datos recientes. Solo lo promuevo si
mejora el MAE. Uso un alias en el Model Registry, así el cambio es inmediato y reversible:
para volver atrás, muevo el alias a la versión anterior.

**¿Cómo detectas que un modelo se degradó?**
Con dos señales: data drift (PSI de las variables) y el error real (MAE) cuando llegan los
valores verdaderos. Si alguno supera el umbral, el DAG de monitoreo dispara el reentrenamiento.

**¿Qué cambiarías para producción?**
Autenticación en Airflow y MLflow, PostgreSQL como backend de MLflow, artefactos en la nube
(GCS/S3), CeleryExecutor o KubernetesExecutor para escalar, y alertas (correo/Slack) cuando hay drift.

---

## 6. Ejercicios para practicar

1. Agrega un nuevo modelo candidato en `CANDIDATES` (por ejemplo, `GradientBoostingRegressor`)
   y mira en MLflow si gana.
2. Cambia el umbral `MAE_ALERT` y lanza el monitoreo con `demand_shift = 50`.
3. Vuelve a la versión anterior moviendo el alias `champion` a v1 en la UI de MLflow y llama a
   `POST /reload` en la API.
4. Agrega una variable nueva (por ejemplo, `is_holiday`) en `features.py` y su test.
