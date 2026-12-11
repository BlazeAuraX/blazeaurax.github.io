"""Pruebas del ETL. Ejecutar desde 08-bi-ventas con:  python -m unittest -v."""

import csv
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

CARPETA = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(CARPETA))

import etl  # noqa: E402

PRODUCTOS = {
    "FIL-PLA-NEG": {"sku": "FIL-PLA-NEG", "nombre": "PLA negro", "categoria": "Filamentos",
                    "precio_lista_clp": "14990", "costo_unitario_clp": "9800"},
}
CLIENTES = {
    "C0001": {"cliente_id": "C0001", "segmento": "Persona", "region": "Valparaíso",
              "macrozona": "Centro"},
}


def escribir_ventas(carpeta, filas):
    ruta = Path(carpeta) / "ventas.csv"
    with ruta.open("w", encoding="utf-8", newline="") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(etl.ENCABEZADO)
        escritor.writerows(filas)
    return ruta


class PruebaEntero(unittest.TestCase):
    def test_acepta_valor_en_rango(self):
        self.assertEqual(etl.entero("5", "cantidad", 1, 100), 5)

    def test_rechaza_texto_y_fuera_de_rango(self):
        with self.assertRaisesRegex(ValueError, "no es un número entero"):
            etl.entero("dos", "cantidad", 1, 100)
        with self.assertRaisesRegex(ValueError, "fuera de rango"):
            etl.entero("0", "cantidad", 1, 100)


class PruebaTransformar(unittest.TestCase):
    def transformar(self, filas):
        with tempfile.TemporaryDirectory() as carpeta:
            return etl.transformar(escribir_ventas(carpeta, filas), PRODUCTOS, CLIENTES)

    def test_normaliza_canal_y_sku_y_calcula_montos(self):
        validas, rechazadas = self.transformar(
            [["P1", "2025-01-10", "c0001", " WEB ", "fil-pla-neg", "2", "10000", "10"]])
        self.assertEqual(rechazadas, [])
        venta = validas[0]
        self.assertEqual((venta["canal"], venta["sku"], venta["cliente_id"]),
                         ("Web", "FIL-PLA-NEG", "C0001"))
        self.assertEqual(venta["venta_bruta_clp"], 20000)
        self.assertEqual(venta["descuento_clp"], 2000)
        self.assertEqual(venta["venta_neta_clp"], 18000)
        self.assertEqual(venta["costo_clp"], 19600)

    def test_rechaza_cada_error_con_su_motivo(self):
        base = ["P1", "2025-01-10", "C0001", "Web", "FIL-PLA-NEG", "1", "14990", "0"]
        casos = {
            "fecha inválida": {1: "2025-02-30"},
            "canal desconocido": {3: "Teléfono"},
            "SKU no existe": {4: "FIL-ABS"},
            "cliente no existe": {2: "C9999"},
            "cantidad fuera de rango": {5: "0"},
            "descuento fuera de rango": {7: "80"},
        }
        for motivo, cambios in casos.items():
            fila = [cambios.get(i, valor) for i, valor in enumerate(base)]
            with self.subTest(motivo=motivo):
                validas, rechazadas = self.transformar([fila])
                self.assertEqual(validas, [])
                self.assertIn(motivo, rechazadas[0][3])

    def test_rechaza_duplicados_de_pedido_y_sku(self):
        fila = ["P1", "2025-01-10", "C0001", "Web", "FIL-PLA-NEG", "1", "14990", "0"]
        validas, rechazadas = self.transformar([fila, fila])
        self.assertEqual(len(validas), 1)
        self.assertIn("duplicada", rechazadas[0][3])

    def test_encabezado_incorrecto_detiene_el_proceso(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / "ventas.csv"
            ruta.write_text("pedido,fecha\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Encabezado esperado"):
                etl.transformar(ruta, PRODUCTOS, CLIENTES)


class PruebaModelo(unittest.TestCase):
    def test_carga_el_modelo_y_las_vistas_cuadran_con_los_hechos(self):
        filas = [
            ["P1", "2024-03-01", "C0001", "Web", "FIL-PLA-NEG", "2", "10000", "10"],
            ["P2", "2025-03-01", "C0001", "Tienda", "FIL-PLA-NEG", "1", "10000", "0"],
        ]
        with tempfile.TemporaryDirectory() as carpeta:
            validas, rechazadas = etl.transformar(
                escribir_ventas(carpeta, filas), PRODUCTOS, CLIENTES)
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript((CARPETA / "modelo.sql").read_text(encoding="utf-8"))
        etl.cargar(db, validas, rechazadas, PRODUCTOS, CLIENTES)

        self.assertEqual(db.execute("SELECT COUNT(*) FROM fact_ventas").fetchone()[0], 2)
        # dim_fecha cubre años completos para que los filtros de tiempo no tengan huecos.
        self.assertEqual(db.execute("SELECT COUNT(*) FROM dim_fecha").fetchone()[0], 366 + 365)
        por_anio = dict(db.execute(
            "SELECT anio, SUM(venta_neta_clp) FROM v_mensual GROUP BY anio"))
        self.assertEqual(por_anio, {2024: 18000, 2025: 10000})
        self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])


if __name__ == "__main__":
    unittest.main()
