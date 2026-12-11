"""Concilia dos CSV por referencia y materializa el resultado en SQLite."""

import argparse
import csv
import sqlite3
from datetime import date
from pathlib import Path

CAMPOS = ("referencia", "fecha", "monto_clp")
ORIGENES = ("banco", "contabilidad")


def leer_movimientos(ruta, origen):
    """Lee y valida un CSV de movimientos de un origen (banco o contabilidad).

    Normaliza la referencia a mayúsculas y rechaza filas incompletas, con fecha o monto
    inválidos o con referencia repetida en el mismo origen.

    Devuelve ``(movimientos, rechazados)``: tuplas ``(origen, referencia, fecha, monto)``
    y tuplas ``(origen, linea, referencia, motivo)``.
    """
    movimientos, rechazados, referencias = [], [], set()
    with ruta.open(encoding="utf-8-sig", newline="") as archivo:
        lector = csv.DictReader(archivo)
        if lector.fieldnames != list(CAMPOS):
            raise ValueError(f"{ruta.name}: encabezado esperado {', '.join(CAMPOS)}")
        for fila in lector:
            referencia = (fila["referencia"] or "").strip().upper()
            try:
                if None in fila or not all(fila[campo] for campo in CAMPOS):
                    raise ValueError("Se requieren las tres columnas")
                if not referencia:
                    raise ValueError("Referencia vacía")
                try:
                    fecha = date.fromisoformat(fila["fecha"].strip()).isoformat()
                except ValueError:
                    raise ValueError("Fecha inválida; se espera AAAA-MM-DD") from None
                try:
                    monto = int(fila["monto_clp"])
                except ValueError:
                    raise ValueError("Monto no es un número entero") from None
                if not -10**12 <= monto <= 10**12:
                    raise ValueError("Monto fuera del rango de la demo")
                if referencia in referencias:
                    raise ValueError("Referencia duplicada en este origen")
            except ValueError as error:
                rechazados.append((origen, lector.line_num, referencia, str(error)))
                continue
            referencias.add(referencia)
            movimientos.append((origen, referencia, fecha, monto))
    return movimientos, rechazados


def exportar(conexion, consulta, destino):
    """Exporta el resultado de una consulta a CSV, con encabezado."""
    cursor = conexion.execute(consulta)
    with destino.open("w", encoding="utf-8-sig", newline="") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(columna[0] for columna in cursor.description)
        escritor.writerows(cursor)


def conciliar(banco, contabilidad, salida):
    """Valida ambos archivos, los carga en SQLite y exporta detalle, resumen y rechazos.

    La lógica del cruce vive en las vistas de ``modelo.sql``; aquí solo se cargan
    los datos y se exportan los resultados.
    """
    entradas = [leer_movimientos(ruta, origen)
                for ruta, origen in zip((banco, contabilidad), ORIGENES, strict=True)]
    salida.mkdir(parents=True, exist_ok=True)
    esquema = Path(__file__).with_name("modelo.sql").read_text(encoding="utf-8")
    conexion = sqlite3.connect(salida / "conciliacion.sqlite")
    try:
        conexion.executescript(esquema)
        with conexion:
            conexion.execute("DELETE FROM movimientos")
            conexion.execute("DELETE FROM rechazados")
            for movimientos, rechazados in entradas:
                conexion.executemany("INSERT INTO movimientos VALUES (?, ?, ?, ?)", movimientos)
                conexion.executemany("INSERT INTO rechazados VALUES (?, ?, ?, ?)", rechazados)
        exportar(conexion, "SELECT * FROM conciliacion ORDER BY referencia", salida / "detalle.csv")
        exportar(conexion, "SELECT * FROM resumen ORDER BY estado", salida / "resumen.csv")
        exportar(conexion, "SELECT * FROM rechazados ORDER BY origen, linea",
                 salida / "rechazados.csv")
        for estado, cantidad, _ in conexion.execute("SELECT * FROM resumen ORDER BY estado"):
            print(f"{estado}: {cantidad}")
        print(f"Filas rechazadas: {sum(len(rechazos) for _, rechazos in entradas)}")
    finally:
        conexion.close()


def main():
    """Lee los argumentos de línea de comandos y ejecuta la conciliación."""
    carpeta = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--banco", type=Path, default=carpeta / "datos" / "banco.csv")
    parser.add_argument("--contabilidad", type=Path, default=carpeta / "datos" / "contabilidad.csv")
    parser.add_argument("--salida", type=Path, default=carpeta / "salida")
    args = parser.parse_args()
    try:
        conciliar(args.banco, args.contabilidad, args.salida)
    except (OSError, ValueError, sqlite3.Error) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    main()
