"""Pruebas del SLA. Desde backend, con el entorno activado:

    pip install -r requirements-dev.txt
    python -m unittest -v
"""

import os
import sys
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dominio import clasificar, indicar_plazo  # noqa: E402

BASE = datetime(2026, 1, 5, 9, 0, tzinfo=UTC)


def solicitud(prioridad="alta", cerrada_tras_horas=None):
    cerrado = None if cerrada_tras_horas is None else (BASE + timedelta(hours=cerrada_tras_horas))
    return {"vence_en": indicar_plazo(prioridad, BASE),
            "cerrado_en": cerrado.isoformat() if cerrado else None}


class PruebaDominio(unittest.TestCase):
    def test_plazo_segun_prioridad(self):
        for prioridad, horas in {"alta": 8, "media": 24, "baja": 48}.items():
            with self.subTest(prioridad=prioridad):
                self.assertEqual(indicar_plazo(prioridad, BASE),
                                 (BASE + timedelta(hours=horas)).isoformat())

    def test_estados_de_una_solicitud_abierta(self):
        self.assertEqual(clasificar(solicitud(), BASE + timedelta(hours=7))["estado"], "en_plazo")
        self.assertEqual(clasificar(solicitud(), BASE + timedelta(hours=9))["estado"], "vencido")

    def test_justo_en_el_vencimiento_sigue_en_plazo(self):
        self.assertEqual(clasificar(solicitud(), BASE + timedelta(hours=8))["estado"], "en_plazo")

    def test_una_cerrada_se_evalua_con_su_fecha_de_cierre(self):
        mucho_despues = BASE + timedelta(days=30)
        self.assertEqual(clasificar(solicitud(cerrada_tras_horas=2), mucho_despues)["estado"],
                         "cerrado_a_tiempo")
        self.assertEqual(clasificar(solicitud(cerrada_tras_horas=10), mucho_despues)["estado"],
                         "cerrado_tarde")


try:
    from fastapi.testclient import TestClient
except ImportError:  # FastAPI o httpx no instalados: se omiten las pruebas de la API.
    TestClient = None


@unittest.skipIf(TestClient is None, "instala requirements-dev.txt para probar la API")
class PruebaApi(unittest.TestCase):
    def setUp(self):
        self.carpeta = tempfile.TemporaryDirectory()
        os.environ["SLA_DB"] = str(Path(self.carpeta.name) / "prueba.sqlite")
        import main
        self.contexto = TestClient(main.app)
        self.cliente = self.contexto.__enter__()

    def tearDown(self):
        self.contexto.__exit__(None, None, None)
        os.environ.pop("SLA_DB", None)
        self.carpeta.cleanup()

    def test_crear_listar_y_cerrar(self):
        creada = self.cliente.post("/api/solicitudes",
                                   json={"titulo": "  Alta de usuario  ", "prioridad": "media"})
        self.assertEqual(creada.status_code, 201)
        self.assertEqual(creada.json()["titulo"], "Alta de usuario")
        self.assertEqual(creada.json()["estado"], "en_plazo")

        id_ = creada.json()["id"]
        primer_cierre = self.cliente.patch(f"/api/solicitudes/{id_}/cerrar").json()
        segundo_cierre = self.cliente.patch(f"/api/solicitudes/{id_}/cerrar").json()
        self.assertEqual(primer_cierre["estado"], "cerrado_a_tiempo")
        self.assertEqual(segundo_cierre["cerrado_en"], primer_cierre["cerrado_en"])

        panel = self.cliente.get("/api/solicitudes", params={"estado": "vencido"}).json()
        self.assertEqual(panel["datos"], [])
        self.assertEqual(panel["indicadores"]["total"], 1)
        self.assertEqual(panel["indicadores"]["cerradas_a_tiempo"], 1)

    def test_validaciones(self):
        for cuerpo in ({"titulo": "ab", "prioridad": "alta"},
                       {"titulo": "Correo", "prioridad": "urgente"}):
            with self.subTest(cuerpo=cuerpo):
                respuesta = self.cliente.post("/api/solicitudes", json=cuerpo)
                self.assertEqual(respuesta.status_code, 422)
        self.assertEqual(self.cliente.get("/api/solicitudes",
                                          params={"estado": "otro"}).status_code, 422)
        self.assertEqual(self.cliente.patch("/api/solicitudes/999/cerrar").status_code, 404)


if __name__ == "__main__":
    unittest.main()
