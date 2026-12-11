<?php

namespace Tests\Unit;

use App\Salud\Vigencia;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\TestCase;

/**
 * Pruebas de las reglas de vigencia, sin base de datos.
 */
class VigenciaTest extends TestCase
{
    private function hoy(): CarbonImmutable
    {
        return CarbonImmutable::parse('2026-06-15');
    }

    public function test_sin_examen(): void
    {
        $this->assertSame('sin_examen', Vigencia::evaluar(null, null, 12, $this->hoy())['estado']);
    }

    public function test_vigente_por_vencer_y_vencido_segun_los_dias_restantes(): void
    {
        $this->assertSame('vigente', Vigencia::evaluar('2026-01-10', 'apto', 12, $this->hoy())['estado']);
        $porVencer = Vigencia::evaluar('2025-07-01', 'apto', 12, $this->hoy());
        $this->assertSame(['estado' => 'por_vencer', 'vence' => '2026-07-01', 'dias' => 16], $porVencer);
        $this->assertSame('vencido', Vigencia::evaluar('2025-06-14', 'apto', 12, $this->hoy())['estado']);
        // El día del vencimiento todavía es válido.
        $this->assertSame('por_vencer', Vigencia::evaluar('2025-06-15', 'apto', 12, $this->hoy())['estado']);
    }

    public function test_no_apto_prevalece_aunque_el_examen_sea_reciente(): void
    {
        $this->assertSame('no_apto', Vigencia::evaluar('2026-06-01', 'no_apto', 12, $this->hoy())['estado']);
    }

    public function test_el_vencimiento_no_se_desborda_a_fin_de_mes(): void
    {
        $this->assertSame('2026-02-28', Vigencia::evaluar('2026-01-31', 'apto', 1, $this->hoy())['vence']);
    }

    public function test_habilitado_solo_si_todos_los_protocolos_habilitan(): void
    {
        $this->assertTrue(Vigencia::habilitado(['vigente', 'por_vencer']));
        $this->assertTrue(Vigencia::habilitado([]));
        $this->assertFalse(Vigencia::habilitado(['vigente', 'vencido']));
        $this->assertFalse(Vigencia::habilitado(['sin_examen']));
    }
}
