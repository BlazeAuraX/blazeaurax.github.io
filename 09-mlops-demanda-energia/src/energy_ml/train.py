"""Entrenamiento de modelos candidatos con registro en MLflow."""

from __future__ import annotations

from collections.abc import Callable

import mlflow
import numpy as np
import pandas as pd
from mlflow.models import infer_signature
from sklearn.base import RegressorMixin
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from energy_ml.features import FEATURES, TARGET

CANDIDATES: dict[str, Callable[[], RegressorMixin]] = {
    "ridge": lambda: make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
    "random_forest": lambda: RandomForestRegressor(
        n_estimators=80, max_depth=12, min_samples_leaf=3, n_jobs=1, random_state=42
    ),
    "hist_gradient_boosting": lambda: HistGradientBoostingRegressor(
        max_iter=300, learning_rate=0.05, random_state=42
    ),
}


# MLflow 3 guarda los modelos con skops, que por seguridad solo carga tipos
# "de confianza". Estos son los árboles internos de nuestros modelos; los
# confiamos porque los entrena nuestro propio pipeline.
TRUSTED_TYPES = [
    "sklearn.tree._tree.Tree",
    "sklearn.ensemble._hist_gradient_boosting.predictor.TreePredictor",
]


def time_split(df: pd.DataFrame, test_days: int = 28) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Divide por tiempo: el modelo nunca ve el futuro al entrenar."""
    cutoff = pd.to_datetime(df["timestamp"]).max() - pd.Timedelta(days=test_days)
    is_train = pd.to_datetime(df["timestamp"]) <= cutoff
    return df[is_train], df[~is_train]


def regression_metrics(y_true, y_pred) -> dict[str, float]:
    """Calcula MAE, RMSE y MAPE."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    err = y_true - y_pred
    return {
        "mae": float(np.mean(np.abs(err))),
        "rmse": float(np.sqrt(np.mean(err**2))),
        "mape": float(np.mean(np.abs(err / y_true)) * 100),
    }


def train_candidates(features_df: pd.DataFrame, experiment: str, data_version: str) -> dict:
    """Entrena cada candidato en un run de MLflow y devuelve el mejor (menor MAE)."""
    mlflow.set_experiment(experiment)
    train_df, test_df = time_split(features_df)
    x_train, y_train = train_df[FEATURES], train_df[TARGET]
    x_test, y_test = test_df[FEATURES], test_df[TARGET]

    results = []
    for name, factory in CANDIDATES.items():
        with mlflow.start_run(run_name=name) as run:
            model = factory()
            model.fit(x_train, y_train)
            scores = regression_metrics(y_test, model.predict(x_test))

            mlflow.set_tags({"model_type": name, "data_version": data_version})
            mlflow.log_params(
                {
                    "model_type": name,
                    "train_rows": len(train_df),
                    "test_rows": len(test_df),
                    "train_end": str(pd.to_datetime(train_df["timestamp"]).max()),
                    "features": ",".join(FEATURES),
                }
            )
            mlflow.log_metrics(scores)

            estimator = model.steps[-1][1] if hasattr(model, "steps") else model
            if hasattr(estimator, "feature_importances_"):
                values = estimator.feature_importances_.round(4).tolist()
                importances = dict(zip(FEATURES, values, strict=True))
                mlflow.log_dict(importances, "feature_importances.json")

            signature = infer_signature(x_test.head(50), model.predict(x_test.head(50)))
            info = mlflow.sklearn.log_model(
                model, name="model", signature=signature, input_example=x_test.head(3),
                skops_trusted_types=TRUSTED_TYPES,
            )
            results.append({"name": name, "run_id": run.info.run_id,
                            "model_uri": info.model_uri, **scores})
            print(f"[train] {name}: MAE={scores['mae']:.2f} MW, MAPE={scores['mape']:.2f}%")

    return min(results, key=lambda r: r["mae"])


def evaluate_model_uri(model_uri: str, features_df: pd.DataFrame) -> dict[str, float]:
    """Evalúa un modelo ya registrado sobre el mismo set de prueba que los candidatos."""
    _, test_df = time_split(features_df)
    model = mlflow.pyfunc.load_model(model_uri)
    return regression_metrics(test_df[TARGET], model.predict(test_df[FEATURES]))
