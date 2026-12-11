<?php

namespace App\Http\Controllers;

use App\Salud\Vigencia;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * API de control de exámenes ocupacionales.
 *
 * Responde qué trabajadores están habilitados para entrar a faena según sus exámenes
 * (ruido, sílice, altura...) y permite registrar nuevos resultados.
 */
class SaludController
{
    /**
     * Lista las empresas contratistas.
     *
     * @return JsonResponse Arreglo de empresas (200).
     */
    public function empresas(): JsonResponse
    {
        return response()->json(DB::table('empresas')->orderBy('nombre')->get());
    }

    /**
     * Lista los trabajadores con el estado de cada protocolo y si están habilitados.
     *
     * Usa tres consultas en total (trabajadores, exposiciones y exámenes), sin importar
     * cuántos trabajadores haya.
     *
     * @param  Request  $request  Filtro opcional empresa_id.
     * @return JsonResponse Arreglo de trabajadores (200).
     *
     * @throws ValidationException Si el filtro no es un entero (422).
     */
    public function trabajadores(Request $request): JsonResponse
    {
        $filtro = $request->validate(['empresa_id' => ['nullable', 'integer']]);
        $consulta = DB::table('trabajadores')
            ->join('empresas', 'empresas.id', '=', 'trabajadores.empresa_id')
            ->select('trabajadores.*', 'empresas.nombre as empresa')
            ->orderBy('trabajadores.nombre');
        if (!empty($filtro['empresa_id'])) {
            $consulta->where('trabajadores.empresa_id', $filtro['empresa_id']);
        }
        return response()->json($this->conEstado($consulta->get()));
    }

    /**
     * Historial de exámenes de un trabajador, del más reciente al más antiguo.
     *
     * @param  int  $id  Identificador del trabajador.
     * @return JsonResponse Arreglo de exámenes (200) o 404 si no existe.
     */
    public function historial(int $id): JsonResponse
    {
        abort_unless(DB::table('trabajadores')->where('id', $id)->exists(), 404, 'Trabajador no encontrado.');
        return response()->json(DB::table('examenes')
            ->join('protocolos', 'protocolos.id', '=', 'examenes.protocolo_id')
            ->where('trabajador_id', $id)
            ->orderByDesc('fecha')->orderByDesc('examenes.id')
            ->get(['examenes.id', 'protocolo_id', 'codigo', 'protocolos.nombre as protocolo', 'fecha', 'resultado']));
    }

    /**
     * Registra el resultado de un examen y devuelve al trabajador con su estado actualizado.
     *
     * @param  Request  $request  Cuerpo con trabajador_id, protocolo_id, fecha y resultado.
     * @return JsonResponse Trabajador actualizado (201).
     *
     * @throws ValidationException Si los datos no son válidos o el trabajador no está
     *                             expuesto a ese protocolo (422).
     */
    public function registrar(Request $request): JsonResponse
    {
        $hoy = CarbonImmutable::today()->toDateString();
        $campos = $request->validate([
            'trabajador_id' => ['required', 'integer', 'exists:trabajadores,id'],
            'protocolo_id' => ['required', 'integer', 'exists:protocolos,id'],
            'fecha' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before_or_equal:' . $hoy],
            'resultado' => ['required', Rule::in(Vigencia::RESULTADOS)],
        ], [
            'fecha.before_or_equal' => 'La fecha del examen no puede ser futura.',
        ]);
        $expuesto = DB::table('exposiciones')
            ->where('trabajador_id', $campos['trabajador_id'])
            ->where('protocolo_id', $campos['protocolo_id'])
            ->exists();
        if (!$expuesto) {
            throw ValidationException::withMessages([
                'protocolo_id' => 'El trabajador no está expuesto a este protocolo.',
            ]);
        }
        DB::table('examenes')->insert($campos);

        $trabajador = DB::table('trabajadores')
            ->join('empresas', 'empresas.id', '=', 'trabajadores.empresa_id')
            ->where('trabajadores.id', $campos['trabajador_id'])
            ->select('trabajadores.*', 'empresas.nombre as empresa')
            ->get();
        return response()->json($this->conEstado($trabajador)[0], 201);
    }

    /**
     * Agrega a cada trabajador sus requisitos (protocolos con estado) y si está habilitado.
     *
     * @param  Collection<int, object>  $trabajadores
     * @return list<array<string, mixed>>
     */
    private function conEstado(Collection $trabajadores): array
    {
        $ids = $trabajadores->pluck('id');
        $exposiciones = DB::table('exposiciones')
            ->join('protocolos', 'protocolos.id', '=', 'exposiciones.protocolo_id')
            ->whereIn('trabajador_id', $ids)
            ->orderBy('codigo')
            ->get(['trabajador_id', 'protocolo_id', 'codigo', 'nombre', 'vigencia_meses'])
            ->groupBy('trabajador_id');
        // El primer examen de cada par (trabajador, protocolo) en este orden es el último realizado.
        $ultimos = DB::table('examenes')
            ->whereIn('trabajador_id', $ids)
            ->orderByDesc('fecha')->orderByDesc('id')
            ->get()
            ->unique(fn ($examen) => $examen->trabajador_id . '-' . $examen->protocolo_id)
            ->keyBy(fn ($examen) => $examen->trabajador_id . '-' . $examen->protocolo_id);
        $hoy = CarbonImmutable::today();

        return $trabajadores->map(function ($trabajador) use ($exposiciones, $ultimos, $hoy) {
            $requisitos = $exposiciones->get($trabajador->id, collect())->map(function ($exp) use ($ultimos, $hoy) {
                $ultimo = $ultimos->get($exp->trabajador_id . '-' . $exp->protocolo_id);
                return [
                    'protocolo_id' => $exp->protocolo_id,
                    'codigo' => $exp->codigo,
                    'nombre' => $exp->nombre,
                    'ultimo_examen' => $ultimo ? ['fecha' => $ultimo->fecha, 'resultado' => $ultimo->resultado] : null,
                ] + Vigencia::evaluar($ultimo?->fecha, $ultimo?->resultado, (int) $exp->vigencia_meses, $hoy);
            })->values()->all();

            return (array) $trabajador + [
                'habilitado' => Vigencia::habilitado(array_column($requisitos, 'estado')),
                'requisitos' => $requisitos,
            ];
        })->values()->all();
    }
}
