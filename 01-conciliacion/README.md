# Conciliación bancaria en Python y SQL

Cruza la cartola del banco con el registro contable, separa las diferencias y deja trazabilidad de cada fila rechazada. El resultado queda en SQLite y en CSV, listo para Excel o Power BI.

## Ejecutar

Con Python 3.10 o superior, desde la carpeta raíz del portafolio. No requiere paquetes externos.

```powershell
python 01-conciliacion/conciliar.py
```

La demo muestra cuatro coincidencias, una diferencia de monto, un movimiento solo en banco, uno solo en contabilidad y dos filas rechazadas. Revisa en `01-conciliacion/salida/`:

| Archivo | Contenido |
| --- | --- |
| `detalle.csv` | Una fila por referencia con fechas, montos, diferencia y estado. |
| `resumen.csv` | Movimientos y diferencia absoluta por estado. |
| `rechazados.csv` | Filas descartadas con su línea y motivo. |
| `conciliacion.sqlite` | Tablas y vistas usadas para el cruce. |

Para probar otros archivos usa `--banco ruta.csv --contabilidad ruta.csv --salida carpeta`. Ambos archivos deben tener el encabezado `referencia,fecha,monto_clp` y fechas `AAAA-MM-DD`. Cada corrida reemplaza la anterior en esa carpeta de salida.

## Reglas

- La referencia se normaliza (espacios y mayúsculas). Hay un movimiento por referencia y origen.
- Si la referencia y el monto coinciden, el movimiento queda conciliado aunque la fecha difiera.
- Ante duplicados se conserva la primera fila válida; las demás van a rechazos.
- Los montos son enteros en CLP, positivos o negativos.
- La diferencia absoluta se calcula solo cuando el movimiento existe en ambos orígenes.

El cruce se hace en SQL (`modelo.sql`) con un `LEFT JOIN` desde el universo de referencias, así aparecen los movimientos que faltan en cualquiera de los dos lados.

## Demo en el navegador

[`demo/index.html`](demo/index.html) replica estas reglas en JavaScript para probarlas sin instalar nada. Sirve para mostrar el comportamiento; el código de referencia es el de esta carpeta.

## Base de datos

Esquema en [`modelo.sql`](modelo.sql). El cruce se hace con vistas, así el resultado siempre se calcula desde los datos y nunca queda desactualizado.

```mermaid
erDiagram
    movimientos {
        TEXT origen PK "banco | contabilidad"
        TEXT referencia PK
        TEXT fecha
        INTEGER monto_clp
    }
    rechazados {
        TEXT origen PK
        INTEGER linea PK
        TEXT referencia
        TEXT motivo
    }
```

**Normalización: tercera forma normal (3FN).**
- En `movimientos`, la clave es `(origen, referencia)` y la fecha y el monto dependen de la clave completa. No hay dependencias transitivas.
- `origen` tiene solo dos valores fijos, controlados con `CHECK`. Una tabla catálogo agregaría un cruce sin aportar atributos.
- El estado de conciliación y la diferencia no se guardan: los calculan las vistas `conciliacion` y `resumen`. Así no hay datos derivados que mantener.

## Pruebas y estilo

```powershell
python -m unittest -v
```

Las pruebas cubren la validación de cada tipo de error, los cuatro estados de conciliación y que reprocesar los mismos archivos no duplique datos. El estilo sigue PEP 8 y PEP 257 (docstrings), revisado con `ruff check .` desde la raíz.
