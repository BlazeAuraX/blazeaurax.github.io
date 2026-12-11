"""Genera datos ficticios de ventas de una tienda de impresión 3D (2024-2025).

La semilla es fija: cada ejecución produce exactamente los mismos archivos.
Se agregan a propósito algunas filas con errores para que el ETL las rechace.
"""

import csv
import random
from datetime import date, timedelta
from pathlib import Path

SEMILLA = 42
CARPETA = Path(__file__).resolve().parent / "datos"

# sku, nombre, categoría, precio de lista CLP, costo unitario CLP, peso de elección
PRODUCTOS = [
    ("FIL-PLA-NEG", "Filamento PLA 1 kg negro", "Filamentos", 14990, 9800, 30),
    ("FIL-PLA-BLA", "Filamento PLA 1 kg blanco", "Filamentos", 14990, 9800, 24),
    ("FIL-PETG-1K", "Filamento PETG 1 kg", "Filamentos", 17990, 11900, 14),
    ("FIL-TPU-500", "Filamento TPU 500 g", "Filamentos", 15990, 10400, 6),
    ("FIL-SEDA-1K", "Filamento PLA seda 1 kg", "Filamentos", 19990, 12900, 9),
    ("REP-BOQ-04", "Boquillas 0,4 mm (pack 5)", "Repuestos", 4990, 1900, 12),
    ("REP-CAMA-PEI", "Cama PEI magnética", "Repuestos", 24990, 13500, 5),
    ("REP-HOTEND", "Hotend completo", "Repuestos", 32990, 19800, 3),
    ("REP-CORREA", "Correa GT2 5 m", "Repuestos", 5990, 2600, 5),
    ("ACC-SECADOR", "Secador de filamento", "Accesorios", 49990, 31000, 3),
    ("ACC-ESPATULA", "Kit de espátulas", "Accesorios", 6990, 2900, 6),
    ("ACC-CAJA", "Caja organizadora", "Accesorios", 9990, 4800, 5),
    ("SRV-PIEZA", "Pieza por encargo", "Impresión por encargo", 12990, 5200, 10),
    ("SRV-PROTO", "Prototipo funcional", "Impresión por encargo", 45990, 18500, 3),
    ("IMP-BASICA", "Impresora FDM básica", "Impresoras", 249990, 198000, 1.2),
    ("IMP-MULTI", "Impresora FDM multicolor", "Impresoras", 599990, 489000, 0.5),
]

# región, macrozona, peso aproximado de clientes
REGIONES = [
    ("Arica y Parinacota", "Norte", 1.2), ("Tarapacá", "Norte", 2),
    ("Antofagasta", "Norte", 3.5), ("Atacama", "Norte", 1.5),
    ("Coquimbo", "Centro", 4.5), ("Valparaíso", "Centro", 10),
    ("Metropolitana", "Metropolitana", 42), ("O'Higgins", "Centro", 5),
    ("Maule", "Centro", 5), ("Ñuble", "Sur", 2.5), ("Biobío", "Sur", 8),
    ("La Araucanía", "Sur", 5), ("Los Ríos", "Sur", 2), ("Los Lagos", "Sur", 4.5),
    ("Aysén", "Austral", 0.6), ("Magallanes", "Austral", 1),
]

CANALES = {2024: {"Web": 50, "Tienda": 35, "Marketplace": 15},
           2025: {"Web": 52, "Tienda": 26, "Marketplace": 22}}
PEDIDOS_BASE_DIA = {2024: 4.4, 2025: 5.1}
ESTACIONALIDAD = {1: 0.8, 2: 0.75, 3: 0.95, 4: 0.9, 5: 1.0, 6: 1.25,
                  7: 0.95, 8: 0.95, 9: 0.9, 10: 1.05, 11: 1.4, 12: 1.6}
MESES_CON_EVENTO = {6, 11}  # CyberDay y Black Friday: más descuentos
ALZA_PRECIO = {2024: 1.0, 2025: 1.05}


def elegir(rng, opciones):
    """Elige una clave de ``opciones`` usando sus valores como pesos."""
    claves = list(opciones)
    return rng.choices(claves, weights=[opciones[c] for c in claves])[0]


def generar_clientes(rng, cantidad=420):
    """Crea clientes ficticios repartidos por región según su peso en la población."""
    clientes = []
    for numero in range(1, cantidad + 1):
        region, macrozona, _ = rng.choices(REGIONES, weights=[r[2] for r in REGIONES])[0]
        segmento = "Empresa" if rng.random() < 0.18 else "Persona"
        clientes.append((f"C{numero:04d}", segmento, region, macrozona))
    return clientes


