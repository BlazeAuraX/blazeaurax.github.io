"""Pruebas del pipeline de ML.

Ejecutar desde 09-mlops-demanda-energia con:  python -m unittest -v.
"""

import sys
import unittest
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from energy_ml.data import generate_demand, validate  # noqa: E402
from energy_ml.drift import drift_report, has_drift  # noqa: E402
from energy_ml.features import FEATURES, build_features  # noqa: E402
from energy_ml.train import regression_metrics, time_split  # noqa: E402


class PruebasDatos(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = generate_demand(days=60, seed=1)

    def test_datos_generados_son_validos(self):
        self.assertEqual(len(self.raw), 60 * 24)
        self.assertEqual(validate(self.raw), [])

    def test_validacion_detecta_problemas(self):
        malo = self.raw.copy()
        malo.loc[0, "demand_mw"] = -5
        malo.loc[1, "temperature"] = 99
        problemas = validate(malo)
        self.assertTrue(any("demanda" in p for p in problemas))
        self.assertTrue(any("temperaturas" in p for p in problemas))

    def test_features_sin_nulos_y_sin_la_primera_semana(self):
        feats = build_features(self.raw)
        self.assertTrue(feats[FEATURES].notna().all().all())
        self.assertEqual(len(feats), len(self.raw) - 168)

    def test_lag_24_es_la_misma_hora_de_ayer(self):
        feats = build_features(self.raw)
        fila = feats.iloc[10]
        ayer = self.raw.loc[
            self.raw["timestamp"] == fila["timestamp"] - pd.Timedelta(hours=24), "demand_mw"
        ]
        self.assertAlmostEqual(fila["lag_24"], ayer.item())

    def test_split_por_tiempo_no_filtra_el_futuro(self):
        train, test = time_split(build_features(self.raw), test_days=7)
        self.assertLess(train["timestamp"].max(), test["timestamp"].min())


class PruebasMetricasYDrift(unittest.TestCase):
    def test_metricas(self):
        scores = regression_metrics([100, 200], [110, 190])
        self.assertAlmostEqual(scores["mae"], 10)
        self.assertAlmostEqual(scores["mape"], 7.5)

    def test_drift_detecta_ola_de_calor(self):
        referencia = build_features(generate_demand(days=120, seed=1))
        igual = build_features(generate_demand(days=120, seed=2))
        calor = build_features(generate_demand(days=120, seed=2, temperature_shift=8))
        columnas = ["temperature", "demand_mw"]
        self.assertFalse(has_drift(drift_report(referencia, igual, columnas)))
        self.assertTrue(has_drift(drift_report(referencia, calor, columnas)))


if __name__ == "__main__":
    unittest.main()
