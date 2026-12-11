"""API de predicción: sirve el modelo marcado como `champion` en MLflow."""

from __future__ import annotations

import os

import mlflow
import pandas as pd
from fastapi import FastAPI, HTTPException
from mlflow.tracking import MlflowClient
from pydantic import BaseModel, Field

MODEL_NAME = os.getenv("MODEL_NAME", "energy-demand")
ALIAS = os.getenv("MODEL_ALIAS", "champion")
FEATURES = ["hour", "dayofweek", "month", "is_weekend", "temperature",
            "lag_24", "lag_168", "rolling_mean_24"]

app = FastAPI(title="Energy Demand API", version="1.0.0")
state: dict = {"model": None, "version": None}


class DemandInput(BaseModel):
    """Datos de una hora para la que se quiere predecir la demanda."""

    hour: int = Field(ge=0, le=23)
    dayofweek: int = Field(ge=0, le=6, description="0 = lunes")
    month: int = Field(ge=1, le=12)
    temperature: float = Field(ge=-20, le=50, description="°C")
    lag_24: float = Field(gt=0, description="Demanda de ayer a la misma hora (MW)")
    lag_168: float = Field(gt=0, description="Demanda de hace 7 días a la misma hora (MW)")
    rolling_mean_24: float = Field(gt=0, description="Promedio de las últimas 24 h (MW)")


def load_champion() -> None:
    """Carga desde MLflow la versión que tiene el alias champion."""
    version = MlflowClient().get_model_version_by_alias(MODEL_NAME, ALIAS)
    state["model"] = mlflow.pyfunc.load_model(f"models:/{MODEL_NAME}@{ALIAS}")
    state["version"] = version.version


@app.on_event("startup")
def startup() -> None:
    """Intenta cargar el modelo al iniciar la API."""
    try:
        load_champion()
    except Exception as exc:  # aún no hay modelo entrenado
        print(f"[api] sin modelo todavía: {exc}")


@app.get("/health")
def health() -> dict:
    """Indica si la API está activa y qué versión del modelo usa."""
    return {"status": "ok", "model_loaded": state["model"] is not None,
            "model_version": state["version"]}


@app.post("/reload")
def reload() -> dict:
    """Carga la versión que hoy tiene el alias `champion` (después de reentrenar)."""
    try:
        load_champion()
    except Exception as exc:
        raise HTTPException(503, f"No se pudo cargar el modelo: {exc}") from exc
    return {"model_version": state["version"]}


@app.post("/predict")
def predict(items: list[DemandInput]) -> dict:
    """Predice la demanda (MW) para cada hora recibida."""
    if state["model"] is None:
        raise HTTPException(503, "No hay modelo en producción. Corre el DAG de entrenamiento.")
    df = pd.DataFrame([i.model_dump() for i in items])
    df["is_weekend"] = (df["dayofweek"] >= 5).astype(int)
    preds = state["model"].predict(df[FEATURES])
    return {"model_version": state["version"],
            "predictions_mw": [round(float(p), 2) for p in preds]}
