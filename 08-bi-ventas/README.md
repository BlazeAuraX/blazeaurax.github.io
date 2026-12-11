# Tablero de ventas con modelo estrella

Flujo completo de BI para una tienda ficticia de impresión 3D: datos crudos con errores, ETL con validación, modelo estrella en SQLite, vistas de KPI en SQL y un tablero web interactivo.

![Tablero de ventas](../docs/capturas/tablero-bi.png)

```
datos/ventas_crudas.csv ─┐
datos/productos.csv  ────┼─► etl.py ─► salida/ventas.sqlite (modelo estrella + vistas)
datos/clientes.csv  ─────┘        ├─► salida/*.csv          (para Power BI o Excel)
                                  ├─► salida/rechazados.csv (filas descartadas y motivo)
                                  └─► dashboard/datos.js    (agregados para el tablero)
```

## Ejecutar

Con Python 3.10 o superior, desde esta carpeta. No requiere paquetes externos.

```powershell
python etl.py
```

Luego abre `dashboard/index.html` en el navegador. Los datos ya vienen generados. Para recrearlos usa `python generar_datos.py`. La semilla es fija, así que el resultado es siempre el mismo.

Resultado esperado: 5.342 líneas cargadas y 10 rechazadas. La venta neta de 2025 es $96.825.754 CLP, un 24,6% más que en 2024.

## Modelo de datos

| Tabla | Grano o contenido |
| --- | --- |
| `fact_ventas` | Una fila por producto vendido en cada pedido: cantidad, venta bruta, descuento, venta neta y costo. |
| `dim_fecha` | Calendario completo con año, trimestre, mes, día de la semana y fin de semana. |
| `dim_producto` | SKU, nombre, categoría, precio de lista y costo unitario. |
| `dim_cliente` | Segmento (persona o empresa), región y macrozona. |
| `dim_canal` | Web, Tienda y Marketplace. |

Las vistas `v_mensual`, `v_categoria`, `v_macrozona` y `v_producto` calculan los KPI. Son aditivas por canal, así el tablero puede sumar «Todos». Cada pedido tiene una sola fecha y un solo canal, por eso los pedidos se pueden sumar por mes y por canal sin contar dos veces.

```mermaid
erDiagram
    dim_fecha ||--o{ fact_ventas : fecha_key
    dim_producto ||--o{ fact_ventas : producto_key
    dim_cliente ||--o{ fact_ventas : cliente_key
    dim_canal ||--o{ fact_ventas : canal_key
    fact_ventas {
        TEXT pedido PK "dimensión degenerada"
        INTEGER producto_key PK, FK
        INTEGER fecha_key FK
        INTEGER cliente_key FK
        INTEGER canal_key FK
        INTEGER cantidad
        INTEGER venta_bruta_clp
        INTEGER descuento_clp
        INTEGER venta_neta_clp
        INTEGER costo_clp
    }
    dim_cliente {
        INTEGER cliente_key PK
        TEXT cliente_id UK
        TEXT segmento
        TEXT region
        TEXT macrozona
    }
```

### Normalización: por qué un modelo estrella no está en 3FN

Un modelo para análisis se diseña distinto de uno transaccional. Aquí la desnormalización es **intencional**:

| Decisión | Qué regla rompe | Por qué se hace |
| --- | --- | --- |
| `dim_cliente` guarda `region` y `macrozona` | 3FN: la macrozona depende de la región, no del cliente | Power BI filtra con un solo cruce. Normalizarlo (modelo copo de nieve) agrega uniones y hace más lentos los filtros |
| `dim_fecha` guarda año, mes, trimestre y día de la semana | Son derivables de la fecha | Permite agrupar y filtrar por tiempo sin calcular en cada consulta, y es la base de la inteligencia de tiempo en DAX |
| `fact_ventas` guarda `venta_neta_clp` | Es bruta menos descuento | Los KPI se vuelven sumas simples y aditivas, sin repetir la fórmula en cada vista o medida |
| `pedido` vive en la tabla de hechos | No tiene su propia dimensión | Es una dimensión degenerada: no tiene más atributos que el número |

Lo que **sí** se respeta: claves sustitutas en cada dimensión con su clave de negocio única (`sku`, `cliente_id`), claves foráneas desde los hechos, un grano definido (una línea por pedido y producto) y medidas aditivas. Los datos de origen se validan antes de cargarse y los rechazos quedan en `rechazados`.

## Reglas del ETL

- Normaliza el canal (`WEB ` → `Web`) y el SKU (`fil-pla-neg` → `FIL-PLA-NEG`).
- Rechaza fechas inválidas, SKU o clientes que no están en los maestros, cantidades fuera de 1 a 100, descuentos sobre 50% y líneas duplicadas del mismo pedido y SKU.
- Calcula el costo con el costo unitario del maestro de productos.

## KPI del tablero

| Indicador | Cálculo |
| --- | --- |
| Venta neta | Venta bruta menos descuentos, sin IVA. |
| Margen bruto | (Venta neta − costo) / venta neta. |
| Ticket promedio | Venta neta / pedidos distintos. |
| Descuento | Descuentos / venta bruta. |
| Variación | Contra el mismo período del año anterior; en puntos porcentuales (pp) para los porcentajes. |

El tablero filtra por año y canal. Incluye la tendencia mensual contra el año anterior, la venta por categoría y por macrozona, la mezcla de canales y los 10 productos con más venta.

## Usarlo en Power BI

Importa los CSV de `salida/` y relaciona `fact_ventas` con cada dimensión por su columna `*_key`. Marca `dim_fecha` como tabla de fechas. Medidas de ejemplo:

```DAX
Venta neta = SUM ( fact_ventas[venta_neta_clp] )
Margen bruto % = DIVIDE ( [Venta neta] - SUM ( fact_ventas[costo_clp] ), [Venta neta] )
Pedidos = DISTINCTCOUNT ( fact_ventas[pedido] )
Ticket promedio = DIVIDE ( [Venta neta], [Pedidos] )
Venta año anterior = CALCULATE ( [Venta neta], SAMEPERIODLASTYEAR ( dim_fecha[fecha] ) )
Variación anual % = DIVIDE ( [Venta neta] - [Venta año anterior], [Venta año anterior] )
```

## Supuestos

Los datos son ficticios. El costo unitario es fijo en los dos años y los precios suben 5% en 2025, por eso el margen mejora. Junio y noviembre tienen más descuentos (CyberDay y Black Friday).

## Pruebas y estilo

```powershell
python -m unittest -v
```

Las pruebas cubren la normalización de canal y SKU, el cálculo de montos, cada motivo de rechazo, los duplicados y el encabezado. También verifican que las vistas cuadren con los hechos y que no queden claves foráneas huérfanas. La generación de datos es reproducible: la misma semilla produce siempre los mismos archivos. El código sigue PEP 8 y PEP 257, revisado con `ruff check .` desde la raíz.