def generar_ventas(rng, clientes):
    """Genera dos años de pedidos con estacionalidad, mezcla de canales y alza de precios."""
    filas, correlativo = [], 0
    pesos = [p[5] for p in PRODUCTOS]
    dia = date(2024, 1, 1)
    while dia <= date(2025, 12, 31):
        esperados = PEDIDOS_BASE_DIA[dia.year] * ESTACIONALIDAD[dia.month]
        esperados *= 0.75 if dia.weekday() == 6 else 1.0
        for _ in range(int(esperados) + (rng.random() < esperados % 1)):
            correlativo += 1
            cliente = rng.choice(clientes)
            canal = elegir(rng, CANALES[dia.year])
            lineas = rng.choices([1, 2, 3], weights=[55, 32, 13])[0]
            # dict.fromkeys quita repetidos conservando el orden; un set no lo garantiza
            # entre ejecuciones y rompería la reproducibilidad de la semilla.
            for producto in dict.fromkeys(rng.choices(PRODUCTOS, weights=pesos, k=lineas)):
                sku, _, categoria, precio, _, _ = producto
                maximo = 6 if cliente[1] == "Empresa" else 2
                cantidad = 1 if categoria == "Impresoras" else rng.randint(1, maximo)
                if dia.month in MESES_CON_EVENTO:
                    descuento = rng.choice([0, 10, 15, 20])
                else:
                    descuento = rng.choice([0, 0, 0, 0, 5, 10])
                filas.append([f"P{correlativo:06d}", dia.isoformat(), cliente[0], canal, sku,
                              cantidad, round(precio * ALZA_PRECIO[dia.year]), descuento])
        dia += timedelta(days=1)
    return filas


def ensuciar(rng, filas):
    """Simula problemas típicos de una exportación manual."""
    for fila in rng.sample(filas, 40):
        fila[3] = fila[3].upper() + " "          # canal con mayúsculas y espacio
    for fila in rng.sample(filas, 25):
        fila[4] = fila[4].lower()                # SKU en minúsculas
    errores = [
        ["P900001", "2025-02-30", "C0001", "Web", "FIL-PLA-NEG", 1, 15740, 0],
        ["P900002", "2025-03-04", "C0002", "Web", "FIL-ABS-1K", 2, 16990, 0],
        ["P900003", "2025-03-05", "C0003", "Tienda", "REP-BOQ-04", 0, 5240, 0],
        ["P900004", "2025-04-11", "C0004", "Tienda", "ACC-CAJA", "dos", 10490, 0],
        ["P900005", "2025-05-20", "C9999", "Web", "FIL-PETG-1K", 1, 18890, 0],
        ["P900006", "2025-07-02", "C0005", "Teléfono", "SRV-PIEZA", 1, 13640, 0],
        ["P900007", "2025-08-14", "C0006", "Marketplace", "ACC-ESPATULA", 1, 7340, 80],
    ]
    duplicadas = [list(fila) for fila in rng.sample(filas, 3)]
    filas.extend(errores + duplicadas)
    filas.sort(key=lambda fila: (fila[1], fila[0]))


def escribir(nombre, encabezado, filas):
    """Escribe un CSV en la carpeta de datos."""
    with (CARPETA / nombre).open("w", encoding="utf-8", newline="") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(encabezado)
        escritor.writerows(filas)


def main():
    """Genera los tres archivos de entrada del ETL con una semilla fija."""
    rng = random.Random(SEMILLA)
    CARPETA.mkdir(exist_ok=True)
    clientes = generar_clientes(rng)
    ventas = generar_ventas(rng, clientes)
    ensuciar(rng, ventas)
    escribir("productos.csv",
             ["sku", "nombre", "categoria", "precio_lista_clp", "costo_unitario_clp"],
             [p[:5] for p in PRODUCTOS])
    escribir("clientes.csv", ["cliente_id", "segmento", "region", "macrozona"], clientes)
    escribir("ventas_crudas.csv", ["pedido", "fecha", "cliente_id", "canal", "sku", "cantidad",
                                   "precio_unitario_clp", "descuento_pct"], ventas)
    print(f"{len(clientes)} clientes, {len(PRODUCTOS)} productos, {len(ventas)} líneas de venta")


if __name__ == "__main__":
    main()
