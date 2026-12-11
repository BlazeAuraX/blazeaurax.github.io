<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Verifica que los datos de ejemplo (los mismos de la demo) se carguen con alertas variadas.
 */
class SeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_el_seeder_carga_los_datos_de_la_demo(): void
    {
        $this->seed();

        $medicamentos = $this->getJson('/api/medicamentos')->assertOk()->assertJsonCount(6)->json();
        $alertas = array_unique(array_merge(...array_column($medicamentos, 'alertas')));
        sort($alertas);
        $this->assertSame(['bajo_minimo', 'por_vencer', 'vencido'], $alertas);
    }
}
