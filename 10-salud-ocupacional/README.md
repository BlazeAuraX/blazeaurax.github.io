# Salud ocupacional: vigencia de exámenes

Controla los exámenes ocupacionales de trabajadores de empresas contratistas. Cada trabajador está expuesto a uno o más protocolos (ruido, sílice, altura, conducción) y cada protocolo tiene su vigencia en meses. La app calcula qué exámenes están vigentes, por vencer (30 días o menos) o vencidos, y si el trabajador está **habilitado** para entrar a faena: lo está solo si todos sus protocolos están vigentes y ninguno resultó "no apto".

Laravel 12 (API) + Vue 3 (interfaz) + SQLite.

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
php artisan serve --host=127.0.0.1 --port=8002
```

Ejecuta la copia del `.env` y `key:generate` al preparar el proyecto por primera vez. `--seed` carga los mismos datos de ejemplo que la demo ([`semilla.json`](backend/database/seeders/semilla.json)).

**Interfaz**

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Abre la URL que muestra Vite (por ejemplo http://localhost:5173). Las llamadas a `/api` se envían a Laravel en el puerto 8002.

1. Filtra por empresa o por "No habilitados" y elige a una trabajadora con un examen vencido.
2. Registra un examen de ese protocolo con fecha de hoy y resultado "apto": su estado pasa a habilitada.
3. Intenta registrar un examen con fecha futura o de un protocolo al que no está expuesta: la API lo rechaza (422).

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
    empresas ||--o{ trabajadores : contrata
    trabajadores ||--o{ exposiciones : "está expuesto"
    protocolos ||--o{ exposiciones : aplica
    exposiciones ||--o{ examenes : "se controla con"
    empresas {
        INTEGER id PK
        VARCHAR rut UK
        VARCHAR nombre
    }
    trabajadores {
        INTEGER id PK
        VARCHAR rut UK
        VARCHAR nombre
        VARCHAR cargo
        INTEGER empresa_id FK
    }
    protocolos {
        INTEGER id PK
        VARCHAR codigo UK
        VARCHAR nombre
        INTEGER vigencia_meses
    }
    exposiciones {
        INTEGER trabajador_id PK,FK
        INTEGER protocolo_id PK,FK
    }
    examenes {
        INTEGER id PK
        INTEGER trabajador_id FK
        INTEGER protocolo_id FK
        DATE fecha
        VARCHAR resultado "apto | apto_con_observaciones | no_apto"
    }
```

**Normalización: 3FN.**
- `exposiciones` resuelve la relación N:M entre trabajadores y protocolos con una clave primaria compuesta.
- `examenes` referencia a `exposiciones` con una **llave foránea compuesta**: la base de datos impide registrar un examen de un protocolo al que el trabajador no está expuesto.
- El vencimiento, el estado y la habilitación **no se guardan**: se calculan con la fecha del examen y la vigencia del protocolo ([`app/Salud/Vigencia.php`](backend/app/Salud/Vigencia.php)). Si cambia la vigencia de un protocolo, el cambio se refleja de inmediato en todos los trabajadores.
- El vencimiento suma meses sin desbordar el fin de mes (un examen del 31 de enero con vigencia de 1 mes vence el 28 o 29 de febrero).

## Pruebas y estilo

```powershell
cd backend
composer install
composer test
composer lint
```

`composer test` ejecuta PHPUnit con SQLite en memoria (13 pruebas). Cubre los estados de vigencia con fecha fija, que "no apto" prevalece, el fin de mes, la habilitación, el filtro por empresa, el historial, el registro que rehabilita, los rechazos (422) y que el seeder carga los datos de la demo. `composer lint` revisa el estándar **PSR-12** con PHP_CodeSniffer. Las reglas y el controlador están documentados con PHPDoc.
