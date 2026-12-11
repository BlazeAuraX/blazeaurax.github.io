"""Pruebas de la conciliación. Ejecutar desde 01-conciliacion con:  python -m unittest -v."""

import contextlib
import csv
import io
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import conciliar  # noqa: E402


def escribir(carpeta, nombre, filas):
    ruta = Path(carpeta) / nombre
    ruta.write_text("referencia,fecha,monto_clp\n" + "\n".join(filas) + "\n", encoding="utf-8")
    return ruta


def leer(ruta):
    with ruta.open(encoding="utf-8-sig", newline="") as archivo:
        return list(csv.DictReader(archivo))


class PruebaLectura(unittest.TestCase):
    def test_normaliza_referencia_y_rechaza_errores(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = escribir(carpeta, "banco.csv", [
                "trx-1,2026-11-02,1000",
                "TRX-1,2026-11-03,500",
                "TRX-2,2026-11-31,100",
                "TRX-3,2026-11-04,diez",
                "TRX-4,,100",
            ])
            movimientos, rechazados = conciliar.leer_movimientos(ruta, "banco")
        self.assertEqual(movimientos, [("banco", "TRX-1", "2026-11-02", 1000)])
        motivos = [motivo for *_, motivo in rechazados]
        self.assertEqual(motivos, [
            "Referencia duplicada en este origen",
            "Fecha inválida; se espera AAAA-MM-DD",
            "Monto no es un número entero",
            "Se requieren las tres columnas",
        ])
        # La línea informada es la del archivo (la 1 es el encabezado).
        self.assertEqual([linea for _, linea, *_ in rechazados], [3, 4, 5, 6])

    def test_encabezado_incorrecto(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / "banco.csv"
            ruta.write_text("ref,fecha,monto\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "encabezado esperado"):
                conciliar.leer_movimientos(ruta, "banco")


class PruebaConciliacion(unittest.TestCase):
    def test_clasifica_cada_referencia(self):
        with tempfile.TemporaryDirectory() as carpeta:
            banco = escribir(carpeta, "banco.csv", [
                "A,2026-11-01,100", "B,2026-11-02,200", "C,2026-11-03,300"])
            contabilidad = escribir(carpeta, "contabilidad.csv", [
                "A,2026-11-01,100", "B,2026-11-02,250", "D,2026-11-04,400"])
            salida = Path(carpeta) / "salida"
            with contextlib.redirect_stdout(io.StringIO()):
                conciliar.conciliar(banco, contabilidad, salida)
            detalle = {fila["referencia"]: fila for fila in leer(salida / "detalle.csv")}
            resumen = {fila["estado"]: fila for fila in leer(salida / "resumen.csv")}

        self.assertEqual({ref: fila["estado"] for ref, fila in detalle.items()}, {
            "A": "CONCILIADO", "B": "DIFERENCIA_MONTO",
            "C": "SOLO_BANCO", "D": "SOLO_CONTABILIDAD"})
        self.assertEqual(detalle["B"]["diferencia_clp"], "-50")
        self.assertEqual(resumen["DIFERENCIA_MONTO"]["diferencia_absoluta_clp"], "50")

    def test_volver_a_ejecutar_no_duplica(self):
        with tempfile.TemporaryDirectory() as carpeta:
            banco = escribir(carpeta, "banco.csv", ["A,2026-11-01,100"])
            contabilidad = escribir(carpeta, "contabilidad.csv", ["A,2026-11-01,100"])
            salida = Path(carpeta) / "salida"
            with contextlib.redirect_stdout(io.StringIO()):
                conciliar.conciliar(banco, contabilidad, salida)
                conciliar.conciliar(banco, contabilidad, salida)
            self.assertEqual(len(leer(salida / "detalle.csv")), 1)


if __name__ == "__main__":
    unittest.main()
