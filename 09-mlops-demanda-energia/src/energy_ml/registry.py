"""Model Registry: decide si el modelo nuevo reemplaza al que está en producción."""

from __future__ import annotations

from datetime import UTC, datetime

import mlflow
import pandas as pd
from mlflow.exceptions import MlflowException
from mlflow.tracking import MlflowClient

from energy_ml import CHAMPION_ALIAS, MODEL_NAME
from energy_ml.train import evaluate_model_uri


def current_champion(client: MlflowClient):
    """Retorna la versión con alias champion, o None si aún no existe."""
    try:
        return client.get_model_version_by_alias(MODEL_NAME, CHAMPION_ALIAS)
    except MlflowException:
        return None


def promote_if_better(best: dict, features_df: pd.DataFrame, min_improvement: float = 0.0) -> dict:
    """Registra el mejor candidato y lo marca como `champion` solo si mejora al actual.

    El champion actual se vuelve a evaluar con los datos NUEVOS, así la
    comparación es justa (mismo set de prueba para ambos).
    """
    client = MlflowClient()
    champion = current_champion(client)
    champion_mae = None
    if champion is not None:
        champion_mae = evaluate_model_uri(
            f"models:/{MODEL_NAME}@{CHAMPION_ALIAS}", features_df
        )["mae"]
        print(f"[registry] champion v{champion.version}: MAE={champion_mae:.2f} con datos nuevos")

    promote = champion_mae is None or best["mae"] < champion_mae - min_improvement
    if not promote:
        print(f"[registry] candidato MAE={best['mae']:.2f} no mejora. Se mantiene el champion.")
        return {"promoted": False, "candidate_mae": best["mae"], "champion_mae": champion_mae}

    version = mlflow.register_model(best["model_uri"], MODEL_NAME)
    client.set_registered_model_alias(MODEL_NAME, CHAMPION_ALIAS, version.version)
    client.set_model_version_tag(MODEL_NAME, version.version, "model_type", best["name"])
    client.set_model_version_tag(MODEL_NAME, version.version, "mae", f"{best['mae']:.3f}")
    client.set_model_version_tag(
        MODEL_NAME, version.version, "promoted_at", datetime.now(UTC).isoformat()
    )
    print(f"[registry] {best['name']} promovido como v{version.version} (@{CHAMPION_ALIAS})")
    return {"promoted": True, "version": version.version, "candidate_mae": best["mae"],
            "champion_mae": champion_mae}
