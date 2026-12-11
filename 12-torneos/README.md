# Torneos de eliminación directa

Organiza torneos internos (ajedrez, taca-taca, pádel): inscripción con cupos, sorteo de llaves y registro de resultados. El ganador de cada partido avanza solo a su cupo en la ronda siguiente, hasta definir al campeón.

- **Siembra clásica:** el primer inscrito enfrenta al último y los mejores sembrados solo pueden cruzarse en las rondas finales.
- **Byes:** si los inscritos no son potencia de 2 (por ejemplo, 5), los primeros sembrados pasan directo a la segunda ronda.
- **Sin empates:** alguien debe avanzar (422).
- **Correcciones seguras:** un resultado se puede corregir mientras el partido siguiente no se juegue; después, la API responde 409.

Laravel 12 (API) + Angular 20 (interfaz, componentes standalone y signals) + SQLite.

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
php artisan serve --host=127.0.0.1 --port=8004
```

Ejecuta la copia del `.env` y `key:generate` al preparar el proyecto por primera vez. `--seed` carga los mismos datos de ejemplo que la demo ([`semilla.json`](backend/database/seeders/semilla.json)).

**Interfaz**

```powershell
cd frontend
npm.cmd install
npm.cmd start
```

Abre http://localhost:4200. Las llamadas a `/api` se envían a Laravel en el puerto 8004.

1. Abre "Pádel primavera" (inscripción abierta), inscribe una pareja y pulsa "Cerrar inscripción y sortear llaves". Con 6 inscritos, los 2 primeros pasan directo.
2. Registra resultados ronda por ronda hasta la final: aparece el campeón y el torneo queda finalizado.
3. Intenta un empate. En "Ajedrez interfaenas 2026", fíjate que los cuartos cuya semifinal ya se jugó no se pueden corregir.

## Demo en el navegador

[`demo/index.html`](demo/index.html) es el frontend real compilado, con la API simulada en el navegador (`frontend/src/demo-api.ts`, que se incluye solo en la configuración `demo` de `angular.json`), para publicarlo sin servidor. La simulación aplica las mismas reglas que la API y parte de los mismos datos de la semilla. Para regenerarla:

```powershell
cd frontend
npm install
npm run build:demo
```

## Base de datos

Migración en [`backend/database/migrations`](backend/database/migrations).

```mermaid
erDiagram
    torneos ||--o{ participantes : inscribe
    torneos ||--o{ partidos : "se juega en"
    participantes ||--o{ partidos : "local / visita"
    torneos {
        INTEGER id PK
        VARCHAR nombre UK
        VARCHAR disciplina
        INTEGER cupos "4, 8 o 16"
    }
    participantes {
        INTEGER id PK
        INTEGER torneo_id FK
        VARCHAR nombre "único por torneo"
    }
    partidos {
        INTEGER id PK
        INTEGER torneo_id FK
        INTEGER ronda
        INTEGER posicion "única por torneo y ronda"
        INTEGER local_id FK
        INTEGER visita_id FK
        INTEGER puntos_local
        INTEGER puntos_visita
    }
```

**Normalización: 3FN, con una desnormalización controlada.**
- El **estado del torneo** (inscripción, en curso, finalizado), el **ganador** de cada partido y el **campeón** no se guardan: se deducen de los partidos y sus puntos ([`app/Torneos/Llaves.php`](backend/app/Torneos/Llaves.php)).
- `(torneo_id, ronda, posicion)` es único: cada cupo del cuadro existe una sola vez.
- `local_id` y `visita_id` de la ronda 2 en adelante repiten al ganador del partido anterior. Se guardan para leer el cuadro con una consulta y se actualizan en la **misma transacción** que el resultado que los produce. Una corrección reemplaza al ganador en el cupo siguiente, y no se permite si ese partido ya se jugó.

## Pruebas y estilo

```powershell
cd backend
composer install
composer test
composer lint
```

`composer test` ejecuta PHPUnit con SQLite en memoria (10 pruebas). Cubre el tamaño del cuadro, el orden de siembra, los byes, el avance hasta el campeón, el rechazo de empates y de partidos incompletos, las correcciones, los cupos, los duplicados, el cierre de la inscripción y que el seeder carga torneos en los tres estados. `composer lint` revisa el estándar **PSR-12** con PHP_CodeSniffer. Las reglas y el controlador están documentados con PHPDoc.
