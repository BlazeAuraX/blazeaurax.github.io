"""Genera las imágenes de boletas de ejemplo de la demo (datos ficticios).

Arma cada documento en HTML con letra monoespaciada, como una impresora térmica, y lo
captura con Microsoft Edge en modo headless.

Uso:  python 13-lector-boletas/herramientas/generar_muestras.py
"""

import shutil
import subprocess
import tempfile
import time
from pathlib import Path

SALIDA = Path(__file__).resolve().parent.parent / "demo" / "muestras"
ANCHO = 40  # caracteres por línea, como un rollo de 80 mm
AVISO = "DOCUMENTO DE EJEMPLO - SIN VALIDEZ"

EDGE = next(
    (
        p
        for p in (
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            shutil.which("msedge") or "",
        )
        if p and Path(p).exists()
    ),
    None,
)


def miles(valor: int) -> str:
    """Formatea un monto con punto de miles: 18630 -> 18.630."""
    return f"{valor:,}".replace(",", ".")


def fila(izquierda: str, derecha: str) -> str:
    """Une un texto y un monto alineado a la derecha."""
    espacio = max(1, ANCHO - len(izquierda) - len(derecha))
    return izquierda + " " * espacio + derecha


def documento(encabezado, items, totales, pie=AVISO):
    """Devuelve las líneas de un documento con sus productos y totales."""
    raya = "-" * ANCHO
    lineas = [*encabezado, raya, fila("CANT DESCRIPCION", "TOTAL")]
    lineas += [fila(f"{c:<4} {d}", miles(m)) for c, d, m in items]
    lineas += [raya, *[fila(t, v) for t, v in totales], raya, pie.center(ANCHO)]
    return lineas


MUESTRAS = {
    # Boleta correcta: los productos suman el total y neto + IVA cuadra.
    "boleta-ferreteria": documento(
        [
            "FERRETERIA LOS AROMOS SPA".center(ANCHO),
            "R.U.T.: 76.543.210-3".center(ANCHO),
            "Av. Ejemplo 1234, Santiago".center(ANCHO),
            "BOLETA ELECTRONICA".center(ANCHO),
            "N° 004521".center(ANCHO),
            "Fecha: 05/12/2026  14:32",
        ],
        [(2, "TORNILLO CABEZA PLANA", 1980), (1, "MARTILLO CARPINTERO", 12990),
         (3, "LIJA AL AGUA N 120", 2370), (1, "CINTA AISLANTE NEGRA", 1290)],
        [("NETO", "15.655"), ("IVA 19%", "2.975"), ("TOTAL", "$ 18.630")],
    ),
    # Factura correcta: los productos suman el neto; da derecho a crédito fiscal.
    "factura-oficina": documento(
        [
            "DISTRIBUIDORA PACIFICO SUR LTDA".center(ANCHO),
            "RUT 77.218.904-4".center(ANCHO),
            "Giro: venta de articulos de oficina".center(ANCHO),
            "FACTURA ELECTRONICA".center(ANCHO),
            "FOLIO 18342".center(ANCHO),
            "Fecha emision: 28-11-2026",
            "Cliente: Empresa de Ejemplo SpA",
        ],
        [(10, "RESMA CARTA 75G", 42900), (5, "TONER NEGRO", 89500),
         (20, "ARCHIVADOR LOMO ANCHO", 35800)],
        [("NETO", "168.200"), ("IVA 19%", "31.958"), ("TOTAL", "$ 200.158")],
    ),
    # Boleta con error: los productos suman $10.200 pero el total dice $11.200.
    "boleta-cafeteria": documento(
        [
            "CAFETERIA BUEN GRANO".center(ANCHO),
            "RUT 76.889.120-6".center(ANCHO),
            "BOLETA ELECTRONICA N° 000187".center(ANCHO),
            "Fecha: 10/12/2026  09:15",
        ],
        [(2, "CAPUCHINO GRANDE", 5800), (1, "MEDIALUNA", 1500), (1, "JUGO NATURAL", 2900)],
        [("TOTAL", "$ 11.200")],
    ),
}

PLANTILLA = """<!doctype html><meta charset="utf-8"><style>
html,body{{margin:0;background:#fff}}
pre{{margin:0;padding:28px 26px;color:#111;white-space:pre;
font:17px/1.55 Consolas,"Courier New",monospace}}
</style><pre>{texto}</pre>"""


def main() -> None:
    """Escribe un PNG por documento en demo/muestras."""
    if EDGE is None:
        raise SystemExit("No se encontró Microsoft Edge para capturar las imágenes.")
    SALIDA.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        for nombre, lineas in MUESTRAS.items():
            html = Path(tmp) / f"{nombre}.html"
            texto = "\n".join(lineas).replace("&", "&amp;").replace("<", "&lt;")
            html.write_text(PLANTILLA.format(texto=texto), encoding="utf-8")
            alto = 56 + int(len(lineas) * 17 * 1.55) + 4
            subprocess.run(
                [EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                 f"--user-data-dir={tmp}/perfil-{nombre}",
                 f"--window-size={ANCHO * 10 + 60},{alto}", "--force-device-scale-factor=2",
                 f"--screenshot={SALIDA / (nombre + '.png')}", html.as_uri()],
                check=True, capture_output=True, timeout=60,
            )
            for _ in range(50):  # Edge puede terminar de escribir un instante después
                if (SALIDA / (nombre + ".png")).exists():
                    break
                time.sleep(0.1)
            if not (SALIDA / (nombre + ".png")).exists():
                raise SystemExit(f"Edge no generó {nombre}.png")
            print("Generada", nombre)


if __name__ == "__main__":
    main()
