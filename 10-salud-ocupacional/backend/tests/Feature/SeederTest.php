<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Verifica que los datos de ejemplo (los mismos de la demo) se carguen y den estados variados.
 */
class SeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_el_seeder_carga_los_datos_de_la_demo(): void
    {
        $this->seed();

        $this->assertSame(3, DB::table('empresas')->count());
        $trabajadores = $this->getJson('/api/trabajadores')->assertOk()->assertJsonCount(10)->json();
        $estados = array_unique(array_merge(...array_map(
            fn ($t) => array_column($t['requisitos'], 'estado'),
            $trabajadores
        )));
        sort($estados);
        $this->assertSame(['no_apto', 'por_vencer', 'sin_examen', 'vencido', 'vigente'], $estados);
    }
}
