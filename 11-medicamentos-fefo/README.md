# Botiquín por lotes (FEFO)

Controla el stock de medicamentos de un policlínico por lote y fecha de vencimiento. Cada entrega sale primero del lote que **vence antes** (FEFO: *first expired, first out*) y nunca de un lote vencido. Si una entrega necesita varios lotes, queda registrado cuánto salió de cada uno, así un lote se puede rastrear hasta la entrega. Avisa los lotes que vencen en 60 días o menos y los medicamentos bajo su stock mínimo, y permite dar de baja los lotes vencidos.

Laravel 12 (API) + React 19 (interfaz) + SQLite.

## Ejecutar

Usa PHP 8.2 o superior con las extensiones de Laravel y `pdo_sqlite`, Composer 2 y Node.js 20 o superior. Desde esta carpeta abre dos consolas.

**API**

```powershell
cd backend
Copy-Item .env.example .env
composer install
if (!(Test-Path database/database.sqlite)) { New-Item -ItemType File database/database.sqlite }
php artisan key:generate
php artisan migrate --seed
php artisan serve --host=127.0.0.1 --port=8003
```

Ejecuta la copia del `.env` y `key:generate` al preparar el proyecto por primera vez. `--seed` carga los mismos datos de ejemplo que la demo ([`semilla.json`](backend/database/seeders/semilla.json)).

**Interfaz**

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Abre la URL que muestra Vite (por ejemplo http://localhost:5173). Las llamadas a `/api` se envían a Laravel en el puerto 8003.

1. Elige un medicamento con varios lotes. La tabla marca el lote que "sale primero".
2. Escribe una cantidad para entregar: la vista previa muestra de qué lotes saldrá. Entrégala y revisa el descuento en cada lote.
3. Intenta entregar más del stock vigente (409, sin cambios) y da de baja un lote vencido.

## Demo en el navegador

[`demo/index.html`](demo/index.html) es el frontend real compilado, con la API simulada en el navegador (`frontend/src/demo-api.js`), para publicarlo sin servidor. La simulación aplica las mismas reglas que la API y parte de los mismos datos de la semilla. Para regenerarla:

```powershell
cd frontend
npm install
npm run build:demo
```

## Base de datos

Migración en [`backend/database/migrations`](backend/database/migrations).

```mermaid
erDiagram
    medicamentos ||--o{ lotes : "se recibe en"
    medicamentos ||--o{ dispensaciones : "se entrega en"
    dispensaciones ||--|{ dispensacion_lote : "sale de"
    lotes ||--o{ dispensacion_lote : aporta
    lotes ||--o{ bajas : "se elimina en"
    medicamentos {
        INTEGER id PK
        VARCHAR codigo UK
        VARCHAR nombre
        VARCHAR presentacion
        INTEGER stock_minimo
    }
    lotes {
        INTEGER id PK
        INTEGER medicamento_id FK
        VARCHAR numero "único por medicamento"
        DATE vence
        INTEGER recibido
        INTEGER disponible "derivado, ver nota"
        TIMESTAMP recibido_en
    }
    dispensaciones {
        INTEGER id PK
        INTEGER medicamento_id FK
        INTEGER cantidad
        VARCHAR motivo
        TIMESTAMP creado_en
    }
    dispensacion_lote {
        INTEGER dispensacion_id PK,FK
        INTEGER lote_id PK,FK
        INTEGER cantidad
    }
    bajas {
        INTEGER id PK
        INTEGER lote_id FK
        INTEGER cantidad
        TIMESTAMP creado_en
    }
```

**Normalización: 3FN, con una desnormalización controlada.**
- `dispensacion_lote` resuelve la relación N:M entre entregas y lotes (clave primaria compuesta) y permite la trazabilidad.
- El número de lote es único por medicamento.
- `lotes.disponible` es un **dato derivado** (recibido menos lo entregado y dado de baja). Se guarda para elegir los lotes sin recalcular el historial. Para que no se descuadre:
  - la entrega completa (cabecera, detalle por lote y descuentos) ocurre en **una transacción**;
  - cada descuento es condicionado (`WHERE disponible >= cantidad`), así dos entregas simultáneas no dejan un lote en negativo;
  - las pruebas verifican que un rechazo (409) no deja cambios.
- Cada lote se recibe una sola vez, así que la **entrada** es el propio lote (`recibido` y `recibido_en`). El historial une entradas, salidas (entregas) y bajas, y se puede filtrar por tipo.
- El estado del lote (vigente, por vencer, vencido, agotado o dado de baja) y las alertas se calculan; no se guardan. Los lotes sin unidades se listan al final.

## Pruebas y estilo

```powershell
cd backend
composer install
composer test
composer lint
```

`composer test` ejecuta PHPUnit con SQLite en memoria (8 pruebas). Cubre el orden FEFO a través de varios lotes, que nunca sale un lote vencido, el rechazo sin efectos parciales, la recepción con sus validaciones, la baja solo de lotes vencidos, la trazabilidad, la alerta de stock mínimo y que el seeder carga los datos de la demo. `composer lint` revisa el estándar **PSR-12** con PHP_CodeSniffer. Las reglas y el controlador están documentados con PHPDoc.
