"""Detección de data drift con PSI (Population Stability Index).

PSI compara la distribución de una variable en los datos de entrenamiento
(referencia) con la de los datos nuevos. Regla práctica:
    PSI < 0.1  -> sin cambio
    0.1 - 0.2  -> cambio moderado
    PSI > 0.2  -> cambio importante: conviene reentrenar
"""

from __future__ import annotations

import numpy as np
import pandas as pd

PSI_THRESHOLD = 0.2


def psi(reference: pd.Series, current: pd.Series, bins: int = 10) -> float:
    """Calcula el PSI usando los cuantiles de la referencia como tramos."""
    edges = np.unique(np.quantile(reference.dropna(), np.linspace(0, 1, bins + 1)))
    if len(edges) < 2:
        return 0.0
    edges[0], edges[-1] = -np.inf, np.inf
    ref_pct = np.histogram(reference, edges)[0] / len(reference)
    cur_pct = np.histogram(current, edges)[0] / len(current)
    eps = 1e-6
    ref_pct = np.clip(ref_pct, eps, None)
    cur_pct = np.clip(cur_pct, eps, None)
    return float(np.sum((cur_pct - ref_pct) * np.log(cur_pct / ref_pct)))


def drift_report(
    reference: pd.DataFrame, current: pd.DataFrame, columns: list[str]
) -> dict[str, float]:
    """Calcula el PSI de cada columna indicada."""
    return {col: round(psi(reference[col], current[col]), 4) for col in columns}


def has_drift(report: dict[str, float], threshold: float = PSI_THRESHOLD) -> bool:
    """Indica si alguna columna supera el umbral de PSI."""
    return any(value > threshold for value in report.values())
