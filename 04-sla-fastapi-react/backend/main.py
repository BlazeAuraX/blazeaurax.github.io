"""API de seguimiento de SLA: crea, lista y cierra solicitudes con su estado de plazo."""

import os
import sqlite3
from contextlib import asynccontextmanager, closing
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, StringConstraints

from dominio import ahora_utc, clasificar, indicar_plazo

Prioridad = Literal["alta", "media", "baja"]
Estado = Literal["en_plazo", "vencido", "cerrado_a_tiempo", "cerrado_tarde"]


class Solicitud(BaseModel):
    """Datos para crear una solicitud. FastAPI responde 422 si no cumplen las reglas."""

    titulo: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=100)]
    prioridad: Prioridad


def conectar():
    """Abre la base SQLite (ruta en la variable SLA_DB o sla.sqlite junto al código)."""
    ruta = os.environ.get("SLA_DB", Path(__file__).with_name("sla.sqlite"))
    conexion = sqlite3.connect(ruta, timeout=5)
    conexion.row_factory = sqlite3.Row
    return conexion


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Crea la tabla al iniciar la aplicación si todavía no existe."""
    with closing(conectar()) as db, db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS solicitudes (
                id INTEGER PRIMARY KEY,
                titulo TEXT NOT NULL,
                prioridad TEXT NOT NULL CHECK(prioridad IN ('alta', 'media', 'baja')),
                creado_en TEXT NOT NULL,
                vence_en TEXT NOT NULL,
                cerrado_en TEXT
            )
        """)
    yield


app = FastAPI(title="Seguimiento de SLA", lifespan=lifespan)


@app.post("/api/solicitudes", status_code=201)
def crear(solicitud: Solicitud):
    """Registra una solicitud y calcula su vencimiento según la prioridad."""
    ahora = ahora_utc()
    with closing(conectar()) as db, db:
        fila = db.execute(
            "INSERT INTO solicitudes (titulo, prioridad, creado_en, vence_en)"
            " VALUES (?, ?, ?, ?) RETURNING *",
            (solicitud.titulo, solicitud.prioridad, ahora.isoformat(),
             indicar_plazo(solicitud.prioridad, ahora)),
        ).fetchone()
    return clasificar(dict(fila), ahora)


@app.get("/api/solicitudes")
def listar(estado: Estado | None = None):
    """Lista las solicitudes (opcionalmente filtradas por estado) con indicadores globales.

    Los indicadores consideran todas las solicitudes, no solo las del filtro.
    """
    ahora = ahora_utc()
    with closing(conectar()) as db:
        filas = db.execute("SELECT * FROM solicitudes ORDER BY id DESC").fetchall()
    datos = [clasificar(dict(fila), ahora) for fila in filas]
    return {
        "indicadores": {
            "total": len(datos),
            "vencidas": sum(fila["estado"] == "vencido" for fila in datos),
            "cerradas_a_tiempo": sum(fila["estado"] == "cerrado_a_tiempo" for fila in datos),
        },
        "datos": [fila for fila in datos if estado is None or fila["estado"] == estado],
    }


@app.patch("/api/solicitudes/{solicitud_id}/cerrar")
def cerrar(solicitud_id: int):
    """Cierra una solicitud. Es idempotente: un segundo cierre conserva la fecha original."""
    ahora = ahora_utc()
    with closing(conectar()) as db, db:
        # COALESCE hace que un segundo cierre conserve la fecha original.
        fila = db.execute(
            "UPDATE solicitudes SET cerrado_en = COALESCE(cerrado_en, ?) WHERE id = ? RETURNING *",
            (ahora.isoformat(), solicitud_id),
        ).fetchone()
        if fila is None:
            raise HTTPException(404, "Solicitud no encontrada")
    return clasificar(dict(fila), ahora)
