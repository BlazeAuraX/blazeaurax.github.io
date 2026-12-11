-- Modelo estrella: una tabla de hechos (línea de venta) y cuatro dimensiones.

CREATE TABLE IF NOT EXISTS dim_fecha (
    fecha_key   INTEGER PRIMARY KEY,          -- AAAAMMDD
    fecha       TEXT NOT NULL UNIQUE,
    anio        INTEGER NOT NULL,
    trimestre   INTEGER NOT NULL,
    mes         INTEGER NOT NULL,
    nombre_mes  TEXT NOT NULL,
    dia_semana  TEXT NOT NULL,
    es_fin_de_semana INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dim_producto (
    producto_key INTEGER PRIMARY KEY,
    sku          TEXT NOT NULL UNIQUE,
    nombre       TEXT NOT NULL,
    categoria    TEXT NOT NULL,
    precio_lista_clp   INTEGER NOT NULL,
    costo_unitario_clp INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dim_cliente (
    cliente_key INTEGER PRIMARY KEY,
    cliente_id  TEXT NOT NULL UNIQUE,
    segmento    TEXT NOT NULL,
    region      TEXT NOT NULL,
    macrozona   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dim_canal (
    canal_key INTEGER PRIMARY KEY,
    canal     TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS fact_ventas (
    pedido        TEXT NOT NULL,
    fecha_key     INTEGER NOT NULL REFERENCES dim_fecha (fecha_key),
    producto_key  INTEGER NOT NULL REFERENCES dim_producto (producto_key),
    cliente_key   INTEGER NOT NULL REFERENCES dim_cliente (cliente_key),
    canal_key     INTEGER NOT NULL REFERENCES dim_canal (canal_key),
    cantidad      INTEGER NOT NULL CHECK (cantidad > 0),
    venta_bruta_clp INTEGER NOT NULL,
    descuento_clp   INTEGER NOT NULL,
    venta_neta_clp  INTEGER NOT NULL,
    costo_clp       INTEGER NOT NULL,
    PRIMARY KEY (pedido, producto_key)
);

CREATE TABLE IF NOT EXISTS rechazados (
    linea  INTEGER PRIMARY KEY,
    pedido TEXT,
    sku    TEXT,
    motivo TEXT NOT NULL
);

-- Vistas de KPI. Todas son aditivas por canal, así el tablero puede sumar "Todos".
-- Un pedido tiene una sola fecha y un solo canal, por eso los pedidos se suman por mes y canal.

CREATE VIEW IF NOT EXISTS v_mensual AS
SELECT f.anio, f.mes, c.canal,
       SUM(v.venta_neta_clp) AS venta_neta_clp,
       SUM(v.costo_clp)      AS costo_clp,
       SUM(v.descuento_clp)  AS descuento_clp,
       SUM(v.cantidad)       AS unidades,
       COUNT(DISTINCT v.pedido) AS pedidos
FROM fact_ventas v
JOIN dim_fecha f ON f.fecha_key = v.fecha_key
JOIN dim_canal c ON c.canal_key = v.canal_key
GROUP BY f.anio, f.mes, c.canal;

CREATE VIEW IF NOT EXISTS v_categoria AS
SELECT f.anio, c.canal, p.categoria,
       SUM(v.venta_neta_clp) AS venta_neta_clp,
       SUM(v.costo_clp)      AS costo_clp
FROM fact_ventas v
JOIN dim_fecha f    ON f.fecha_key = v.fecha_key
JOIN dim_canal c    ON c.canal_key = v.canal_key
JOIN dim_producto p ON p.producto_key = v.producto_key
GROUP BY f.anio, c.canal, p.categoria;

CREATE VIEW IF NOT EXISTS v_macrozona AS
SELECT f.anio, c.canal, cl.macrozona,
       SUM(v.venta_neta_clp) AS venta_neta_clp,
       COUNT(DISTINCT v.pedido) AS pedidos
FROM fact_ventas v
JOIN dim_fecha f    ON f.fecha_key = v.fecha_key
JOIN dim_canal c    ON c.canal_key = v.canal_key
JOIN dim_cliente cl ON cl.cliente_key = v.cliente_key
GROUP BY f.anio, c.canal, cl.macrozona;

CREATE VIEW IF NOT EXISTS v_producto AS
SELECT f.anio, c.canal, p.sku, p.nombre, p.categoria,
       SUM(v.cantidad)       AS unidades,
       SUM(v.venta_neta_clp) AS venta_neta_clp,
       SUM(v.costo_clp)      AS costo_clp
FROM fact_ventas v
JOIN dim_fecha f    ON f.fecha_key = v.fecha_key
JOIN dim_canal c    ON c.canal_key = v.canal_key
JOIN dim_producto p ON p.producto_key = v.producto_key
GROUP BY f.anio, c.canal, p.sku, p.nombre, p.categoria;
