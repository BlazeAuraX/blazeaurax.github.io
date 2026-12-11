"""Generación y validación de datos de demanda eléctrica horaria.

Los datos son sintéticos pero realistas: tienen ciclo diario, ciclo semanal,
estacionalidad anual y efecto de la temperatura (calefacción en invierno,
aire acondicionado en verano). Así el proyecto funciona sin descargar nada.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

REQUIRED_COLUMNS = ["timestamp", "temperature", "demand_mw"]


def generate_demand(
    start: str = "2024-01-01",
    days: int = 730,
    seed: int = 42,
    demand_shift: float = 0.0,
    temperature_shift: float = 0.0,
) -> pd.DataFrame:
    """Genera demanda horaria (MW) y temperatura (°C) para una región.

    `demand_shift` y `temperature_shift` simulan un cambio en el mundo real
    (por ejemplo, una ola de calor o nuevos clientes industriales). Sirven
    para probar el monitoreo de drift.
    """
    rng = np.random.default_rng(seed)
    ts = pd.date_range(start=start, periods=days * 24, freq="h")
    hour = ts.hour.to_numpy()
    dow = ts.day_of_week.to_numpy()
    doy = ts.day_of_year.to_numpy()

    # Hemisferio sur: más calor en enero, más frío en julio.
    seasonal_temp = 14 + 8 * np.cos(2 * np.pi * (doy - 15) / 365)
    daily_temp = 5 * np.sin(2 * np.pi * (hour - 9) / 24)
    temperature = seasonal_temp + daily_temp + rng.normal(0, 1.5, len(ts)) + temperature_shift

    daily_cycle = 180 * np.exp(-((hour - 20) ** 2) / 18) + 120 * np.exp(-((hour - 12) ** 2) / 10)
    weekend = np.where(dow >= 5, -110, 0)
    heating = 14 * np.clip(15 - temperature, 0, None)
    cooling = 18 * np.clip(temperature - 22, 0, None)
    # Crecimiento de ~20 MW por año desde 2024 (depende de la fecha, no del largo).
    trend = 20 * (ts - pd.Timestamp("2024-01-01")).days.to_numpy() / 365

    demand = (
        900 + daily_cycle + weekend + heating + cooling + trend
        + rng.normal(0, 25, len(ts)) + demand_shift
    )

    return pd.DataFrame(
        {"timestamp": ts, "temperature": temperature.round(2), "demand_mw": demand.round(2)}
    )


def validate(df: pd.DataFrame) -> list[str]:
    """Revisa la calidad de los datos. Devuelve la lista de problemas (vacía = OK)."""
    problems: list[str] = []
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        return [f"faltan columnas: {missing}"]
    if df.empty:
        problems.append("el dataset está vacío")
    if df[REQUIRED_COLUMNS].isna().any().any():
        problems.append("hay valores nulos")
    if (df["demand_mw"] <= 0).any():
        problems.append("hay demanda menor o igual a cero")
    if not df["temperature"].between(-20, 50).all():
        problems.append("hay temperaturas fuera de rango (-20 a 50 °C)")
    if df["timestamp"].duplicated().any():
        problems.append("hay timestamps duplicados")
    return problems
