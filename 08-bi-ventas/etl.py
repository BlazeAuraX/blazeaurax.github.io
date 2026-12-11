"""ETL: valida ventas crudas, carga un modelo estrella en SQLite y exporta datos para el tablero.

Salidas:
  salida/ventas.sqlite          modelo estrella con vistas de KPI
  salida/*.csv                  tablas del modelo, listas para Power BI o Excel
  salida/rechazados.csv         filas descartadas con su motivo
  dashboard/datos.js            agregados que lee el tablero web
"""

import argparse
import csv
import json
import sqlite3
from datetime import date, timedelta
from pathlib import Path

CARPETA = Path(__file__).resolve().parent
CANALES = ("Web", "Tienda", "Marketplace")
MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
         "agosto", "septiembre", "octubre", "noviembre", "diciembre")
DIAS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
ENCABEZADO = ["pedido", "fecha", "cliente_id", "canal", "sku", "cantidad",
              "precio_unitario_clp", "descuento_pct"]


def leer_csv(ruta):
    """Lee un CSV con encabezado y devuelve sus filas como diccionarios."""
    with ruta.open(encoding="utf-8-sig", newline="") as archivo:
        return list(csv.DictReader(archivo))


def entero(texto, campo, minimo, maximo):
    """Convierte ``texto`` a entero y verifica que esté entre ``minimo`` y ``maximo``.

    Lanza ``ValueError`` con un mensaje en español que nombra el ``campo``.
    """
    try:
        valor = int(texto)
    except (TypeError, ValueError):
        raise ValueError(f"{campo} no es un número entero") from None
    if not minimo <= valor <= maximo:
        raise ValueError(f"{campo} fuera de rango ({minimo} a {maximo})")
    return valor


def transformar(ruta, productos, clientes):
    """Valida las ventas crudas y separa las líneas válidas de las rechazadas.

    Normaliza mayúsculas y espacios en canal, SKU y cliente, exige que SKU y cliente
    existan en los maestros y descarta líneas duplicadas (mismo pedido y SKU).

    Devuelve ``(validas, rechazadas)``: las válidas como diccionarios con los montos
    ya calculados y las rechazadas como tuplas ``(linea, pedido, sku, motivo)``.
    """
    canales = {canal.lower(): canal for canal in CANALES}
    validas, rechazadas, vistas = [], [], set()
    with ruta.open(encoding="utf-8-sig", newline="") as archivo:
        lector = csv.DictReader(archivo)
        if lector.fieldnames != ENCABEZADO:
            raise ValueError(f"Encabezado esperado: {', '.join(ENCABEZADO)}")
        for fila in lector:
            pedido = (fila["pedido"] or "").strip()
            sku = (fila["sku"] or "").strip().upper()
            try:
                if not pedido:
                    raise ValueError("pedido vacío")
                try:
                    fecha = date.fromisoformat(fila["fecha"].strip())
                except ValueError:
                    raise ValueError("fecha inválida") from None
                canal = canales.get((fila["canal"] or "").strip().lower())
                if canal is None:
                    raise ValueError(f"canal desconocido: {fila['canal'].strip()}")
                if sku not in productos:
                    raise ValueError("SKU no existe en el maestro de productos")
                cliente = (fila["cliente_id"] or "").strip().upper()
                if cliente not in clientes:
                    raise ValueError("cliente no existe en el maestro de clientes")
                cantidad = entero(fila["cantidad"], "cantidad", 1, 100)
                precio = entero(fila["precio_unitario_clp"], "precio", 1, 10_000_000)
                descuento = entero(fila["descuento_pct"], "descuento", 0, 50)
                if (pedido, sku) in vistas:
                    raise ValueError("línea duplicada (mismo pedido y SKU)")
            except ValueError as error:
                rechazadas.append((lector.line_num, pedido, sku, str(error)))
                continue
            vistas.add((pedido, sku))
            bruta = cantidad * precio
            descuento_clp = round(bruta * descuento / 100)
            validas.append({
                "pedido": pedido, "fecha": fecha, "sku": sku, "cliente_id": cliente,
                "canal": canal, "cantidad": cantidad, "venta_bruta_clp": bruta,
                "descuento_clp": descuento_clp, "venta_neta_clp": bruta - descuento_clp,
                "costo_clp": cantidad * int(productos[sku]["costo_unitario_clp"]),
            })
    return validas, rechazadas


