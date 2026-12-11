"""DAG de entrenamiento: datos -> validación -> features -> entrenar -> promover.

Cada función con @task es un paso. Airflow los ejecuta en orden, reintenta si
fallan y guarda el historial de cada ejecución.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
from airflow.sdk import Param, dag, task

DATA_DIR = Path("/opt/airflow/data")
EXPERIMENT = "energy-demand-training"


@dag(
    dag_id="energy_demand_training",
    description="Entrena modelos de demanda eléctrica y promueve el mejor a producción",
    schedule="@weekly",
    start_date=datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    default_args={"retries": 1, "retry_delay": timedelta(minutes=1)},
    params={
        "days": Param(730, type="integer", minimum=60, description="Días de historia"),
        "seed": Param(42, type="integer"),
        "demand_shift": Param(0.0, type="number", description="Cambio de demanda (MW)"),
        "temperature_shift": Param(0.0, type="number", description="Cambio de temperatura (°C)"),
    },
    tags=["mlops", "energia", "entrenamiento"],
)
def energy_demand_training():
    """Entrena candidatos y promueve el mejor a producción."""

    @task
    def extract(**context) -> str:
        """Obtiene los datos. Aquí se simulan; en un proyecto real sería una BD o API."""
        from energy_ml.data import generate_demand

        p = context["params"]
        df = generate_demand(
            days=p["days"], seed=p["seed"],
            demand_shift=p["demand_shift"], temperature_shift=p["temperature_shift"],
        )
        path = DATA_DIR / f"raw_{context['run_id'].replace(':', '_')}.csv"
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        df.to_csv(path, index=False)
        print(f"[extract] {len(df)} filas -> {path}")
        return str(path)

    @task
    def validate(raw_path: str) -> str:
        """Control de calidad: si los datos vienen malos, el pipeline se detiene aquí."""
        from energy_ml.data import validate as check

        problems = check(pd.read_csv(raw_path, parse_dates=["timestamp"]))
        if problems:
            raise ValueError(f"Datos inválidos: {problems}")
        print("[validate] datos OK")
        return raw_path

    @task
    def build_features(raw_path: str) -> str:
        """Calcula las variables del modelo y las guarda en CSV."""
        from energy_ml.features import build_features as build

        feats = build(pd.read_csv(raw_path, parse_dates=["timestamp"]))
        path = raw_path.replace("raw_", "features_")
        feats.to_csv(path, index=False)
        print(f"[features] {len(feats)} filas con {feats.shape[1]} columnas")
        return path

    @task
    def train(features_path: str, **context) -> dict:
        """Entrena los modelos candidatos y retorna el mejor."""
        from energy_ml.train import train_candidates

        feats = pd.read_csv(features_path, parse_dates=["timestamp"])
        return train_candidates(feats, EXPERIMENT, data_version=context["run_id"])

    @task
    def promote(best: dict, features_path: str) -> dict:
        """Promueve el candidato si mejora al champion actual."""
        from energy_ml.registry import promote_if_better

        feats = pd.read_csv(features_path, parse_dates=["timestamp"])
        decision = promote_if_better(best, feats)
        if decision["promoted"]:
            # El último mes de datos del modelo en producción es la referencia del
            # monitoreo (misma estación del año que los datos que vendrán).
            feats.tail(30 * 24).to_csv(DATA_DIR / "reference.csv", index=False)
        return decision

    features_path = build_features(validate(extract()))
    promote(train(features_path), features_path)


energy_demand_training()
