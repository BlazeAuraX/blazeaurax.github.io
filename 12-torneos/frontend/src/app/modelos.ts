/** Tipos de las respuestas de la API de torneos. */

export type EstadoTorneo = 'inscripcion' | 'en_curso' | 'finalizado';

export interface Torneo {
  id: number;
  nombre: string;
  disciplina: string;
  cupos: number;
  estado: EstadoTorneo;
  inscritos: number;
  campeon: string | null;
}

export interface Participante {
  id: number;
  nombre: string;
}

export interface Partido {
  id: number;
  ronda: number;
  posicion: number;
  local_id: number | null;
  visita_id: number | null;
  local: string | null;
  visita: string | null;
  puntos_local: number | null;
  puntos_visita: number | null;
  ganador_id: number | null;
  bye: boolean;
}

export interface Ronda {
  nombre: string;
  partidos: Partido[];
}

export interface DetalleTorneo extends Torneo {
  participantes: Participante[];
  rondas: Ronda[];
}
