import { Injectable } from '@angular/core';
import { DetalleTorneo, Participante, Partido, Torneo } from './modelos';

/**
 * Cliente de la API de torneos (Laravel). Usa fetch para que la demo publicada pueda
 * reemplazarlo por la API simulada.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  listar(): Promise<Torneo[]> {
    return this.llamar('/torneos');
  }

  detalle(id: number): Promise<DetalleTorneo> {
    return this.llamar(`/torneos/${id}`);
  }

  crear(datos: { nombre: string; disciplina: string; cupos: number }): Promise<Torneo> {
    return this.llamar('/torneos', datos);
  }

  inscribir(torneo: number, nombre: string): Promise<Participante> {
    return this.llamar(`/torneos/${torneo}/participantes`, { nombre });
  }

  iniciar(torneo: number): Promise<Torneo> {
    return this.llamar(`/torneos/${torneo}/iniciar`, {});
  }

  resultado(partido: number, puntosLocal: number, puntosVisita: number): Promise<Partido> {
    return this.llamar(`/partidos/${partido}/resultado`, { puntos_local: puntosLocal, puntos_visita: puntosVisita });
  }

  /**
   * GET sin cuerpo; POST con cuerpo. Traduce los errores de validación de Laravel (422)
   * y los demás errores a un solo mensaje.
   */
  private async llamar<T>(ruta: string, cuerpo?: object): Promise<T> {
    const opciones: RequestInit = { headers: { Accept: 'application/json' } };
    if (cuerpo !== undefined) {
      opciones.method = 'POST';
      opciones.body = JSON.stringify(cuerpo);
      opciones.headers = { ...opciones.headers, 'Content-Type': 'application/json' };
    }
    const respuesta = await fetch('/api' + ruta, opciones);
    const datos = await respuesta.json().catch(() => null);
    if (!respuesta.ok || datos === null) {
      const errores = datos?.errors as Record<string, string[]> | undefined;
      throw new Error((errores && Object.values(errores).flat().join(' ')) || datos?.message || 'No se pudo comunicar con la API.');
    }
    return datos as T;
  }
}
