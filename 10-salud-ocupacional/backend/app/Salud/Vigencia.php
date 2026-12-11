<?php

namespace App\Salud;

use Carbon\CarbonImmutable;

/**
 * Reglas de vigencia de los exámenes ocupacionales.
 *
 * Un trabajador queda habilitado para entrar a faena solo si todos los protocolos a los
 * que está expuesto tienen un examen apto y vigente. Se avisa con anticipación cuando
 * un examen está por vencer, para agendar el siguiente a tiempo.
 */
final class Vigencia
{
    /** Días antes del vencimiento en que el examen pasa a "por vencer". */
    public const DIAS_AVISO = 30;

    /** Resultados válidos de un examen. */
    public const RESULTADOS = ['apto', 'apto_con_observaciones', 'no_apto'];

    /** Estados que permiten trabajar. */
    private const HABILITANTES = ['vigente', 'por_vencer'];

    /**
     * Evalúa el último examen de un protocolo.
     *
     * @param  string|null  $fecha  Fecha del último examen (AAAA-MM-DD) o null si no tiene.
     * @param  string|null  $resultado  Resultado del último examen.
     * @param  int  $meses  Vigencia del protocolo en meses.
     * @param  CarbonImmutable  $hoy  Fecha de referencia.
     * @return array{estado: string, vence: string|null, dias: int|null}
     *         Estado (sin_examen, no_apto, vencido, por_vencer o vigente), fecha de vencimiento
     *         y días que faltan (negativos si ya venció).
     */
    public static function evaluar(?string $fecha, ?string $resultado, int $meses, CarbonImmutable $hoy): array
    {
        if ($fecha === null) {
            return ['estado' => 'sin_examen', 'vence' => null, 'dias' => null];
        }
        // Sin desbordar: un examen del 31 de enero con vigencia de 1 mes vence el 28 de febrero.
        $vence = CarbonImmutable::parse($fecha)->startOfDay()->addMonthsNoOverflow($meses);
        $dias = (int) $hoy->startOfDay()->diffInDays($vence, false);

        $estado = match (true) {
            $resultado === 'no_apto' => 'no_apto',
            $dias < 0 => 'vencido',
            $dias <= self::DIAS_AVISO => 'por_vencer',
            default => 'vigente',
        };

        return ['estado' => $estado, 'vence' => $vence->toDateString(), 'dias' => $dias];
    }

    /**
     * Indica si un trabajador puede entrar a faena.
     *
     * @param  list<string>  $estados  Estado de cada protocolo al que está expuesto.
     * @return bool Verdadero si todos los estados habilitan (o si no tiene exposiciones).
     */
    public static function habilitado(array $estados): bool
    {
        foreach ($estados as $estado) {
            if (!in_array($estado, self::HABILITANTES, true)) {
                return false;
            }
        }
        return true;
    }
}
