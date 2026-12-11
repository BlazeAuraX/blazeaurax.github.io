<?php

namespace App\Torneos;

use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Reglas de un torneo de eliminación directa.
 *
 * - Las llaves se arman con el orden de siembra clásico: el primer inscrito enfrenta al
 *   último, y los mejores sembrados solo pueden cruzarse en las rondas finales.
 * - Si los inscritos no son potencia de 2, los mejores sembrados pasan directo ("bye").
 * - El ganador de cada partido avanza solo al cupo que le corresponde en la ronda siguiente.
 */
final class Llaves
{
    /**
     * Tamaño del cuadro: la menor potencia de 2 que alcanza para todos los inscritos.
     */
    public static function tamano(int $inscritos): int
    {
        $tamano = 2;
        while ($tamano < $inscritos) {
            $tamano *= 2;
        }
        return $tamano;
    }

    /**
     * Orden de siembra para un cuadro: para 8 es [1, 8, 4, 5, 2, 7, 3, 6].
     *
     * Cada par consecutivo es un partido de primera ronda.
     *
     * @return list<int>
     */
    public static function ordenSiembra(int $tamano): array
    {
        $orden = [1, 2];
        while (count($orden) < $tamano) {
            $suma = count($orden) * 2 + 1;
            $orden = array_merge(...array_map(fn ($semilla) => [$semilla, $suma - $semilla], $orden));
        }
        return $orden;
    }

    /**
     * Nombre de una ronda según cuántos partidos tiene.
     */
    public static function nombreRonda(int $partidos): string
    {
        return match ($partidos) {
            1 => 'Final',
            2 => 'Semifinal',
            4 => 'Cuartos de final',
            8 => 'Octavos de final',
            default => "Ronda de {$partidos}",
        };
    }

    /**
     * Ganador de un partido, o null si aún no se decide.
     *
     * @param  object  $partido  Fila de partidos.
     */
    public static function ganador(object $partido): ?int
    {
        if ($partido->ronda == 1 && $partido->local_id !== null && $partido->visita_id === null) {
            return (int) $partido->local_id;
        }
        if ($partido->puntos_local === null || $partido->puntos_visita === null) {
            return null;
        }
        return (int) ($partido->puntos_local > $partido->puntos_visita ? $partido->local_id : $partido->visita_id);
    }

    /**
     * Sortea las llaves (por orden de inscripción) y crea todos los partidos del cuadro.
     *
     * @throws HttpException Si ya comenzó o tiene menos de 2 inscritos (409).
     */
    public static function iniciar(int $torneoId): void
    {
        DB::transaction(function () use ($torneoId): void {
            if (DB::table('partidos')->where('torneo_id', $torneoId)->exists()) {
                throw new HttpException(409, 'El torneo ya comenzó.');
            }
            $ids = DB::table('participantes')->where('torneo_id', $torneoId)->orderBy('id')->pluck('id')->all();
            if (count($ids) < 2) {
                throw new HttpException(409, 'Se necesitan al menos 2 participantes para comenzar.');
            }
            $tamano = self::tamano(count($ids));
            $orden = self::ordenSiembra($tamano);
            $rondas = (int) log($tamano, 2);
            for ($ronda = 1; $ronda <= $rondas; $ronda++) {
                $partidos = $tamano >> $ronda;
                for ($posicion = 0; $posicion < $partidos; $posicion++) {
                    DB::table('partidos')->insert([
                        'torneo_id' => $torneoId,
                        'ronda' => $ronda,
                        'posicion' => $posicion,
                        'local_id' => $ronda === 1 ? ($ids[$orden[2 * $posicion] - 1] ?? null) : null,
                        'visita_id' => $ronda === 1 ? ($ids[$orden[2 * $posicion + 1] - 1] ?? null) : null,
                    ]);
                }
            }
            // Los que pasan directo ya ocupan su cupo en la segunda ronda.
            $byes = DB::table('partidos')
                ->where('torneo_id', $torneoId)->where('ronda', 1)->whereNull('visita_id')
                ->get();
            foreach ($byes as $partido) {
                self::avanzar($partido, (int) $partido->local_id);
            }
        });
    }

    /**
     * Registra (o corrige) el resultado de un partido y hace avanzar al ganador.
     *
     * @throws ValidationException Si hay empate o los puntos no son válidos (422).
     * @throws HttpException Si faltan participantes o la ronda siguiente ya se jugó (409).
     */
    public static function registrar(int $partidoId, int $local, int $visita): object
    {
        if ($local === $visita) {
            throw ValidationException::withMessages([
                'puntos_visita' => 'No puede haber empate: alguien debe avanzar.',
            ]);
        }
        return DB::transaction(function () use ($partidoId, $local, $visita) {
            $partido = DB::table('partidos')->lockForUpdate()->find($partidoId);
            abort_if($partido === null, 404, 'Partido no encontrado.');
            if ($partido->local_id === null || $partido->visita_id === null) {
                throw new HttpException(409, 'El partido aún no tiene a sus dos participantes.');
            }
            $siguiente = self::siguiente($partido);
            if ($siguiente !== null && $siguiente->puntos_local !== null) {
                throw new HttpException(409, 'No se puede cambiar: la ronda siguiente ya se jugó.');
            }
            DB::table('partidos')->where('id', $partidoId)
                ->update(['puntos_local' => $local, 'puntos_visita' => $visita]);
            $actualizado = DB::table('partidos')->find($partidoId);
            self::avanzar($actualizado, (int) self::ganador($actualizado));
            return $actualizado;
        });
    }

    /**
     * Partido de la ronda siguiente al que va el ganador, o null si es la final.
     */
    private static function siguiente(object $partido): ?object
    {
        return DB::table('partidos')
            ->where('torneo_id', $partido->torneo_id)
            ->where('ronda', $partido->ronda + 1)
            ->where('posicion', intdiv((int) $partido->posicion, 2))
            ->first();
    }

    /**
     * Pone al ganador en su cupo de la ronda siguiente: local si viene de una posición par.
     */
    private static function avanzar(object $partido, int $ganador): void
    {
        $siguiente = self::siguiente($partido);
        if ($siguiente !== null) {
            $cupo = $partido->posicion % 2 === 0 ? 'local_id' : 'visita_id';
            DB::table('partidos')->where('id', $siguiente->id)->update([$cupo => $ganador]);
        }
    }
}
