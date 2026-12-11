CREATE TABLE IF NOT EXISTS movimientos (
    origen TEXT NOT NULL CHECK (origen IN ('banco', 'contabilidad')),
    referencia TEXT NOT NULL,
    fecha TEXT NOT NULL,
    monto_clp INTEGER NOT NULL,
    PRIMARY KEY (origen, referencia)
);

CREATE TABLE IF NOT EXISTS rechazados (
    origen TEXT NOT NULL,
    linea INTEGER NOT NULL,
    referencia TEXT NOT NULL,
    motivo TEXT NOT NULL,
    PRIMARY KEY (origen, linea)
);

CREATE VIEW IF NOT EXISTS conciliacion AS
WITH referencias AS (
    SELECT DISTINCT referencia FROM movimientos
)
SELECT r.referencia,
       b.fecha AS fecha_banco,
       c.fecha AS fecha_contable,
       b.monto_clp AS monto_banco_clp,
       c.monto_clp AS monto_contable_clp,
       CASE WHEN b.referencia IS NOT NULL AND c.referencia IS NOT NULL
            THEN b.monto_clp - c.monto_clp END AS diferencia_clp,
       CASE WHEN b.referencia IS NULL THEN 'SOLO_CONTABILIDAD'
            WHEN c.referencia IS NULL THEN 'SOLO_BANCO'
            WHEN b.monto_clp <> c.monto_clp THEN 'DIFERENCIA_MONTO'
            ELSE 'CONCILIADO' END AS estado
FROM referencias r
LEFT JOIN movimientos b ON b.origen = 'banco' AND b.referencia = r.referencia
LEFT JOIN movimientos c ON c.origen = 'contabilidad' AND c.referencia = r.referencia;

CREATE VIEW IF NOT EXISTS resumen AS
SELECT estado, COUNT(*) AS movimientos,
       SUM(ABS(diferencia_clp)) AS diferencia_absoluta_clp
FROM conciliacion
GROUP BY estado;