def cargar(db, validas, rechazadas, productos, clientes):
    """Reemplaza el contenido del modelo estrella con las líneas validadas.

    Genera ``dim_fecha`` con años completos, asigna claves sustitutas a las demás
    dimensiones y traduce cada venta a esas claves antes de insertarla en ``fact_ventas``.
    """
    db.executescript("""
        DELETE FROM fact_ventas; DELETE FROM rechazados; DELETE FROM dim_fecha;
        DELETE FROM dim_producto; DELETE FROM dim_cliente; DELETE FROM dim_canal;
    """)
    inicio = min(v["fecha"] for v in validas).replace(month=1, day=1)
    fin = max(v["fecha"] for v in validas).replace(month=12, day=31)
    dias = (inicio + timedelta(days=n) for n in range((fin - inicio).days + 1))
    db.executemany("INSERT INTO dim_fecha VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
        (int(d.strftime("%Y%m%d")), d.isoformat(), d.year, (d.month - 1) // 3 + 1, d.month,
         MESES[d.month - 1], DIAS[d.weekday()], int(d.weekday() >= 5)) for d in dias])
    db.executemany("INSERT INTO dim_producto VALUES (?, ?, ?, ?, ?, ?)", [
        (n, p["sku"], p["nombre"], p["categoria"], int(p["precio_lista_clp"]),
         int(p["costo_unitario_clp"])) for n, p in enumerate(productos.values(), 1)])
    db.executemany("INSERT INTO dim_cliente VALUES (?, ?, ?, ?, ?)", [
        (n, c["cliente_id"], c["segmento"], c["region"], c["macrozona"])
        for n, c in enumerate(clientes.values(), 1)])
    db.executemany("INSERT INTO dim_canal VALUES (?, ?)", list(enumerate(CANALES, 1)))

    clave = {tabla: dict(db.execute(f"SELECT {campo}, {tabla.split('_')[1]}_key FROM {tabla}"))
             for tabla, campo in [("dim_producto", "sku"), ("dim_cliente", "cliente_id"),
                                  ("dim_canal", "canal")]}
    db.executemany("INSERT INTO fact_ventas VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
        (v["pedido"], int(v["fecha"].strftime("%Y%m%d")), clave["dim_producto"][v["sku"]],
         clave["dim_cliente"][v["cliente_id"]], clave["dim_canal"][v["canal"]], v["cantidad"],
         v["venta_bruta_clp"], v["descuento_clp"], v["venta_neta_clp"], v["costo_clp"])
        for v in validas])
    db.executemany("INSERT INTO rechazados VALUES (?, ?, ?, ?)", rechazadas)


def consultar(db, sql):
    """Ejecuta una consulta y devuelve las filas como diccionarios."""
    cursor = db.execute(sql)
    columnas = [c[0] for c in cursor.description]
    return [dict(zip(columnas, fila, strict=True)) for fila in cursor]


def exportar_csv(db, tabla, destino):
    """Exporta una tabla completa a CSV (UTF-8 con BOM para que Excel lo abra bien)."""
    cursor = db.execute(f"SELECT * FROM {tabla}")
    with destino.open("w", encoding="utf-8-sig", newline="") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(c[0] for c in cursor.description)
        escritor.writerows(cursor)


def exportar_tablero(db, destino):
    """Escribe ``datos.js`` con los agregados que lee el tablero web."""
    datos = {
        "mensual": consultar(db, "SELECT * FROM v_mensual ORDER BY anio, mes, canal"),
        "categoria": consultar(db, "SELECT * FROM v_categoria ORDER BY anio, canal, categoria"),
        "macrozona": consultar(db, "SELECT * FROM v_macrozona ORDER BY anio, canal, macrozona"),
        "producto": consultar(db, "SELECT * FROM v_producto ORDER BY anio, canal, sku"),
        "calidad": consultar(db, """
            SELECT (SELECT COUNT(*) FROM fact_ventas) AS lineas_cargadas,
                   (SELECT COUNT(*) FROM rechazados)  AS lineas_rechazadas"""),
    }
    texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
    destino.write_text("// Archivo generado por etl.py. No editar a mano.\n"
                       f"window.DATOS = {texto};\n", encoding="utf-8")


def main():
    """Ejecuta el proceso completo: extraer, validar, cargar y exportar."""
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--datos", type=Path, default=CARPETA / "datos")
    parser.add_argument("--salida", type=Path, default=CARPETA / "salida")
    args = parser.parse_args()

    productos = {p["sku"]: p for p in leer_csv(args.datos / "productos.csv")}
    clientes = {c["cliente_id"]: c for c in leer_csv(args.datos / "clientes.csv")}
    validas, rechazadas = transformar(args.datos / "ventas_crudas.csv", productos, clientes)

    args.salida.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(args.salida / "ventas.sqlite")
    try:
        db.executescript((CARPETA / "modelo.sql").read_text(encoding="utf-8"))
        with db:
            cargar(db, validas, rechazadas, productos, clientes)
        for tabla in ("dim_fecha", "dim_producto", "dim_cliente", "dim_canal",
                      "fact_ventas", "rechazados"):
            exportar_csv(db, tabla, args.salida / f"{tabla}.csv")
        exportar_tablero(db, CARPETA / "dashboard" / "datos.js")
        for anio, venta, margen in db.execute("""
                SELECT anio, SUM(venta_neta_clp),
                       100.0 * SUM(venta_neta_clp - costo_clp) / SUM(venta_neta_clp)
                FROM v_mensual GROUP BY anio"""):
            venta_texto = f"{venta:,}".replace(",", ".")
            print(f"{anio}: venta neta ${venta_texto} CLP · margen bruto {margen:.1f}%")
    finally:
        db.close()
    print(f"Líneas cargadas: {len(validas)} · rechazadas: {len(rechazadas)}")
    for linea, pedido, sku, motivo in rechazadas:
        print(f"  línea {linea}: {pedido} {sku}: {motivo}")


if __name__ == "__main__":
    main()
