"""DAG de monitoreo: detecta drift y degradación del modelo en producción.

Si los datos nuevos cambiaron o el error sube, dispara el reentrenamiento.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import pandas as pd
from airflow.providers.standard.operators.trigger_dagrun import TriggerDagRunOperator
from airflow.sdk import Param, dag, task

DATA_DIR = Path("/opt/airflow/data")
EXPERIMENT = "energy-demand-monitoring"
MAE_ALERT = 60.0  # MW. Si el error supera esto, hay que reentrenar.
DRIFT_COLUMNS = ["temperature", "demand_mw", "lag_24"]


@dag(
    dag_id="energy_demand_monitoring",
    description="Detecta drift y degradación del modelo en producción",
    schedule="@daily",
    start_date=datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    render_template_as_native_obj=True,  # para que conf envíe números, no textos
    params={
        "days": Param(14, type="integer", minimum=7, description="Días recientes a revisar"),
        "seed": Param(7, type="integer"),
        "demand_shift": Param(0.0, type="number", description="Simula más/menos demanda (MW)"),
        "temperature_shift": Param(0.0, type="number", description="Simula ola de calor/frío (°C)"),
    },
    tags=["mlops", "energia", "monitoreo"],
)
def energy_demand_monitoring():
    """Revisa el modelo en producción y reentrena si hace falta."""

    @task
    def check_model(**context) -> dict:
        """Calcula el PSI y el MAE del champion con datos recientes y los registra."""
        import mlflow

        from energy_ml import CHAMPION_ALIAS, MODEL_NAME
        from energy_ml.data import generate_demand
        from energy_ml.drift import drift_report, has_drift
        from energy_ml.features import FEATURES, TARGET, build_features
        from energy_ml.train import regression_metrics

        reference_path = DATA_DIR / "reference.csv"
        if not reference_path.exists():
            raise FileNotFoundError(
                "No hay modelo en producción todavía. Corre primero el entrenamiento."
            )

        p = context["params"]
        reference = pd.read_csv(reference_path, parse_dates=["timestamp"])
        # Datos "nuevos": los días que siguen al fin del entrenamiento
        # (+8 días antes, para poder calcular los lags).
        start = reference["timestamp"].max() + pd.Timedelta(hours=1) - pd.Timedelta(days=8)
        recent = build_features(generate_demand(
            start=str(start), days=p["days"] + 8, seed=p["seed"],
            demand_shift=p["demand_shift"], temperature_shift=p["temperature_shift"],
        )).tail(p["days"] * 24)

        report = drift_report(reference, recent, DRIFT_COLUMNS)
        model = mlflow.pyfunc.load_model(f"models:/{MODEL_NAME}@{CHAMPION_ALIAS}")
        scores = regression_metrics(recent[TARGET], model.predict(recent[FEATURES]))

        mlflow.set_experiment(EXPERIMENT)
        with mlflow.start_run(run_name=f"monitor-{context['run_id']}"):
            mlflow.log_params({k: p[k] for k in p})
            mlflow.log_metrics({**scores, **{f"psi_{k}": v for k, v in report.items()}})

        drift = has_drift(report)
        needs_retrain = drift or scores["mae"] > MAE_ALERT
        print(f"[monitor] PSI={report} MAE={scores['mae']:.2f} drift={drift}")
        print(f"[monitor] reentrenar={needs_retrain}")
        return {"needs_retrain": needs_retrain, "params": dict(p)}

    @task.short_circuit
    def should_retrain(result: dict) -> bool:
        """Si devuelve False, Airflow salta los pasos siguientes."""
        return result["needs_retrain"]

    result = check_model()
    retrain = TriggerDagRunOperator(
        task_id="trigger_retraining",
        trigger_dag_id="energy_demand_training",
        conf={
            "demand_shift": "{{ params.demand_shift }}",
            "temperature_shift": "{{ params.temperature_shift }}",
        },
    )
    should_retrain(result) >> retrain


energy_demand_monitoring()
