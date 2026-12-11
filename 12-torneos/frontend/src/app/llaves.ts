import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Partido, Ronda } from './modelos';

/** Evento que emite el cuadro al guardar un resultado. */
export interface ResultadoPartido {
  partido: number;
  local: number;
  visita: number;
}

/**
 * Cuadro de eliminación directa: una columna por ronda y una tarjeta por partido.
 * Permite cargar el marcador de los partidos que ya tienen a sus dos participantes.
 */
@Component({
  selector: 'app-llaves',
  imports: [FormsModule],
  template: `
    <div class="cuadro" [style.--rondas]="rondas().length">
      @for (ronda of rondas(); track ronda.nombre) {
        <section class="ronda">
          <h3>{{ ronda.nombre }}</h3>
          <div class="partidos">
            @for (p of ronda.partidos; track p.id) {
              <article class="partido" [class.decidido]="p.ganador_id !== null">
                <div class="lado" [class.gana]="p.ganador_id !== null && p.ganador_id === p.local_id">
                  <span>{{ p.local ?? 'Por definir' }}</span>
                  @if (editable(p)) {
                    <input type="number" min="0" max="999" [ngModel]="marcador[p.id + 'l'] ?? p.puntos_local" (ngModelChange)="marcador[p.id + 'l'] = $event"
                      [attr.aria-label]="'Puntos de ' + p.local" />
                  } @else {
                    <b>{{ p.puntos_local ?? '' }}</b>
                  }
                </div>
                <div class="lado" [class.gana]="p.ganador_id !== null && p.ganador_id === p.visita_id">
                  <span>{{ p.bye ? 'Pasa directo' : (p.visita ?? 'Por definir') }}</span>
                  @if (editable(p)) {
                    <input type="number" min="0" max="999" [ngModel]="marcador[p.id + 'v'] ?? p.puntos_visita" (ngModelChange)="marcador[p.id + 'v'] = $event"
                      [attr.aria-label]="'Puntos de ' + p.visita" />
                  } @else {
                    <b>{{ p.puntos_visita ?? '' }}</b>
                  }
                </div>
                @if (editable(p)) {
                  <button type="button" [disabled]="ocupado()" (click)="guardar(p)">
                    {{ p.puntos_local === null ? 'Guardar resultado' : 'Corregir' }}
                  </button>
                }
              </article>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .cuadro { display: grid; grid-template-columns: repeat(var(--rondas), minmax(190px, 1fr)); gap: 18px; overflow-x: auto; padding-bottom: 6px; }
    .ronda { display: flex; flex-direction: column; }
    h3 { margin: 0 0 10px; font-size: .8rem; text-transform: uppercase; letter-spacing: .05em; color: var(--texto-2); }
    .partidos { display: flex; flex-direction: column; justify-content: space-around; gap: 12px; flex: 1; }
    .partido { background: #fff; border: 1px solid var(--borde); border-radius: 10px; padding: 8px 10px; display: grid; gap: 4px; position: relative; }
    .partido.decidido { border-color: #e7cfb3; }
    .lado { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: .9rem; color: var(--texto-2); }
    .lado.gana { color: var(--texto); font-weight: 700; }
    .lado.gana span::before { content: '▶ '; color: var(--acento); }
    input { width: 58px; padding: 3px 6px; text-align: right; }
    button { margin-top: 4px; font-size: .8rem; padding: 4px 8px; }
  `,
})
export class Llaves {
  readonly rondas = input.required<Ronda[]>();
  readonly ocupado = input(false);
  readonly resultado = output<ResultadoPartido>();
  /** Marcadores que se están escribiendo, por partido y lado. */
  protected marcador: Record<string, number | null> = {};

  /** Se puede editar si están los dos participantes y la ronda siguiente aún no se juega (la API lo valida igual). */
  protected editable(p: Partido): boolean {
    const siguiente = this.rondas()[p.ronda]?.partidos.find(x => x.posicion === Math.floor(p.posicion / 2));
    return p.local_id !== null && p.visita_id !== null && (siguiente?.puntos_local ?? null) === null;
  }

  protected guardar(p: Partido): void {
    this.resultado.emit({
      partido: p.id,
      local: Number(this.marcador[p.id + 'l'] ?? p.puntos_local ?? -1),
      visita: Number(this.marcador[p.id + 'v'] ?? p.puntos_visita ?? -1),
    });
  }
}
