import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from './api.service';
import { Llaves, ResultadoPartido } from './llaves';
import { DetalleTorneo, EstadoTorneo, Torneo } from './modelos';

type Zona = 'general' | 'crear' | 'inscribir' | 'llaves';
type Orden = 'estado' | 'nombre' | 'recientes' | 'inscritos';

/** Orden de los estados cuando se ordena por estado: primero lo que requiere acción. */
const PRIORIDAD: Record<EstadoTorneo, number> = { en_curso: 0, inscripcion: 1, finalizado: 2 };

/**
 * Pantalla principal: lista de torneos, creación, inscripción y cuadro de resultados.
 */
@Component({
  selector: 'app-root',
  imports: [FormsModule, Llaves],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly api = inject(ApiService);

  protected readonly torneos = signal<Torneo[]>([]);
  protected readonly detalle = signal<DetalleTorneo | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly mensaje = signal<{ zona: Zona; tipo: 'error' | 'exito'; texto: string } | null>(null);
  protected readonly esDemo = typeof (window as unknown as { reiniciarDemo?: unknown }).reiniciarDemo === 'function';

  protected nuevo = { nombre: '', disciplina: '', cupos: 8 };
  protected participante = '';

  protected readonly ESTADOS: Record<EstadoTorneo, { texto: string; tono: string }> = {
    inscripcion: { texto: 'Inscripción abierta', tono: 'neutro' },
    en_curso: { texto: 'En curso', tono: 'alerta' },
    finalizado: { texto: 'Finalizado', tono: 'bueno' },
  };

  // Filtros de la lista de torneos.
  protected readonly busqueda = signal('');
  protected readonly estadoFiltro = signal<EstadoTorneo | 'todos'>('todos');
  protected readonly orden = signal<Orden>('estado');
  protected readonly FILTROS: { valor: EstadoTorneo | 'todos'; texto: string }[] = [
    { valor: 'todos', texto: 'Todos' },
    { valor: 'en_curso', texto: 'En curso' },
    { valor: 'inscripcion', texto: 'Inscripción abierta' },
    { valor: 'finalizado', texto: 'Finalizados' },
  ];

  /** Torneos que coinciden con la búsqueda y el estado, en el orden elegido. */
  protected readonly torneosVisibles = computed(() => {
    const texto = this.normalizar(this.busqueda());
    const estado = this.estadoFiltro();
    const comparar: Record<Orden, (a: Torneo, b: Torneo) => number> = {
      estado: (a, b) => PRIORIDAD[a.estado] - PRIORIDAD[b.estado] || a.nombre.localeCompare(b.nombre, 'es'),
      nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es'),
      recientes: (a, b) => b.id - a.id,
      inscritos: (a, b) => b.inscritos - a.inscritos || a.nombre.localeCompare(b.nombre, 'es'),
    };
    return this.torneos()
      .filter(t => estado === 'todos' || t.estado === estado)
      .filter(t => !texto || this.normalizar(`${t.nombre} ${t.disciplina} ${t.campeon ?? ''}`).includes(texto))
      .sort(comparar[this.orden()]);
  });

  /** Cantidad de torneos por estado, para las etiquetas del filtro. */
  protected cuenta(estado: EstadoTorneo | 'todos'): number {
    return estado === 'todos' ? this.torneos().length : this.torneos().filter(t => t.estado === estado).length;
  }

  protected limpiarFiltros(): void {
    this.busqueda.set('');
    this.estadoFiltro.set('todos');
  }

  /** Minúsculas y sin tildes, para buscar "padel" y encontrar "Pádel". */
  private normalizar(texto: string): string {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  /** Cupos libres del torneo abierto. */
  protected readonly libres = computed(() => {
    const t = this.detalle();
    return t ? t.cupos - t.inscritos : 0;
  });

  ngOnInit(): void {
    this.ejecutar('general', async () => {
      const lista = await this.api.listar();
      this.torneos.set(lista);
      const enCurso = lista.find(t => t.estado === 'en_curso') ?? lista[0];
      if (enCurso) this.detalle.set(await this.api.detalle(enCurso.id));
    });
  }

  protected abrir(id: number): void {
    this.participante = '';
    this.ejecutar('general', async () => this.detalle.set(await this.api.detalle(id)));
  }

  protected crear(): void {
    this.ejecutar('crear', async () => {
      const t = await this.api.crear({ ...this.nuevo, cupos: Number(this.nuevo.cupos) });
      this.nuevo = { nombre: '', disciplina: '', cupos: 8 };
      await this.refrescar(t.id);
    }, '✓ Torneo creado: ahora inscribe a los participantes.');
  }

  protected inscribir(): void {
    const id = this.detalle()!.id;
    this.ejecutar('inscribir', async () => {
      await this.api.inscribir(id, this.participante);
      this.participante = '';
      await this.refrescar(id);
    }, '✓ Inscrito.');
  }

  protected iniciar(): void {
    const id = this.detalle()!.id;
    this.ejecutar('llaves', async () => {
      await this.api.iniciar(id);
      await this.refrescar(id);
    }, '✓ Llaves sorteadas por orden de inscripción.');
  }

  protected guardarResultado(r: ResultadoPartido): void {
    const id = this.detalle()!.id;
    this.ejecutar('llaves', async () => {
      await this.api.resultado(r.partido, r.local, r.visita);
      await this.refrescar(id);
      const campeon = this.detalle()?.campeon;
      if (campeon) this.mensaje.set({ zona: 'llaves', tipo: 'exito', texto: `🏆 ¡${campeon} es campeón!` });
    }, '✓ Resultado guardado: el ganador avanzó a la siguiente ronda.');
  }

  protected reiniciar(): void {
    (window as unknown as { reiniciarDemo: () => void }).reiniciarDemo();
    this.detalle.set(null);
    this.ngOnInit();
  }

  protected aviso(zona: Zona) {
    const m = this.mensaje();
    return m && m.zona === zona ? m : null;
  }

  private async refrescar(id: number): Promise<void> {
    const [lista, detalle] = await Promise.all([this.api.listar(), this.api.detalle(id)]);
    this.torneos.set(lista);
    this.detalle.set(detalle);
  }

  /** Ejecuta una acción evitando dobles envíos y muestra el resultado en su zona. */
  private async ejecutar(zona: Zona, accion: () => Promise<void>, exito?: string): Promise<void> {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    this.mensaje.set(null);
    try {
      await accion();
      if (exito && !this.mensaje()) this.mensaje.set({ zona, tipo: 'exito', texto: exito });
    } catch (error) {
      this.mensaje.set({ zona, tipo: 'error', texto: (error as Error).message });
    } finally {
      this.ocupado.set(false);
    }
  }
}
