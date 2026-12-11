# API de mesa de ayuda en Node.js

API REST para gestionar tickets de soporte, con reglas de transición de estado, filtros, paginación y métricas. Usa solo módulos nativos de Node.js, incluido SQLite.

## Ejecutar

Con Node.js 24 o superior, desde la carpeta raíz del portafolio:

```powershell
node 02-api-tickets/server.mjs
```

En otra consola de PowerShell:

```powershell
$base = 'http://127.0.0.1:3000'
$cuerpo = @{ titulo = 'Revisar impresora de despacho'; prioridad = 'alta' } | ConvertTo-Json
$ticket = Invoke-RestMethod "$base/tickets" -Method Post -ContentType application/json -Body $cuerpo
$ruta = "$base/tickets/$($ticket.id)"
Invoke-RestMethod $ruta -Method Patch -ContentType application/json -Body '{"estado":"en_progreso"}'
Invoke-RestMethod $ruta -Method Patch -ContentType application/json -Body '{"estado":"resuelto"}'
Invoke-RestMethod "$base/tickets?estado=resuelto&prioridad=alta"
Invoke-RestMethod "$base/metricas" | ConvertTo-Json
```

## Endpoints

| Método | Ruta | Resultado |
| --- | --- | --- |
| POST | `/tickets` | Crea un ticket abierto y devuelve su identificador. |
| GET | `/tickets` | Lista tickets con filtros `estado`, `prioridad` y paginación `limite`, `desde`. |
| GET | `/tickets/{id}` | Consulta un ticket. |
| PATCH | `/tickets/{id}` | Cambia el estado. Devuelve 409 si el flujo no permite la transición. |
| GET | `/metricas` | Devuelve el total y el conteo por estado. |

## Reglas

- Flujo permitido: abierto → en progreso; en progreso → abierto o resuelto; resuelto → abierto.
- El cambio de estado verifica el estado anterior en el mismo `UPDATE`, así dos solicitudes simultáneas no se pisan.
- Valida el tipo de contenido, el tamaño del cuerpo (8 KB), el título (3 a 100 caracteres) y la prioridad.
- La base `tickets.sqlite` se crea automáticamente. Puedes cambiar su ruta con `TICKETS_DB` y el puerto con `PORT`.
- La API escucha solo en la interfaz local y la demo no usa credenciales.

## Demo en el navegador

[`demo/index.html`](demo/index.html) replica estas reglas en JavaScript para probarlas sin instalar nada. Sirve para mostrar el comportamiento; el código de referencia es el de esta carpeta.

## Base de datos

Una sola tabla en SQLite, creada por `server.mjs` al iniciar.

```mermaid
erDiagram
    tickets {
        INTEGER id PK
        TEXT titulo "3 a 100 caracteres"
        TEXT prioridad "baja | media | alta"
        TEXT estado "abierto | en_progreso | resuelto"
        TEXT creado_en
        TEXT actualizado_en
    }
```

**Normalización: tercera forma normal (3FN).**
- Todos los atributos dependen solo de `id` y no hay grupos repetidos.
- Estado y prioridad tienen dominios cortos y fijos, controlados con `CHECK` en la base. Las reglas no dependen solo del código.
- **Concurrencia:** el cambio de estado incluye el estado anterior en el `WHERE`. Si otra solicitud lo cambió primero, no se actualiza nada y la API responde 409.

## Pruebas y estilo

```powershell
node --test
```

Las pruebas levantan la API en un puerto libre con una base temporal. Cubren la creación y las validaciones (400 y 415), el flujo de estados (incluido el 409), las rutas o métodos inválidos (404 y 405), los filtros, la paginación y las métricas. El código está documentado con JSDoc y revisado con ESLint (`npx eslint .` desde la raíz).
