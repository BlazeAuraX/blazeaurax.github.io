# Inventario de taller

Registra productos por SKU, anota entradas y salidas de unidades y consulta su historial. Una salida se aplica solo si hay stock suficiente. El stock y su movimiento se actualizan en una única transacción SQLite.

## Ejecutar

Usa PHP 8.2 o superior con las extensiones de Laravel y `pdo_sqlite`, Composer 2 y Node.js 20 o superior. Desde esta carpeta abre dos consolas.

**API**

```powershell
cd backend
Copy-Item .env.example .env
composer install
if (!(Test-Path database/database.sqlite)) { New-Item -ItemType File database/database.sqlite }
php artisan key:generate
php artisan migrate
php artisan serve --host=127.0.0.1 --port=8001
```

Ejecuta la copia del `.env` y `key:generate` al preparar el proyecto por primera vez.

**Interfaz**

```powershell
cd frontend
npm.cmd install
npm.cmd run dev -- --port 5174 --strictPort
```

Abre [el inventario](http://localhost:5174).

1. Agrega el SKU `PLA-NEGRO` con el nombre «Filamento PLA negro».
2. Registra una entrada de 10 unidades y una salida de 3. El stock queda en 7 y el historial muestra ambos movimientos.
3. Intenta retirar 8 unidades. Se informa que el stock es insuficiente y el saldo sigue en 7. Prueba también agregar de nuevo el mismo SKU.

## Demo en el navegador

[`demo/index.html`](demo/index.html) es el frontend real compilado, con la API simulada en el navegador (`frontend/src/demo-api.js`), para publicarlo sin servidor. Para regenerarlo:

```powershell
cd frontend
npm install
npm run build:demo
```

## Base de datos

Migración en [`backend/database/migrations`](backend/database/migrations).

```mermaid
erDiagram
    productos ||--o{ movimientos : registra
    productos {
        INTEGER id PK
        VARCHAR sku UK "máx. 24"
        VARCHAR nombre "máx. 80"
        INTEGER stock "derivado, ver nota"
    }
    movimientos {
        INTEGER id PK
        INTEGER producto_id FK
        VARCHAR tipo "entrada | salida"
        INTEGER cantidad
        TIMESTAMP creado_en
    }
```

**Normalización: 3FN, con una desnormalización controlada.**
- Cada tabla tiene una sola entidad. `movimientos` referencia a `productos` con clave foránea, y el SKU es único.
- `productos.stock` es un **dato derivado**: equivale a la suma de entradas menos la suma de salidas. Se guarda para leer el inventario sin recorrer todo el historial. Para que no se descuadre:
  - el stock y el movimiento se escriben en la **misma transacción**;
  - la salida usa un decremento condicionado (`WHERE stock >= cantidad`), así dos salidas simultáneas no lo dejan negativo;
  - las pruebas verifican que un rechazo (409) no deja cambios.
- `tipo` se valida en la API. En otro motor se reforzaría con un `CHECK` o un `ENUM`.

## Pruebas y estilo

```powershell
cd backend
composer install
composer test
composer lint
```

`composer test` ejecuta PHPUnit con SQLite en memoria. Cubre la normalización del SKU, el SKU repetido, el orden del listado, entradas y salidas con historial, el stock insuficiente sin efectos parciales, las validaciones y el 404. `composer lint` revisa el estándar **PSR-12** con PHP_CodeSniffer. El controlador está documentado con PHPDoc y el frontend Vue con JSDoc.
