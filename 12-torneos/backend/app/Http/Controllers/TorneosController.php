<?php

namespace App\Http\Controllers;

use App\Torneos\Llaves;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * API de torneos de eliminación directa: inscripción, sorteo de llaves y resultados.
 */
class TorneosController
{
    /**
     * Lista los torneos con su estado, inscritos y campeón.
     *
     * @return JsonResponse Arreglo de torneos (200).
     */
    public function listar(): JsonResponse
    {
        return response()->json(DB::table('torneos')->orderBy('nombre')->get()->map(fn ($t) => $this->resumen($t)));
    }

    /**
     * Crea un torneo con inscripción abierta.
     *
     * @param  Request  $request  Cuerpo con nombre, disciplina y cupos (4, 8 o 16).
     * @return JsonResponse Torneo creado (201).
     *
     * @throws ValidationException Si los datos no son válidos o el nombre ya existe (422).
     */
    public function crear(Request $request): JsonResponse
    {
        $campos = $request->validate([
            'nombre' => ['required', 'string', 'min:3', 'max:80'],
            'disciplina' => ['required', 'string', 'min:3', 'max:40'],
            'cupos' => ['required', 'integer', Rule::in([4, 8, 16])],
        ]);
        $campos['nombre'] = trim($campos['nombre']);
        $campos['disciplina'] = trim($campos['disciplina']);
        try {
            $id = DB::table('torneos')->insertGetId($campos);
        } catch (UniqueConstraintViolationException $error) {
            throw ValidationException::withMessages(['nombre' => 'Ya existe un torneo con ese nombre.']);
        }
        return response()->json($this->resumen(DB::table('torneos')->find($id)), 201);
    }

    /**
     * Detalle de un torneo: participantes y llaves agrupadas por ronda.
     *
     * @param  int  $id  Identificador del torneo.
     * @return JsonResponse Torneo con participantes y rondas (200) o 404.
     */
    public function detalle(int $id): JsonResponse
    {
        $torneo = DB::table('torneos')->find($id);
        abort_if($torneo === null, 404, 'Torneo no encontrado.');
        $participantes = DB::table('participantes')->where('torneo_id', $id)->orderBy('id')->get();
        $nombres = $participantes->pluck('nombre', 'id');
        $rondas = DB::table('partidos')->where('torneo_id', $id)->orderBy('ronda')->orderBy('posicion')->get()
            ->groupBy('ronda')
            ->map(fn ($partidos) => [
                'nombre' => Llaves::nombreRonda($partidos->count()),
                'partidos' => $partidos->map(fn ($p) => (array) $p + [
                    'local' => $nombres[$p->local_id] ?? null,
                    'visita' => $nombres[$p->visita_id] ?? null,
                    'ganador_id' => Llaves::ganador($p),
                    'bye' => $p->ronda == 1 && $p->visita_id === null,
                ])->values(),
            ])->values();

        return response()->json($this->resumen($torneo) + [
            'participantes' => $participantes,
            'rondas' => $rondas,
        ]);
    }

    /**
     * Inscribe a un participante mientras la inscripción esté abierta.
     *
     * @param  Request  $request  Cuerpo con nombre.
     * @param  int  $id  Identificador del torneo.
     * @return JsonResponse Participante inscrito (201).
     *
     * @throws ValidationException Si el nombre no es válido o ya está inscrito (422).
     * @throws HttpException Si el torneo ya comenzó o no quedan cupos (409).
     */
    public function inscribir(Request $request, int $id): JsonResponse
    {
        $torneo = DB::table('torneos')->find($id);
        abort_if($torneo === null, 404, 'Torneo no encontrado.');
        $campos = $request->validate(['nombre' => ['required', 'string', 'min:2', 'max:60']]);
        $nombre = trim($campos['nombre']);

        $participante = DB::transaction(function () use ($torneo, $nombre) {
            if (DB::table('partidos')->where('torneo_id', $torneo->id)->exists()) {
                throw new HttpException(409, 'La inscripción está cerrada: el torneo ya comenzó.');
            }
            if (DB::table('participantes')->where('torneo_id', $torneo->id)->count() >= $torneo->cupos) {
                throw new HttpException(409, 'No quedan cupos.');
            }
            try {
                $pid = DB::table('participantes')->insertGetId(['torneo_id' => $torneo->id, 'nombre' => $nombre]);
            } catch (UniqueConstraintViolationException $error) {
                throw ValidationException::withMessages(['nombre' => 'Ese participante ya está inscrito.']);
            }
            return DB::table('participantes')->find($pid);
        });
        return response()->json($participante, 201);
    }

    /**
     * Cierra la inscripción y sortea las llaves.
     *
     * @param  int  $id  Identificador del torneo.
     * @return JsonResponse Torneo actualizado (201).
     *
     * @throws HttpException Si ya comenzó o tiene menos de 2 inscritos (409).
     */
    public function iniciar(int $id): JsonResponse
    {
        abort_unless(DB::table('torneos')->where('id', $id)->exists(), 404, 'Torneo no encontrado.');
        Llaves::iniciar($id);
        return response()->json($this->resumen(DB::table('torneos')->find($id)), 201);
    }

    /**
     * Registra o corrige el resultado de un partido.
     *
     * @param  Request  $request  Cuerpo con puntos_local y puntos_visita.
     * @param  int  $id  Identificador del partido.
     * @return JsonResponse Partido actualizado (200).
     *
     * @throws ValidationException Si los puntos no son válidos o hay empate (422).
     * @throws HttpException Si faltan participantes o la ronda siguiente ya se jugó (409).
     */
    public function resultado(Request $request, int $id): JsonResponse
    {
        $campos = $request->validate([
            'puntos_local' => ['required', 'integer', 'min:0', 'max:999'],
            'puntos_visita' => ['required', 'integer', 'min:0', 'max:999'],
        ]);
        $partido = Llaves::registrar($id, $campos['puntos_local'], $campos['puntos_visita']);
        return response()->json((array) $partido + ['ganador_id' => Llaves::ganador($partido)]);
    }

    /**
     * Agrega estado, inscritos y campeón (todos deducidos, no guardados).
     *
     * @return array<string, mixed>
     */
    private function resumen(object $torneo): array
    {
        $inscritos = DB::table('participantes')->where('torneo_id', $torneo->id)->count();
        $final = DB::table('partidos')->where('torneo_id', $torneo->id)->orderByDesc('ronda')->first();
        $ganador = $final ? Llaves::ganador($final) : null;
        $estado = match (true) {
            $final === null => 'inscripcion',
            $ganador !== null => 'finalizado',
            default => 'en_curso',
        };
        return (array) $torneo + [
            'estado' => $estado,
            'inscritos' => $inscritos,
            'campeon' => $ganador ? DB::table('participantes')->where('id', $ganador)->value('nombre') : null,
        ];
    }
}
