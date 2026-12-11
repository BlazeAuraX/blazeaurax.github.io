<?php

namespace App\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * API de control de medicamentos por lote para un policlínico o botiquín de faena.
 *
 * Las entregas siguen la regla FEFO (first expired, first out): sale primero el lote
 * que vence antes y nunca se entrega un lote vencido.
 */
class MedicamentosController
{
    /** Días antes del vencimiento en que un lote se marca "por vencer". */
    public const DIAS_AVISO = 60;

    /**
     * Lista los medicamentos con su stock vigente y sus alertas.
     *
     * @return JsonResponse Arreglo de medicamentos (200).
     */
    public function listar(): JsonResponse
    {
        $medicamentos = DB::table('medicamentos')->orderBy('nombre')->get();
        $lotes = DB::table('lotes')->where('disponible', '>', 0)->get()->groupBy('medicamento_id');
        return response()->json($medicamentos->map(
            fn ($m) => $this->resumen($m, $lotes->get($m->id, collect())->all())
        )->values());
    }

    /**
     * Detalle de un medicamento: lotes (del que vence antes al último) y últimas entregas.
     *
     * @param  int  $id  Identificador del medicamento.
     * @return JsonResponse Medicamento con lotes y dispensaciones (200) o 404.
     */
    public function detalle(int $id): JsonResponse
    {
        $medicamento = DB::table('medicamentos')->find($id);
        abort_if($medicamento === null, 404, 'Medicamento no encontrado.');
        $hoy = CarbonImmutable::today();
        // Orden de salida (FEFO); los lotes agotados quedan al final.
        $lotes = DB::table('lotes')->where('medicamento_id', $id)
            ->orderByRaw('disponible = 0')->orderBy('vence')->orderBy('id')->get();
        $entregas = DB::table('dispensaciones')->where('medicamento_id', $id)
            ->orderByDesc('id')->limit(20)->get();
        $detalle = DB::table('dispensacion_lote')
            ->join('lotes', 'lotes.id', '=', 'dispensacion_lote.lote_id')
            ->whereIn('dispensacion_id', $entregas->pluck('id'))
            ->get(['dispensacion_id', 'numero', 'dispensacion_lote.cantidad'])
            ->groupBy('dispensacion_id');
        $bajas = DB::table('bajas')->join('lotes', 'lotes.id', '=', 'bajas.lote_id')
            ->where('lotes.medicamento_id', $id)
            ->orderByDesc('bajas.id')->limit(20)
            ->get(['bajas.id', 'bajas.lote_id', 'lotes.numero', 'bajas.cantidad', 'bajas.creado_en']);
        $conBaja = $bajas->pluck('lote_id')->flip();

        return response()->json($this->resumen($medicamento, $lotes->where('disponible', '>', 0)->all()) + [
            'lotes' => $lotes->map(fn ($l) => (array) $l + [
                'estado' => match (true) {
                    $l->disponible > 0 => $this->estadoLote($l->vence, $hoy),
                    $conBaja->has($l->id) => 'dado_de_baja',
                    default => 'agotado',
                },
            ])->values(),
            'bajas' => $bajas,
            'dispensaciones' => $entregas->map(fn ($e) => (array) $e + [
                'lotes' => $detalle->get($e->id, collect())
                    ->map(fn ($d) => ['numero' => $d->numero, 'cantidad' => $d->cantidad])
                    ->values(),
            ])->values(),
        ]);
    }

    /**
     * Recibe un lote nuevo.
     *
     * @param  Request  $request  Cuerpo con numero, vence y cantidad.
     * @param  int  $id  Identificador del medicamento.
     * @return JsonResponse Lote creado (201).
     *
     * @throws ValidationException Si los datos no son válidos, el lote ya vino vencido o el
     *                             número ya existe para este medicamento (422).
     */
    public function recibir(Request $request, int $id): JsonResponse
    {
        abort_unless(DB::table('medicamentos')->where('id', $id)->exists(), 404, 'Medicamento no encontrado.');
        $numero = $request->input('numero');
        if (is_string($numero)) {
            $request->merge(['numero' => strtoupper(trim($numero))]);
        }
        $campos = $request->validate([
            'numero' => ['required', 'string', 'max:30', 'regex:/\A[A-Z0-9][A-Z0-9-]*\z/'],
            'vence' => ['required', 'date_format:Y-m-d', 'after:today'],
            'cantidad' => ['required', 'integer', 'min:1', 'max:10000'],
        ], ['vence.after' => 'No se puede recibir un lote vencido o que vence hoy.']);
        try {
            $loteId = DB::table('lotes')->insertGetId([
                'medicamento_id' => $id,
                'numero' => $campos['numero'],
                'vence' => $campos['vence'],
                'recibido' => $campos['cantidad'],
                'recibido_en' => now(),
                'disponible' => $campos['cantidad'],
            ]);
        } catch (UniqueConstraintViolationException $error) {
            throw ValidationException::withMessages([
                'numero' => 'Ese número de lote ya existe para este medicamento.',
            ]);
        }
        return response()->json(DB::table('lotes')->find($loteId), 201);
    }

