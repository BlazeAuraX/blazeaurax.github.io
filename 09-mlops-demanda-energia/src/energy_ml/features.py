"""Ingeniería de variables (features) para el modelo."""

from __future__ import annotations

import pandas as pd

FEATURES = [
    "hour",
    "dayofweek",
    "month",
    "is_weekend",
    "temperature",
    "lag_24",
    "lag_168",
    "rolling_mean_24",
]
TARGET = "demand_mw"


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Agrega variables de calendario y de historia (lags).

    - lag_24: demanda a la misma hora del día anterior.
    - lag_168: demanda a la misma hora de la semana anterior.
    - rolling_mean_24: promedio de las 24 horas previas.
    Las primeras filas no tienen historia suficiente y se eliminan.
    """
    out = df.sort_values("timestamp").reset_index(drop=True).copy()
    ts = pd.to_datetime(out["timestamp"])
    out["hour"] = ts.dt.hour
    out["dayofweek"] = ts.dt.day_of_week
    out["month"] = ts.dt.month
    out["is_weekend"] = (out["dayofweek"] >= 5).astype(int)
    out["lag_24"] = out[TARGET].shift(24)
    out["lag_168"] = out[TARGET].shift(168)
    out["rolling_mean_24"] = out[TARGET].shift(1).rolling(24).mean()
    return out.dropna(subset=FEATURES).reset_index(drop=True)
