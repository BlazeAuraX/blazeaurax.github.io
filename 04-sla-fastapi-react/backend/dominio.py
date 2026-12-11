"""Reglas de negocio del SLA, separadas de la API para poder probarlas solas."""

from datetime import UTC, datetime, timedelta

HORAS_POR_PRIORIDAD = {"alta": 8, "media": 24, "baja": 48}


def indicar_plazo(prioridad: str, creacion: datetime) -> str:
    """Devuelve el vencimiento (ISO 8601) según las horas de la prioridad."""
    return (creacion + timedelta(hours=HORAS_POR_PRIORIDAD[prioridad])).isoformat()


def clasificar(ticket: dict, ahora: datetime) -> dict:
    """Agrega el estado de SLA a una solicitud.

    Una solicitud abierta está ``vencido`` si ``ahora`` superó el vencimiento; si no,
    ``en_plazo``. Una cerrada se evalúa con su fecha de cierre: ``cerrado_tarde`` o
    ``cerrado_a_tiempo``. Devuelve una copia; no modifica el diccionario recibido.
    """
    vencimiento = datetime.fromisoformat(ticket["vence_en"])
    fin = datetime.fromisoformat(ticket["cerrado_en"]) if ticket["cerrado_en"] else ahora
    vencido = fin > vencimiento
    if ticket["cerrado_en"]:
        estado = "cerrado_tarde" if vencido else "cerrado_a_tiempo"
    else:
        estado = "vencido" if vencido else "en_plazo"
    return {**ticket, "estado": estado}


def ahora_utc() -> datetime:
    """Devuelve la hora actual en UTC (se aísla para poder simularla en pruebas)."""
    return datetime.now(UTC)