    /**
     * Entrega unidades siguiendo FEFO, repartidas entre los lotes vigentes que haga falta.
     *
     * @param  Request  $request  Cuerpo con cantidad y motivo.
     * @param  int  $id  Identificador del medicamento.
     * @return JsonResponse Dispensación con el detalle por lote (201).
     *
     * @throws ValidationException Si los datos no son válidos (422).
     * @throws HttpException Si no hay stock vigente suficiente (409).
     */
    public function dispensar(Request $request, int $id): JsonResponse
    {
        abort_unless(DB::table('medicamentos')->where('id', $id)->exists(), 404, 'Medicamento no encontrado.');
        $campos = $request->validate([
            'cantidad' => ['required', 'integer', 'min:1', 'max:1000'],
            'motivo' => ['required', 'string', 'min:3', 'max:80'],
        ]);
        $hoy = CarbonImmutable::today()->toDateString();

        $resultado = DB::transaction(function () use ($id, $campos, $hoy) {
            $lotes = DB::table('lotes')
                ->where('medicamento_id', $id)->where('vence', '>=', $hoy)->where('disponible', '>', 0)
                ->orderBy('vence')->orderBy('id')
                ->get();
            $vigente = (int) $lotes->sum('disponible');
            if ($vigente < $campos['cantidad']) {
                throw new HttpException(409, "Stock vigente insuficiente: hay {$vigente} unidades.");
            }
            $dispensacionId = DB::table('dispensaciones')->insertGetId([
                'medicamento_id' => $id,
                'cantidad' => $campos['cantidad'],
                'motivo' => trim($campos['motivo']),
                'creado_en' => now(),
            ]);
            $pendiente = $campos['cantidad'];
            $detalle = [];
            foreach ($lotes as $lote) {
                if ($pendiente === 0) {
                    break;
                }
                $sale = min($pendiente, (int) $lote->disponible);
                // Decremento condicionado: si otra entrega tomó el lote primero, se revierte todo.
                $afectadas = DB::table('lotes')->where('id', $lote->id)->where('disponible', '>=', $sale)
                    ->decrement('disponible', $sale);
                if ($afectadas !== 1) {
                    throw new HttpException(409, 'El stock cambió mientras se procesaba la entrega. Intenta de nuevo.');
                }
                DB::table('dispensacion_lote')->insert([
                    'dispensacion_id' => $dispensacionId, 'lote_id' => $lote->id, 'cantidad' => $sale,
                ]);
                $detalle[] = ['numero' => $lote->numero, 'cantidad' => $sale];
                $pendiente -= $sale;
            }
            return ['id' => $dispensacionId, 'cantidad' => $campos['cantidad'], 'lotes' => $detalle];
        });

        return response()->json($resultado, 201);
    }

    /**
     * Da de baja todas las unidades que quedan de un lote vencido.
     *
     * @param  int  $id  Identificador del lote.
     * @return JsonResponse Lote actualizado (201).
     *
     * @throws HttpException Si el lote no ha vencido o ya no tiene unidades (409).
     */
    public function darDeBaja(int $id): JsonResponse
    {
        $lote = DB::table('lotes')->find($id);
        abort_if($lote === null, 404, 'Lote no encontrado.');
        if ($lote->vence >= CarbonImmutable::today()->toDateString()) {
            throw new HttpException(409, 'Solo se pueden dar de baja lotes vencidos.');
        }
        if ((int) $lote->disponible === 0) {
            throw new HttpException(409, 'El lote ya no tiene unidades.');
        }
        DB::transaction(function () use ($lote): void {
            DB::table('bajas')->insert(['lote_id' => $lote->id, 'cantidad' => $lote->disponible, 'creado_en' => now()]);
            DB::table('lotes')->where('id', $lote->id)->update(['disponible' => 0]);
        });
        return response()->json(DB::table('lotes')->find($id), 201);
    }

    /**
     * Calcula stock vigente, unidades vencidas y alertas de un medicamento.
     *
     * @param  object  $medicamento  Fila de medicamentos.
     * @param  array<int, object>  $lotes  Lotes con unidades disponibles.
     * @return array<string, mixed>
     */
    private function resumen(object $medicamento, array $lotes): array
    {
        $hoy = CarbonImmutable::today();
        $vigente = $vencido = $porVencer = 0;
        $proximo = null;
        foreach ($lotes as $lote) {
            $estado = $this->estadoLote($lote->vence, $hoy);
            if ($estado === 'vencido') {
                $vencido += $lote->disponible;
                continue;
            }
            $vigente += $lote->disponible;
            if ($estado === 'por_vencer') {
                $porVencer += $lote->disponible;
            }
            $proximo = $proximo === null || $lote->vence < $proximo ? $lote->vence : $proximo;
        }
        $alertas = [];
        if ($vencido > 0) {
            $alertas[] = 'vencido';
        }
        if ($vigente < $medicamento->stock_minimo) {
            $alertas[] = 'bajo_minimo';
        }
        if ($porVencer > 0) {
            $alertas[] = 'por_vencer';
        }
        return (array) $medicamento + [
            'stock_vigente' => $vigente,
            'unidades_vencidas' => $vencido,
            'unidades_por_vencer' => $porVencer,
            'proximo_vencimiento' => $proximo,
            'alertas' => $alertas,
        ];
    }

    /**
     * Estado de un lote según su fecha de vencimiento (un lote sin unidades se informa como "agotado").
     *
     * @return string vencido, por_vencer o vigente.
     */
    private function estadoLote(string $vence, CarbonImmutable $hoy): string
    {
        $dias = (int) $hoy->diffInDays(CarbonImmutable::parse($vence), false);
        return match (true) {
            $dias < 0 => 'vencido',
            $dias <= self::DIAS_AVISO => 'por_vencer',
            default => 'vigente',
        };
    }
}
