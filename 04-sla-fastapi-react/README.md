# Seguimiento de solicitudes y SLA

Registra solicitudes de un equipo de soporte. El plazo es de 8, 24 o 48 horas corridas según la prioridad. La aplicación registra si el cierre ocurrió dentro del plazo. Los indicadores muestran el total aunque la lista esté filtrada.

## Ejecutar

Usa Python 3.12 y Node.js 20 o superior. Desde esta carpeta abre dos consolas.

**API**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --port 8000
```

**Interfaz**

```powershell
cd frontend
npm.cmd install
npm.cmd run dev -- --port 5173 --strictPort
```

Abre [el tablero](http://localhost:5173) o [la documentación interactiva](http://127.0.0.1:8000/docs).

1. Crea «Actualizar reporte de asistencia» con prioridad alta. Debe aparecer en plazo y con vencimiento ocho horas después.
2. Cierra la solicitud, filtra por «Cerrada a tiempo» y confirma que el indicador aumenta.
3. En la documentación interactiva, llama dos veces a `PATCH /api/solicitudes/{solicitud_id}/cerrar` y compara el campo `cerrado_en`. La fecha original se conserva.

El backend crea `backend/sla.sqlite` en el primer arranque. Guarda los horarios en UTC y la interfaz los muestra en la zona horaria del navegador. Cada lectura de la lista vuelve a calcular el estado de las solicitudes abiertas.

## Demo en el navegador

[`demo/index.html`](demo/index.html) es el frontend real compilado, con la API simulada en el navegador (`frontend/src/demo-api.js`), para publicarlo sin servidor. Para regenerarlo:

```powershell
cd frontend
npm install
npm run build:demo
```

## Base de datos

```mermaid
erDiagram
    solicitudes {
        INTEGER id PK
        TEXT titulo
        TEXT prioridad "alta | media | baja"
        TEXT creado_en "UTC, ISO 8601"
        TEXT vence_en "UTC, ISO 8601"
        TEXT cerrado_en "NULL si está abierta"
    }
```

**Normalización: 3FN, con una decisión explícita.**
- `vence_en` se podría calcular desde `prioridad` y `creado_en`, pero se guarda a propósito. El plazo queda fijo al crear la solicitud, así que un cambio futuro en la regla (por ejemplo, alta = 4 h) no reescribe el historial.
- El estado de SLA (en plazo, vencida, cerrada a tiempo o tarde) **no** se guarda, porque depende de la hora actual. Lo calcula `dominio.clasificar` en cada consulta y así nunca queda obsoleto.
- Las fechas se guardan en UTC para comparar sin errores por horario de verano.

## Pruebas y estilo

```powershell
cd backend
pip install -r requirements-dev.txt
python -m unittest -v
```

Las reglas de plazo se prueban sin servidor, incluido el caso límite: justo al vencer, la solicitud sigue en plazo. La API se prueba con `TestClient`: crear, cerrar dos veces sin cambiar la fecha original, filtros y validaciones 422 y 404. El código Python sigue PEP 8 y PEP 257; el frontend tiene JSDoc y pasa ESLint.
